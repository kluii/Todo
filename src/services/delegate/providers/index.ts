import { openbotProvider } from './openbot.provider'
import type { DelegateProvider } from './types'

/**
 * Registry of available delegate providers.
 *
 * To add a new provider: implement `DelegateProvider`, then add an entry
 * here. The REST API exposes the registry via `listDelegateProviders()`.
 */
const registry = new Map<string, DelegateProvider>([
  [openbotProvider.id, openbotProvider],
])

/** Get a provider by ID. Returns undefined when not registered. */
export function getDelegateProvider(id: string): DelegateProvider | undefined {
  return registry.get(id)
}

/** List all registered providers (safe metadata only). */
export function listDelegateProviders(): Array<{
  id: string
  label: string
  description: string
}> {
  return Array.from(registry.values()).map((p) => ({
    id: p.id,
    label: p.label,
    description: p.description,
  }))
}
