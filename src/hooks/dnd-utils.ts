/**
 * Pure helpers for optimistic drag-and-drop task reordering.
 *
 * Computes new lexorank positions for tasks moved within a day or across
 * days. Pure functions — no side effects — so they can be unit-tested and
 * used inside TanStack Query `onMutate` for instant cache updates.
 */

import {
  compareRanks,
  rankAfter,
  rankBefore,
  rankBetween,
} from '~/services/lexorank'

/** An item with a stable id and a fractional rank position. */
export interface RankedItem {
  id: string
  position: string
}

/**
 * Compute the new position for a task moved within a sorted day list.
 *
 * @param items - All tasks in the target day, sorted by position ascending.
 * @param activeId - The id of the task being moved.
 * @param overId - The id of the task being hovered over, or null for "end of list".
 * @returns The new rank string for the active task.
 */
export function computeMoveRank(
  items: RankedItem[],
  activeId: string,
  overId: string | null,
): string {
  const sorted = [...items].sort((a, b) => compareRanks(a.position, b.position))
  const activeIndex = sorted.findIndex((i) => i.id === activeId)

  if (overId === null) {
    const withoutActive = sorted.filter((i) => i.id !== activeId)
    const last = withoutActive[withoutActive.length - 1]
    return last ? rankAfter(last.position) : rankBetween(null, null)
  }

  const overIndex = sorted.findIndex((i) => i.id === overId)
  if (overIndex === -1) {
    const withoutActive = sorted.filter((i) => i.id !== activeId)
    const last = withoutActive[withoutActive.length - 1]
    return last ? rankAfter(last.position) : rankBetween(null, null)
  }

  const withoutActive = sorted.filter((i) => i.id !== activeId)
  const newOverIndex = withoutActive.findIndex((i) => i.id === overId)

  if (newOverIndex === -1) {
    const last = withoutActive[withoutActive.length - 1]
    return last ? rankAfter(last.position) : rankBetween(null, null)
  }

  const movingDown = activeIndex < overIndex

  if (movingDown) {
    const next = withoutActive[newOverIndex + 1]
    return next
      ? rankBetween(withoutActive[newOverIndex].position, next.position)
      : rankAfter(withoutActive[newOverIndex].position)
  }
  const prev = withoutActive[newOverIndex - 1]
  return prev
    ? rankBetween(prev.position, withoutActive[newOverIndex].position)
    : rankBefore(withoutActive[newOverIndex].position)
}

/**
 * Compute the new position for a task moved to a different day.
 *
 * @param targetDayTasks - Tasks already in the target day, sorted by position.
 * @param overTaskId - The task being hovered over in the target day, or null for end.
 * @returns The new rank string for the moved task.
 */
export function computeCrossDayRank(
  targetDayTasks: RankedItem[],
  overTaskId: string | null,
): string {
  const sorted = [...targetDayTasks].sort((a, b) =>
    compareRanks(a.position, b.position),
  )

  if (sorted.length === 0) return rankBetween(null, null)
  if (overTaskId === null) return rankAfter(sorted[sorted.length - 1].position)

  const overIndex = sorted.findIndex((i) => i.id === overTaskId)
  if (overIndex === -1) return rankAfter(sorted[sorted.length - 1].position)

  const prev = sorted[overIndex - 1]
  const next = sorted[overIndex]
  return prev
    ? rankBetween(prev.position, next.position)
    : rankBefore(next.position)
}
