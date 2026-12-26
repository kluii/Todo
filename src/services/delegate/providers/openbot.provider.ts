import { createHmac, randomUUID } from 'node:crypto'
import { assertSafeWebhookUrl, validateWebhookUrl } from '../url-guard'
import type {
  DelegateProvider,
  DelegationDispatchResult,
  DelegationPayload,
  ProviderConfig,
  ProviderConfigInput,
  TestPingResult,
} from './types'

/**
 * OpenBot delegate provider.
 *
 * Sends signed webhooks to an OpenBot routine endpoint. Every request
 * carries three headers:
 *   - `x-openbot-timestamp`: Unix seconds
 *   - `x-openbot-delivery-id`: unique delivery identifier
 *   - `x-openbot-signature`: `sha256=HMAC_SHA256(secret, "<ts>.<deliveryId>.<rawBody>")`
 *
 * Success is HTTP 200 or 202. Errors are mapped to clear messages.
 */

const DELIVERY_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,255}$/
const FETCH_TIMEOUT_MS = 10_000

/** Build the signed headers for an OpenBot webhook request. */
function buildHeaders(
  signingSecret: string,
  rawBody: string,
): Record<string, string> {
  const timestamp = String(Math.floor(Date.now() / 1000))
  const deliveryId = `klui-del-${randomUUID()}`
  if (!DELIVERY_ID_PATTERN.test(deliveryId)) {
    throw new Error('Generated delivery ID does not match required pattern')
  }
  const signature = createHmac('sha256', signingSecret)
    .update(`${timestamp}.${deliveryId}.${rawBody}`, 'utf8')
    .digest('hex')
  return {
    'Content-Type': 'application/json',
    'x-openbot-timestamp': timestamp,
    'x-openbot-delivery-id': deliveryId,
    'x-openbot-signature': `sha256=${signature}`,
  }
}

/** Map an HTTP error status to a clear message. */
function statusError(statusCode: number): string {
  switch (statusCode) {
    case 401:
      return 'Unauthorized: invalid signing secret or signature rejected by host'
    case 404:
      return 'Not found: routine not found at this webhook URL'
    case 503:
    case 504:
      return 'Host offline or timed out (503/504)'
    default:
      return `Unexpected HTTP status ${statusCode}`
  }
}

/** POST a signed JSON body to the webhook URL. */
async function postSigned(
  config: ProviderConfig,
  body: Record<string, unknown>,
): Promise<{ ok: boolean; statusCode: number; error?: string }> {
  const rawBody = JSON.stringify(body)
  const headers = buildHeaders(config.signingSecret, rawBody)

  // Re-resolve DNS and validate every address right before fetch to
  // prevent DNS-rebinding bypasses of the string-level URL guard.
  try {
    await assertSafeWebhookUrl(config.webhookUrl)
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    return { ok: false, statusCode: 0, error: `Blocked by SSRF guard: ${msg}` }
  }

  let response: Response
  try {
    response = await fetch(config.webhookUrl, {
      method: 'POST',
      headers,
      body: rawBody,
      redirect: 'error',
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    })
  } catch (err) {
    if (err instanceof Error && err.name === 'TimeoutError') {
      return { ok: false, statusCode: 0, error: 'Request timed out after 10s' }
    }
    const msg = err instanceof Error ? err.message : String(err)
    return { ok: false, statusCode: 0, error: `Network error: ${msg}` }
  }

  const statusCode = response.status
  if (statusCode === 200 || statusCode === 202) {
    return { ok: true, statusCode }
  }
  return { ok: false, statusCode, error: statusError(statusCode) }
}

export const openbotProvider: DelegateProvider = {
  id: 'openbot',
  label: 'OpenBot',
  description:
    'Delegate tasks to an OpenBot routine via signed webhook. The routine receives task details and a callback URL to report progress.',

  validateConfig(input: ProviderConfigInput): { ok: boolean; error?: string } {
    if (!input.webhookUrl || typeof input.webhookUrl !== 'string') {
      return { ok: false, error: 'webhookUrl is required' }
    }
    if (!input.signingSecret || typeof input.signingSecret !== 'string') {
      return { ok: false, error: 'signingSecret is required' }
    }
    if (input.signingSecret.length < 8) {
      return {
        ok: false,
        error: 'signingSecret must be at least 8 characters',
      }
    }
    const guard = validateWebhookUrl(input.webhookUrl)
    if (!guard.ok) {
      return { ok: false, error: guard.error }
    }
    return { ok: true }
  },

  maskConfig(config: ProviderConfig): Record<string, unknown> {
    let host = config.webhookUrl
    try {
      host = new URL(config.webhookUrl).host
    } catch {
      // keep raw URL if unparseable (should not happen post-validation)
    }
    return {
      webhookUrl: config.webhookUrl,
      webhookHost: host,
      hasSecret: true,
    }
  },

  async sendDelegation(
    config: ProviderConfig,
    payload: DelegationPayload,
  ): Promise<DelegationDispatchResult> {
    const body = {
      type: 'task.delegated',
      occurredAt: new Date().toISOString(),
      data: {
        task: {
          id: payload.task.id,
          title: payload.task.title,
          notes: payload.task.notes,
          scheduled_date: payload.task.scheduledDate,
          recurrence_rule: payload.task.recurrenceRule,
        },
        delegation: {
          agent_name: payload.delegation.agentName,
          instructions: payload.delegation.instructions,
          delegated_at: payload.delegation.delegatedAt,
        },
        callback: {
          url: payload.callback.url,
          method: 'POST',
          headers: {
            Authorization: `Bearer ${payload.callback.token}`,
            'Content-Type': 'application/json',
          },
          body_schema: {
            status: 'running | done | failed',
            summary: 'Optional short markdown summary',
          },
        },
      },
    }

    const result = await postSigned(config, body)
    return {
      ok: result.ok,
      statusCode: result.statusCode,
      error: result.error,
    }
  },

  async sendTestPing(
    config: ProviderConfig,
    agentName: string,
  ): Promise<TestPingResult> {
    const start = Date.now()
    const body = {
      type: 'task.delegate_test',
      occurredAt: new Date().toISOString(),
      data: {
        agent_name: agentName,
        test: true,
      },
    }

    const result = await postSigned(config, body)
    const latencyMs = Date.now() - start
    return {
      ok: result.ok,
      statusCode: result.statusCode,
      latencyMs,
      error: result.error,
    }
  },
}
