import { cn } from "@workspace/ui/lib/utils"

import { PlayerFace } from "../avatars"
import { seatStatus } from "./lobby-state"
import type { SeatStatus } from "./lobby-state"
import type { Player } from "@workspace/game"
import type { RoomVoiceController } from "@/lib/use-room-voice"

const FACE = 64

/**
 * The waiting room's seats: a 4-column grid with one cell per seat the room
 * allows. Empty seats are outlined circles the size of a face. A taken seat
 * is the face, the name in bold and one muted status line. The only extra
 * mark is a quiet ring while someone is talking.
 */
export function LobbySeatGrid({
  players,
  maxPlayers,
  hostPlayerId,
  selfPlayerId,
  voteKickedIds,
  voiceStates,
  fallbackAvatarFor,
}: {
  players: Array<Player>
  maxPlayers: number
  hostPlayerId: string | null
  selfPlayerId: string
  voteKickedIds: Array<string>
  voiceStates: RoomVoiceController["voiceStates"]
  fallbackAvatarFor?: (playerId: string) => string | undefined
}) {
  const seated = [...players].sort((a, b) => a.seat - b.seat)
  const emptyCount = Math.max(0, maxPlayers - seated.length)

  return (
    <ul
      aria-label={`Seats, ${seated.length} of ${maxPlayers} taken`}
      className="grid w-full grid-cols-4 justify-items-center gap-y-4"
    >
      {seated.map((player, index) => (
        <FilledSeat
          key={player.id}
          index={index}
          player={player}
          isYou={player.id === selfPlayerId}
          isHost={player.id === hostPlayerId}
          status={seatStatus(player, { hostPlayerId, voteKickedIds })}
          voice={voiceStates[player.id]}
          fallbackSrc={fallbackAvatarFor?.(player.id)}
        />
      ))}
      {Array.from({ length: emptyCount }, (_, index) => (
        <li
          key={`empty-${index}`}
          aria-label="Empty seat"
          className="flex w-full flex-col items-center"
        >
          <span
            aria-hidden="true"
            className="block shrink-0 rounded-full border-[1.5px] border-mw-hairline-strong"
            style={{ width: FACE, height: FACE }}
          />
        </li>
      ))}
    </ul>
  )
}

const STATUS_WORD: Record<SeatStatus, string> = {
  out: "Out",
  away: "Away",
  ready: "Ready",
  waiting: "Waiting",
}

/** The one muted line under the name: "Host", "You · Host", "Ready"... */
export function seatStatusLine({
  isYou,
  isHost,
  status,
}: {
  isYou: boolean
  isHost: boolean
  status: SeatStatus
}): string {
  const parts: Array<string> = []
  if (isYou) parts.push("You")
  if (isHost) parts.push("Host")
  // The host always counts as ready, so their line stays "Host".
  if (!isHost || status === "away" || status === "out") {
    parts.push(STATUS_WORD[status])
  }
  return parts.join(" · ")
}

function FilledSeat({
  index,
  player,
  isYou,
  isHost,
  status,
  voice,
  fallbackSrc,
}: {
  index: number
  player: Player
  isYou: boolean
  isHost: boolean
  status: SeatStatus
  voice: RoomVoiceController["voiceStates"][string]
  fallbackSrc?: string
}) {
  const speaking = Boolean(voice?.enabled && !voice.muted && voice.speaking)
  const dimmed = status === "away" || status === "out"
  const line = seatStatusLine({ isYou, isHost, status })

  return (
    <li
      aria-label={[player.name, line, speaking && "speaking"]
        .filter(Boolean)
        .join(", ")}
      data-mw-motion=""
      className="flex w-full min-w-0 animate-[mw-pop-in_var(--mw-dur-slow)_var(--mw-ease-spring)_both] flex-col items-center"
      style={{ animationDelay: `${Math.min(index, 7) * 40}ms` }}
    >
      <span
        aria-hidden="true"
        className={cn(
          "flex shrink-0 rounded-full ring-2 ring-offset-[3px] ring-offset-mw-bg transition-[box-shadow,opacity,filter] duration-(--mw-dur-base) ease-(--mw-ease-out)",
          speaking ? "ring-mw-green" : "ring-transparent",
          dimmed && "opacity-50 grayscale"
        )}
      >
        <PlayerFace
          player={player}
          size={FACE}
          fallbackSrc={fallbackSrc}
          alt=""
        />
      </span>
      <span
        aria-hidden="true"
        className="flex w-full flex-col items-center px-0.5"
      >
        <span
          className={cn(
            "mt-1 block max-w-full truncate text-[16px] leading-5 font-bold tracking-[-0.01em]",
            dimmed ? "text-mw-text-3" : "text-mw-text-1"
          )}
        >
          {player.name}
        </span>
        <span
          className={cn(
            "mt-0.5 block max-w-full truncate text-[13px] leading-[18px] font-medium",
            status === "out" ? "text-mw-danger" : "text-mw-text-3"
          )}
        >
          {line}
        </span>
      </span>
    </li>
  )
}
