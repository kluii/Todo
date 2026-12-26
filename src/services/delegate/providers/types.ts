/**
 * Delegate provider interface.
 *
 * Each provider knows how to validate its config, mask secrets for display,
 * send a delegation webhook, and send a test ping. New providers implement
 * this interface and register in `./index.ts`.
 */

/** Decrypted provider-specific configuration. */
export interface ProviderConfig {
  webhookUrl: string
  signingSecret: string
}

/** Input for validating/creating a provider config. */
export interface ProviderConfigInput {
  webhookUrl: string
  signingSecret: string
}

/** Result of a delegation dispatch. */
export interface DelegationDispatchResult {
  ok: boolean
  statusCode?: number
  error?: string
}

/** Result of a test ping. */
export interface TestPingResult {
  ok: boolean
  statusCode?: number
  latencyMs: number
  error?: string
}

/** Payload passed to `sendDelegation`. */
export interface DelegationPayload {
  task: {
    id: string
    title: string
    notes: string
    scheduledDate: string
    recurrenceRule: string | null
  }
  delegation: {
    agentName: string
    instructions: string | null
    delegatedAt: string
  }
  callback: {
    url: string
    token: string
  }
}

/** A delegate provider implementation. */
export interface DelegateProvider {
  /** Unique provider identifier (e.g. `'openbot'`). */
  id: string
  /** Human-readable label. */
  label: string
  /** Short description of what this provider does. */
  description: string
  /**
   * Validate a config input. Returns `{ ok: true }` or `{ ok: false, error }`.
   * Should check URL format, SSRF rules, and required fields.
   */
  validateConfig(input: ProviderConfigInput): { ok: boolean; error?: string }
  /**
   * Return a safe, display-friendly version of the config.
   * Must never include the signing secret.
   */
  maskConfig(config: ProviderConfig): Record<string, unknown>
  /**
   * Send a delegation webhook to the provider.
   */
  sendDelegation(
    config: ProviderConfig,
    payload: DelegationPayload,
  ): Promise<DelegationDispatchResult>
  /**
   * Send a test ping to verify the webhook configuration.
   */
  sendTestPing(
    config: ProviderConfig,
    agentName: string,
  ): Promise<TestPingResult>
}
