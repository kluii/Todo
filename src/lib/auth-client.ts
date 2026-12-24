import { createAuthClient } from 'better-auth/react'
import { apiKeyClient } from '@better-auth/api-key/client'

/**
 * Better Auth client for React components.
 *
 * Provides hooks like `useSession`, `signIn`, `signUp`, `signOut`, and
 * API key management methods (`apiKey.create`, `apiKey.list`, `apiKey.delete`).
 */
export const authClient = createAuthClient({
  plugins: [apiKeyClient()],
})

export const {
  useSession,
  signIn,
  signUp,
  signOut,
} = authClient
