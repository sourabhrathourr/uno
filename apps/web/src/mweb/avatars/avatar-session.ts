import { isAvatarId } from "@workspace/game"
import type { AvatarGender } from "@workspace/game"

// Stored next to the player name (see src/lib/session.ts).
const AVATAR_ID_KEY = "uno-no-mercy:avatar-id"
const AVATAR_GENDER_KEY = "uno-no-mercy:avatar-gender"

function storage(): Storage | null {
  if (typeof window === "undefined") return null
  try {
    return window.localStorage
  } catch {
    return null
  }
}

export function getSavedAvatarId(): string | null {
  const value = storage()?.getItem(AVATAR_ID_KEY) ?? null
  return isAvatarId(value) ? value : null
}

export function saveAvatarId(id: string) {
  if (!isAvatarId(id)) return
  storage()?.setItem(AVATAR_ID_KEY, id)
}

export function getSavedAvatarGender(): AvatarGender | null {
  const value = storage()?.getItem(AVATAR_GENDER_KEY)
  return value === "male" || value === "female" ? value : null
}

export function saveAvatarGender(gender: AvatarGender) {
  storage()?.setItem(AVATAR_GENDER_KEY, gender)
}

/**
 * Extra fields for `room:join` / `POST /rooms`. Empty when this browser never
 * picked an avatar, so desktop joins look exactly as before.
 */
export function avatarJoinFields(): { avatarId?: string } {
  const avatarId = getSavedAvatarId()
  return avatarId ? { avatarId } : {}
}
