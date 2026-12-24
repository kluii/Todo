/**
 * Request lifecycle signal for the production HTTP server.
 *
 * The signal handed to the SSR/fetch handler must fire only when the client
 * goes away before the response is finished — that is what lets streaming
 * endpoints (SSE) tear down their upstream readers.
 */

/**
 * Create an AbortSignal that aborts when the client disconnects early.
 *
 * `IncomingMessage`'s `close` event MUST NOT be used for this: Node emits it as
 * soon as the request message is complete, which is before the handler finishes
 * its async work. Aborting there cancels the handler's own request body reads,
 * so every POST fails with `AbortError`.
 *
 * @param {import('node:http').IncomingMessage} req - Node request.
 * @param {import('node:http').ServerResponse} res - Node response.
 * @returns {AbortSignal} Signal aborted only on a premature disconnect.
 */
export function createRequestSignal(req, res) {
  const controller = new AbortController()

  /** A response that never finished means the client left mid-flight. */
  const onResponseClose = () => {
    if (!res.writableEnded) controller.abort()
  }
  res.on('close', onResponseClose)

  /** A transport error on the request also means the client is gone. */
  req.on('error', () => controller.abort())

  return controller.signal
}
