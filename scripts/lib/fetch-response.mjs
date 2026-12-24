/**
 * Bridge between a Fetch API Response and a Node ServerResponse.
 */

/**
 * Stream a Fetch API Response back through a Node response.
 *
 * Headers, including `Set-Cookie`, are handed to `writeHead()` in one call.
 * Setting headers after `writeHead()` throws `ERR_HTTP_HEADERS_SENT`, which
 * broke every response that sets a cookie (sign-in, sign-up).
 *
 * @param {import('node:http').ServerResponse} res - Node response.
 * @param {Response} response - Fetch response from the SSR handler.
 * @param {AbortSignal} requestSignal - Aborts when the client disconnects.
 * @returns {Promise<void>} Resolves once the response is fully written.
 */
export async function sendFetchResponse(res, response, requestSignal) {
  const headers = {}
  response.headers.forEach((value, key) => {
    if (key === 'content-encoding' || key === 'content-length') return
    // `forEach` collapses repeated Set-Cookie headers into one comma-joined
    // value which browsers reject; they are added below in array form.
    if (key === 'set-cookie') return
    headers[key] = value
  })

  const setCookies = response.headers.getSetCookie()
  if (setCookies.length > 0) {
    headers['set-cookie'] = setCookies
  }
  res.writeHead(response.status, headers)

  if (!response.body) {
    res.end()
    return
  }

  const reader = response.body.getReader()

  // When the client disconnects, cancel the reader so the upstream stream
  // (e.g. SSE subscription) is torn down instead of leaking.
  const onClose = () => {
    reader.cancel().catch(() => {})
  }
  res.on('close', onClose)

  try {
    for (;;) {
      if (requestSignal.aborted) break
      const { done, value } = await reader.read()
      if (done) break
      if (value) res.write(Buffer.from(value))
    }
  } catch {
    // Client disconnected mid-stream.
  } finally {
    res.off('close', onClose)
    // Always cancel the reader — including when the loop broke early on
    // `requestSignal.aborted` — so the upstream stream (e.g. an SSE
    // subscription) is torn down instead of leaking.
    reader.cancel().catch(() => {})
    res.end()
  }
}
