import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useSyncExternalStore,
} from "react"

import { assignRoomFaces } from "./registry"
import type { MwebAvatar, RoomFacePlayer } from "./registry"

/**
 * The current room's face assignment, shared by every `PlayerFace` (lobby,
 * table, sheets, invite) so a face is never repeated within a room and every
 * screen agrees. One `useRoomFaces(room?.players)` call in the room page
 * keeps it up to date.
 */
type Faces = Map<string, MwebAvatar>

const EMPTY: Faces = new Map()
let current: Faces = EMPTY
const listeners = new Set<() => void>()

function publish(next: Faces) {
  current = next
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

const useIsomorphicLayoutEffect =
  typeof window === "undefined" ? useEffect : useLayoutEffect

/** Call once in the room page with the room's players. */
export function useRoomFaces(
  players: ReadonlyArray<RoomFacePlayer> | null | undefined
) {
  // Re-assign only when something that affects faces changes.
  const key = (players ?? [])
    .map(
      (p) => `${p.id}:${p.avatarId ?? ""}:${p.joinedAt ?? ""}:${p.seat ?? ""}`
    )
    .join("|")
  const faces = useMemo(
    () => (players && players.length > 0 ? assignRoomFaces(players) : EMPTY),
    // `key` covers everything in `players` that affects the faces.
    [key]
  )

  // Published before paint, so faces never flash a different assignment.
  useIsomorphicLayoutEffect(() => publish(faces), [faces])
  useEffect(() => () => publish(EMPTY), [])
}

/** The room-unique face for a player, or null outside a room. */
export function useRoomFace(playerId: string | null | undefined) {
  const faces = useSyncExternalStore(
    subscribe,
    () => current,
    () => EMPTY
  )
  return playerId ? (faces.get(playerId) ?? null) : null
}
