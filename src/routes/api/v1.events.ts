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

        // Hoisted so cancel() can invoke cleanup even though start() is async.
        let cleanupFn: () => void = () => {}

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
              request.signal.removeEventListener('abort', cleanup)
              try {
                controller.close()
              } catch {
                // Already closed.
              }
            }

            // Expose cleanup to the stream's cancel() callback.
            cleanupFn = cleanup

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
            // on client disconnect). Run the same cleanup as the abort path.
            cleanupFn()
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
