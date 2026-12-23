/**
 * Player avatars (mobile web). Every client renders the same face for a player
 * because the chosen id travels in the room snapshot (`Player.avatarId`).
 *
 * Ids are short and stable: `m01`–`m15` and `f01`–`f15`. Ids from the older
 * 25 + 25 set (m16+, f16+) are no longer known: the server drops them and the
 * client draws a stable face from the player id instead. The artwork lives in
 * the web app (apps/web/src/mweb/avatars); this module only knows the ids, so
 * the server can validate them and pick one for seats that have none.
 */
export type AvatarGender = "male" | "female"

const AVATAR_COUNT_PER_GENDER = 15

function idsFor(prefix: "m" | "f"): string[] {
  return Array.from(
    { length: AVATAR_COUNT_PER_GENDER },
    (_, index) => `${prefix}${String(index + 1).padStart(2, "0")}`
  )
}

export const MALE_AVATAR_IDS: readonly string[] = idsFor("m")
export const FEMALE_AVATAR_IDS: readonly string[] = idsFor("f")
export const AVATAR_IDS: readonly string[] = [
  ...MALE_AVATAR_IDS,
  ...FEMALE_AVATAR_IDS,
]

const AVATAR_ID_SET = new Set(AVATAR_IDS)

export function isAvatarId(value: unknown): value is string {
  return typeof value === "string" && AVATAR_ID_SET.has(value)
}

/** Returns the id when it is a known avatar, otherwise undefined. */
export function cleanAvatarId(value: unknown): string | undefined {
  return isAvatarId(value) ? value : undefined
}

export function avatarGender(id: string): AvatarGender | null {
  if (!isAvatarId(id)) return null
  return id.startsWith("m") ? "male" : "female"
}

export function avatarIdsForGender(gender: AvatarGender): readonly string[] {
  return gender === "male" ? MALE_AVATAR_IDS : FEMALE_AVATAR_IDS
}

/**
 * A random avatar from one set (or both, when gender is omitted), skipping any
 * ids in `exclude` while something else is still free.
 */
export function randomAvatarId(
  gender?: AvatarGender | null,
  exclude: Iterable<string | null | undefined> = [],
  random: () => number = Math.random
): string {
  const pool = gender ? avatarIdsForGender(gender) : AVATAR_IDS
  const skip = new Set(exclude)
  const free = pool.filter((id) => !skip.has(id))
  const options = free.length > 0 ? free : pool
  const index = Math.min(
    options.length - 1,
    Math.floor(random() * options.length)
  )
  return options[index] as string
}

/**
 * Faces are unique within a room. Returns `requested` when nobody else has
 * it; otherwise re-rolls from the same set (male / female), skipping the taken
 * ids, then from any free id. Undefined in, undefined out.
 */
export function uniqueAvatarId(
  requested: string | undefined,
  takenIds: Iterable<string | null | undefined>,
  random: () => number = Math.random
): string | undefined {
  if (!requested) return undefined
  const taken = new Set(takenIds)
  if (!taken.has(requested)) return requested
  const gender = avatarGender(requested)
  const sameSet = gender
    ? avatarIdsForGender(gender).filter((id) => !taken.has(id))
    : []
  if (sameSet.length > 0) return randomAvatarId(gender, taken, random)
  const anyFree = AVATAR_IDS.filter((id) => !taken.has(id))
  if (anyFree.length > 0) return randomAvatarId(null, taken, random)
  return requested
}
