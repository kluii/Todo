/**
 * SSE hook — subscribe to real-time task events at `/api/v1/events`.
 *
 * When any event arrives (task created/updated/moved/deleted via MCP or
 * another tab), invalidates the tasks cache so the UI reflects the change
 * without a manual reload. Cleans up the EventSource on unmount.
 */

import { useEffect, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { subscribeTodoEvents } from '~/lib/api-client'

/**
 * Subscribe to todo events. Returns connection status.
 *
 * @param enabled - Whether to connect (false when signed out).
 * @returns Whether the SSE connection is currently open.
 */
export function useTodoEvents(enabled: boolean): boolean {
  const queryClient = useQueryClient()
  const [connected, setConnected] = useState(false)
  const queryClientRef = useRef(queryClient)
  queryClientRef.current = queryClient

  useEffect(() => {
    if (!enabled) return

    const cleanup = subscribeTodoEvents(
      () => {
        // Any task event — invalidate all week caches so the UI converges.
        queryClientRef.current.invalidateQueries({ queryKey: ['tasks'] })
      },
      (isConnected) => setConnected(isConnected),
    )

    return cleanup
  }, [enabled])

  return connected
}
