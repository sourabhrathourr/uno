import type { Player, RoomSnapshot } from "@workspace/game"

/**
 * Everything the mobile lobby derives from the room. The rules are the same
 * as the desktop waiting room (LobbyWaitingRoom / DimmedTablePreview):
 * the host counts as ready, vote-kicked players don't count, and the host can
 * start once two people are seated.
 */
export type LobbySummary = {
  players: Array<Player>
  maxPlayers: number
  /** Everyone seated, vote-kicked players included. */
  seatCount: number
  /** Seated and not vote-kicked. */
  activeCount: number
  /** Active players who are ready (the host always is). */
  readyCount: number
  everyoneReady: boolean
  voteKickedIds: Array<string>
  selfVoteKicked: boolean
  /** Host only: same gate as desktop's Start game button. */
  canStart: boolean
}

export function summarizeLobby(
  room: RoomSnapshot | null,
  selfPlayerId: string,
  isHost: boolean
): LobbySummary {
  const players = room?.players ?? []
  const voteKickedIds = room?.voteKick.lobbyVoteKickedPlayerIds ?? []
  const active = players.filter(
    (candidate) => !voteKickedIds.includes(candidate.id)
  )
  const readyCount = active.filter(
    (candidate) => candidate.ready || candidate.id === room?.hostPlayerId
  ).length
  const seatCount = players.length

  return {
    players,
    maxPlayers: Math.max(room?.houseRules.maxPlayers ?? 8, seatCount),
    seatCount,
    activeCount: active.length,
    readyCount,
    everyoneReady: active.length >= 2 && readyCount === active.length,
    voteKickedIds,
    selfVoteKicked: voteKickedIds.includes(selfPlayerId),
    canStart: isHost && seatCount >= 2,
  }
}

/**
 * A short line under the main button, only when the button alone doesn't
 * explain itself. Ready states already show under each seat.
 */
export function lobbyHelperText(
  summary: LobbySummary,
  { isHost }: { isHost: boolean }
): string | null {
  if (summary.selfVoteKicked) return "You're sitting this match out."
  if (isHost && summary.seatCount < 2) {
    return "Invite at least one friend to start."
  }
  return null
}

export type SeatStatus = "out" | "away" | "ready" | "waiting"

export function seatStatus(
  player: Player,
  {
    hostPlayerId,
    voteKickedIds,
  }: {
    hostPlayerId: string | null
    voteKickedIds: Array<string>
  }
): SeatStatus {
  if (voteKickedIds.includes(player.id)) return "out"
  if (!player.connected) return "away"
  if (player.ready || player.id === hostPlayerId) return "ready"
  return "waiting"
}
