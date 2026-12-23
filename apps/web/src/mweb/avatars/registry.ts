import {
  AVATAR_IDS,
  avatarGender,
  isAvatarId,
  randomAvatarId,
} from "@workspace/game"
import type { AvatarGender } from "@workspace/game"

/** An avatar id from the mobile-web set: "m01"–"m15", "f01"–"f15". */
export type MwebAvatarId = string
export type MwebAvatarGender = AvatarGender
export type MwebAvatarTone = "red" | "yellow" | "green" | "blue"

export type MwebAvatar = {
  id: MwebAvatarId
  gender: MwebAvatarGender
  /** Bundled asset URL (WebP cut-out, transparent). No runtime third-party calls. */
  src: string
  /** An Uno accent assigned to the face, for optional rings or highlights. */
  tone: MwebAvatarTone
}

// Vite bundles every face in ./faces and hands back its URL.
const faceUrls = import.meta.glob<string>("./faces/*.webp", {
  eager: true,
  query: "?url",
  import: "default",
})

const TONES: ReadonlyArray<MwebAvatarTone> = ["red", "yellow", "green", "blue"]

function srcFor(id: string): string {
  return faceUrls[`./faces/${id}.webp`] ?? ""
}

export const MWEB_AVATARS: ReadonlyArray<MwebAvatar> = AVATAR_IDS.map(
  (id, index) => ({
    id,
    gender: avatarGender(id) ?? "male",
    src: srcFor(id),
    tone: TONES[index % TONES.length],
  })
)

const BY_ID = new Map(MWEB_AVATARS.map((avatar) => [avatar.id, avatar]))

export function getMwebAvatar(
  id: string | null | undefined
): MwebAvatar | null {
  if (!id) return null
  return BY_ID.get(id) ?? null
}

export function mwebAvatarsForGender(
  gender: MwebAvatarGender
): ReadonlyArray<MwebAvatar> {
  return MWEB_AVATARS.filter((avatar) => avatar.gender === gender)
}

export function isMwebAvatarId(value: unknown): value is MwebAvatarId {
  return isAvatarId(value)
}

/**
 * A random avatar from the chosen set. `exclude` skips ids (for example the
 * current one when shuffling, or faces already at the table).
 */
export function pickRandomAvatar(
  gender: MwebAvatarGender,
  exclude?: Iterable<string | null | undefined>
): MwebAvatarId {
  return randomAvatarId(gender, exclude)
}

/** The player's synced avatar, or null when they never picked one. */
export function avatarForPlayer(
  player: { avatarId?: string | null } | null | undefined
): MwebAvatar | null {
  return getMwebAvatar(player?.avatarId)
}

function hashKey(value: string): number {
  let hash = 2166136261
  for (let index = 0; index < value.length; index++) {
    hash ^= value.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0
}

/**
 * The face to draw for any player on mobile: their synced avatar, or, for
 * players without one (older clients, desktop joins), a stable face picked
 * from their player id. Every client derives the same face from the same id.
 */
export function faceForPlayer(player: {
  id?: string | null
  name?: string | null
  avatarId?: string | null
}): MwebAvatar {
  const own = getMwebAvatar(player.avatarId)
  if (own) return own
  const key = player.id || player.name || "player"
  return MWEB_AVATARS[hashKey(key) % MWEB_AVATARS.length]
}

export type RoomFacePlayer = {
  id: string
  name?: string | null
  avatarId?: string | null
  joinedAt?: string | null
  seat?: number | null
}

/**
 * Faces for a whole room, unique per player (`playerId → face`).
 *
 * Deterministic: every client with the same player list gets the same map.
 * 1. Players keep their own synced avatar, in join order; if two somehow
 *    share one (rooms from before the server de-duplicated), the later joiner
 *    is treated like a player without one.
 * 2. Players without a usable avatar, in join order, start from the face their
 *    id hashes to and take the next face nobody in the room has.
 */
export function assignRoomFaces(
  players: ReadonlyArray<RoomFacePlayer>
): Map<string, MwebAvatar> {
  const ordered = [...players].sort(
    (a, b) =>
      (a.joinedAt ?? "").localeCompare(b.joinedAt ?? "") ||
      (a.seat ?? 0) - (b.seat ?? 0) ||
      a.id.localeCompare(b.id)
  )
  const faces = new Map<string, MwebAvatar>()
  const used = new Set<string>()
  const pending: Array<RoomFacePlayer> = []

  for (const player of ordered) {
    const own = getMwebAvatar(player.avatarId)
    if (own && !used.has(own.id)) {
      faces.set(player.id, own)
      used.add(own.id)
    } else {
      pending.push(player)
    }
  }

  const total = MWEB_AVATARS.length
  for (const player of pending) {
    const start = hashKey(player.id || player.name || "player") % total
    let pick = MWEB_AVATARS[start]
    for (let step = 0; step < total; step++) {
      const candidate = MWEB_AVATARS[(start + step) % total]
      if (!used.has(candidate.id)) {
        pick = candidate
        break
      }
    }
    faces.set(player.id, pick)
    used.add(pick.id)
  }
  return faces
}
