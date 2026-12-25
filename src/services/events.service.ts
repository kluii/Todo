import { sql } from '~/db'
import type { TodoEvent } from '~/types/todo'

/**
 * PostgreSQL LISTEN/NOTIFY event bus for zero-Redis real-time updates.
 *
 * All todo events are published on the channel `klui_todo_events`.
 * Payloads are JSON strings of the form:
 *   { userId: string, event: TodoEvent }
 *
 * SSE handlers subscribe with `subscribeUserEvents(userId, listener)`;
 * server-side mutations publish with `publishUserEvent(userId, event)`.
 *
 * A single dedicated connection is used for LISTEN (PostgreSQL requires a
 * connection to stay in LISTEN mode). Publishing uses the shared pool.
 */

/** The PostgreSQL NOTIFY channel all todo events travel on. */
export const EVENTS_CHANNEL = 'klui_todo_events'

/** Listener invoked for each matching user event. */
export type TodoEventListener = (event: TodoEvent) => void

interface Envelope {
  userId: string
  event: TodoEvent
}

// ---------------------------------------------------------------------------
// Publisher
// ---------------------------------------------------------------------------

/**
 * Publish a todo event to all subscribers of `userId`.
 * Uses the shared connection pool — safe to call from any server context.
 *
 * @param userId - The user this event belongs to.
 * @param event - The event payload.
 */
export async function publishUserEvent(
  userId: string,
  event: TodoEvent,
): Promise<void> {
  let payload = JSON.stringify({ userId, event } satisfies Envelope)

  // PostgreSQL NOTIFY payloads are limited to 8000 bytes. Large task notes
  // can push us past that — fall back to a minimal envelope carrying only
  // the event type and entity id so the NOTIFY never fails.
  // Must measure UTF-8 byte length, not string length: multi-byte characters
  // (emojis, accented chars) have .length < byteLength.
  if (Buffer.byteLength(payload, 'utf8') > 6000) {
    const minimal = compactEvent(event)
    payload = JSON.stringify({ userId, event: minimal } satisfies Envelope)
  }

  await sql`SELECT pg_notify(${EVENTS_CHANNEL}, ${payload})`
}

/**
 * Strip large fields from an event to produce a minimal NOTIFY payload.
 * Keeps the type, timestamp, and entity id — enough for clients to know
 * something changed and re-fetch.
 */
function compactEvent(event: TodoEvent): TodoEvent {
  const data = event.data ?? {}
  const compactData: Record<string, unknown> = {}

  // Carry over id-like fields, drop everything else (notes, full DTOs).
  for (const [key, value] of Object.entries(data)) {
    if (typeof value === 'string' && (key.endsWith('Id') || key === 'id')) {
      compactData[key] = value
    } else if (value && typeof value === 'object' && 'id' in value) {
      compactData[key] = { id: (value as { id: unknown }).id }
    }
  }

  return { type: event.type, at: event.at, data: compactData }
}

// ---------------------------------------------------------------------------
// Subscriber
// ---------------------------------------------------------------------------

/** Dedicated LISTEN connection, lazily initialised. */
let listenerClient: import('postgres').Sql | null = null
const listeners = new Map<string, Set<TodoEventListener>>()
let listenReady: Promise<void> | null = null

async function ensureListener(): Promise<void> {
  if (listenReady) return listenReady

  listenReady = (async () => {
    // Create a dedicated connection for LISTEN.
    const postgres = (await import('postgres')).default
    listenerClient = postgres(
      process.env.DATABASE_URL ??
        'postgres://postgres:postgres@localhost:5432/klui_todo',
      { max: 1 },
    )

    await listenerClient.listen(EVENTS_CHANNEL, (payload: string) => {
      let envelope: Envelope
      try {
        envelope = JSON.parse(payload) as Envelope
      } catch {
        return // Ignore malformed payloads.
      }
      const set = listeners.get(envelope.userId)
      if (!set) return
      for (const fn of set) {
        try {
          fn(envelope.event)
        } catch {
          // Listener errors must not kill the bus.
        }
      }
    })
  })()

  try {
    await listenReady
  } catch (err) {
    // Initial connect failed — reset so the next request retries instead of
    // receiving the same rejected promise forever.
    listenReady = null
    listenerClient = null
    throw err
  }

  return listenReady
}

/**
 * Subscribe to events for a specific user.
 * Returns an unsubscribe function.
 *
 * @param userId - The user to listen on.
 * @param listener - Callback invoked for each event for this user.
 * @returns Unsubscribe function.
 */
export async function subscribeUserEvents(
  userId: string,
  listener: TodoEventListener,
): Promise<() => void> {
  await ensureListener()

  let set = listeners.get(userId)
  if (!set) {
    set = new Set()
    listeners.set(userId, set)
  }
  set.add(listener)

  return () => {
    const s = listeners.get(userId)
    if (!s) return
    s.delete(listener)
    if (s.size === 0) listeners.delete(userId)
  }
}
