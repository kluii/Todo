/**
 * TanStack Query hooks for delegate agents and task delegation.
 *
 * Query keys: `['delegate-providers']` and `['delegate-agents']`.
 * Queries are gated by `enabled` (pass `!!session`). Mutations invalidate
 * the agents cache on settle; `useDelegateTask` also invalidates all
 * `['tasks']` week caches on success so the delegation status badge
 * appears immediately (SSE keeps it synced in real time afterwards).
 */

import {
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import {
  createDelegateAgent,
  deleteDelegateAgent,
  delegateTask,
  listDelegateAgents,
  listDelegateProviders,
  testDelegateAgent,
  updateDelegateAgent,
} from '~/lib/api-client'
import type {
  CreateDelegateAgentInput,
  UpdateDelegateAgentInput,
} from '~/types/todo'

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------

/** Fetch available delegate providers. */
export function useDelegateProviders(enabled: boolean) {
  return useQuery({
    queryKey: ['delegate-providers'],
    queryFn: listDelegateProviders,
    enabled,
    staleTime: 60_000,
  })
}

/** Fetch the current user's delegate agents. */
export function useDelegateAgents(enabled: boolean) {
  return useQuery({
    queryKey: ['delegate-agents'],
    queryFn: listDelegateAgents,
    enabled,
  })
}

// ---------------------------------------------------------------------------
// Agent mutations
// ---------------------------------------------------------------------------

export function useCreateDelegateAgent() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: CreateDelegateAgentInput) =>
      createDelegateAgent(input),
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['delegate-agents'] })
    },
  })
}

export function useUpdateDelegateAgent() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({
      agentId,
      input,
    }: {
      agentId: string
      input: UpdateDelegateAgentInput
    }) => updateDelegateAgent(agentId, input),
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['delegate-agents'] })
    },
  })
}

export function useDeleteDelegateAgent() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (agentId: string) => deleteDelegateAgent(agentId),
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['delegate-agents'] })
    },
  })
}

/** Test ping — no cache invalidation; result is local to the caller. */
export function useTestDelegateAgent() {
  return useMutation({
    mutationFn: (agentId: string) => testDelegateAgent(agentId),
  })
}

// ---------------------------------------------------------------------------
// Task delegation
// ---------------------------------------------------------------------------

/**
 * Delegate a task to an agent. On success, invalidates all `['tasks']`
 * week caches immediately so the status badge renders without waiting
 * for the SSE round-trip.
 */
export function useDelegateTask() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({
      taskId,
      agentId,
      instructions,
    }: {
      taskId: string
      agentId: string
      instructions?: string
    }) => delegateTask(taskId, { agentId, instructions }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tasks'] })
    },
  })
}
