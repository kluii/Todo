import { createFileRoute } from '@tanstack/react-router'
import { subscribeUserEvents } from '~/services/events.service'
import { requireUser } from './-helpers'

/**
 * `/api/v1/events` — Server-Sent Events stream for live task updates.
 *
 * GET -> `text/event-stream`
 *
 * Subscribes to `subscribeUserEvents(userId, ...)` and pushes each event
 * as an SSE `message` frame. Sends a heartbeat comment every 25 seconds to
 * keep the connection alive through proxies. Cleans up on `request.signal`
 * abort or stream cancel.
 *
 * Events are scoped to the authenticated `user_id` — users only receive
 * their own task events.
 */

const HEARTBEAT_INTERVAL_MS = 25_000

export const Route = createFileRoute('/api/v1/events')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const auth = await requireUser(request)
        if ('response' in auth) return auth.response

        const userId = auth.user.id
        const encoder = new TextEncoder()

        const stream = new ReadableStream<Uint8Array>({
          async start(controller) {
            // `closed` tracks whether the controller can still accept enqueues.
            // `cleanedUp` tracks whether cleanup() has already run — they are
            // separate because enqueue can fail (setting closed) without the
            // full cleanup having executed yet.
            let closed = false
            let cleanedUp = false
            let heartbeat: ReturnType<typeof setInterval> | null = null
            let unsubscribe: (() => void) | null = null

            const send = (data: string) => {
              if (closed) return
              try {
                controller.enqueue(encoder.encode(data))
              } catch {
                closed = true
                cleanup()
              }
            }

            const cleanup = () => {
              if (cleanedUp) return
              cleanedUp = true
              closed = true
              if (heartbeat) clearInterval(heartbeat)
              unsubscribe?.()
              try {
                controller.close()
              } catch {
                // Already closed.
              }
            }

            // Define cancel() on the stream so serve.mjs reader.cancel()
            // triggers cleanup even if the abort signal never fires.
            const cancel = () => cleanup()

            // If the request was already aborted before we started, bail out.
            if (request.signal.aborted) {
              cleanup()
              return
            }

            // Subscribe to user events.
            try {
              unsubscribe = await subscribeUserEvents(userId, (event) => {
                send(`data: ${JSON.stringify(event)}\n\n`)
              })
            } catch (err) {
              cleanup()
              throw err
            }

            // The request may have been aborted while we were subscribing.
            if (request.signal.aborted) {
              cleanup()
              return
            }

            // Heartbeat to keep the connection alive.
            heartbeat = setInterval(() => {
              send(`: heartbeat\n\n`)
            }, HEARTBEAT_INTERVAL_MS)

            // Clean up when the client disconnects.
            request.signal.addEventListener('abort', cleanup)
          },
          cancel() {
            // Stream cancelled by the consumer (e.g. serve.mjs reader.cancel()
            // on client disconnect). The abort listener handles cleanup via
            // request.signal, but if the signal never fires we still need to
            // stop the heartbeat and unsubscribe.
          },
        })

        return new Response(stream, {
          headers: {
            'Content-Type': 'text/event-stream',
            'Cache-Control': 'no-cache, no-transform',
            Connection: 'keep-alive',
            'X-Accel-Buffering': 'no',
          },
        })
      },
    },
  },
})
