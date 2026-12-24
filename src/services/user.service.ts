import { eq } from 'drizzle-orm'
import { db } from '~/db'
import { user as userTable } from '~/db/schema'
import type { ResolvedUser, UserDTO } from '~/types/todo'
import { notFound } from './errors'

/**
 * User service — manages the authenticated user's own profile.
 */

/**
 * Get the current user's profile.
 */
export async function getMe(user: ResolvedUser): Promise<UserDTO> {
  const rows = await db
    .select()
    .from(userTable)
    .where(eq(userTable.id, user.id))
    .limit(1)

  const row = rows[0]
  if (!row) throw notFound('User not found')

  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role,
    image: row.image,
    createdAt: row.createdAt.toISOString(),
  }
}

/**
 * Set the current user's custom avatar (profile picture).
 *
 * @param user - The authenticated caller.
 * @param dataUrl - Validated data URL (PNG/JPEG/WebP, <= 512 KB).
 * @returns The updated user DTO.
 */
export async function setAvatar(
  user: ResolvedUser,
  dataUrl: string,
): Promise<UserDTO> {
  await db
    .update(userTable)
    .set({ image: dataUrl, updatedAt: new Date() })
    .where(eq(userTable.id, user.id))

  return getMe(user)
}

/**
 * Remove the current user's custom avatar, reverting to the generated
 * Winkfold avatar.
 *
 * @param user - The authenticated caller.
 * @returns The updated user DTO.
 */
export async function removeAvatar(user: ResolvedUser): Promise<UserDTO> {
  await db
    .update(userTable)
    .set({ image: null, updatedAt: new Date() })
    .where(eq(userTable.id, user.id))

  return getMe(user)
}
