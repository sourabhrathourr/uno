import { useEffect, useLayoutEffect, useRef, useState } from "react"

import { cn } from "@workspace/ui/lib/utils"
import { PlayerFace } from "../avatars"
import { mobileTableSeatPosition } from "./seat-layout"
import type { CSSProperties, ReactNode } from "react"
import type {
  ChatMessage,
  PlayColor,
  Player,
  RoomSnapshot,
} from "@workspace/game"
import type { RoomVoiceController } from "@/lib/use-room-voice"

type Game = NonNullable<RoomSnapshot["game"]>

const CROWNS: Record<number, string> = {
  1: "/crown.png",
  2: "/crown-silver.png",
  3: "/crown-bronze.png",
}

const ORDINALS = ["", "1st", "2nd", "3rd"]

/**
 * Players round the stadium table, you at the bottom centre. Each seat is a
 * muted status line above (Next, UNO!, +4 coming, 1st…), the face, the name
 * in bold and the card count under it. Nothing stacked on the faces.
 */
export function TableSeats({
  room,
  game,
  orderedPlayers,
  selfPlayerId,
  crownPlayerId,
  voiceStates,
  currentColor,
  spectatingPlayerId,
  spectatablePlayerIds,
  onSpectatePlayer,
  avatarFor,
  selfAccessory,
  geometry,
  seatPosition = mobileTableSeatPosition,
  variant = "mobile",
}: {
  room: RoomSnapshot
  game: Game | null
  /** Seating order starting with you. */
  orderedPlayers: Array<Player>
  selfPlayerId: string
  crownPlayerId: string | null
  voiceStates: RoomVoiceController["voiceStates"]
  currentColor: PlayColor
  spectatingPlayerId: string | null
  spectatablePlayerIds: Array<string>
  onSpectatePlayer: (playerId: string) => void
  avatarFor: (playerId: string) => string | undefined
  /** Sits beside your own face (the reaction button). */
  selfAccessory?: ReactNode
  /** Measured screen rects, so bubbles can stay clear of the board. */
  geometry?: TableGeometry | null
  /** Where each seat's face centre sits, in % of the table. Phone layout by default. */
  seatPosition?: SeatPositionFn
  /** Desktop seats are a size up: bigger faces and type. */
  variant?: SeatVariant
}) {
  const total = orderedPlayers.length
  const dense = total >= 6
  const faceSize =
    variant === "desktop" ? (dense ? 60 : 68) : dense ? 48 : 52
  const nextId = nextPlayerId(room, game)

  return (
    <div className="pointer-events-none absolute inset-0 z-20">
      {orderedPlayers.map((player, index) => {
        const seat = seatPosition(index, total)
        const state = game?.players.find(
          (entry) => entry.playerId === player.id
        )
        const isSelf = player.id === selfPlayerId
        const isTurn = game?.turnPlayerId === player.id
        const placement = state?.winnerPlacement?.position ?? null
        const voiceState = voiceStates[player.id]
        const speaking = Boolean(
          voiceState?.enabled && !voiceState.muted && voiceState.speaking
        )
        const drawStack =
          game?.drawStack?.targetPlayerId === player.id ? game.drawStack : null
        const watchers =
          game?.supportLinks.filter(
            (link) => link.supportedPlayerId === player.id
          ).length ?? 0
        const handCount = state?.handCount ?? 0
        const out = Boolean(
          state?.eliminated || state?.voteKicked || state?.waiting
        )

        const status: Status | null = placement
          ? {
              text: ORDINALS[placement] ?? `#${placement}`,
              crown: CROWNS[placement],
            }
          : state?.voteKicked
            ? { text: "Kicked" }
            : state?.waiting
              ? { text: "Joins next" }
              : !player.connected
                ? { text: "Away" }
                : drawStack
                  ? { text: `+${drawStack.amount} coming`, tone: "danger" }
                  : state?.declaredUno
                    ? { text: "UNO!", tone: "uno" }
                    : isTurn
                      ? null
                      : spectatingPlayerId === player.id
                        ? { text: "Backing", tone: "strong" }
                        : player.id === nextId
                          ? { text: "Next" }
                          : player.id === crownPlayerId
                            ? { text: "Last winner", crown: CROWNS[1] }
                            : null

        const detail = placement
          ? "Finished"
          : state?.waiting
            ? "Watching"
            : `${handCount} card${handCount === 1 ? "" : "s"}${watchers ? ` · ${watchers} backing` : ""}`

        return (
          <Seat
            key={player.id}
            player={player}
            position={seat}
            bubbleLayout={layoutBubble(
              index,
              total,
              faceSize,
              isSelf,
              geometry ?? null,
              seatPosition,
              variant === "desktop" ? 54 : 40
            )}
            faceSize={faceSize}
            dense={dense}
            variant={variant}
            isSelf={isSelf}
            isTurn={isTurn}
            currentColor={currentColor}
            status={status}
            detail={detail}
            out={out && !placement}
            speaking={speaking}
            canSpectate={spectatablePlayerIds.includes(player.id)}
            onSpectate={() => onSpectatePlayer(player.id)}
            bubble={latestBubbleFor(player.id, game, room.chatMessages)}
            fallbackSrc={avatarFor(player.id)}
            accessory={isSelf ? selfAccessory : undefined}
          />
        )
      })}
    </div>
  )
}

export type SeatPositionFn = (
  index: number,
  total: number
) => { left: number; top: number }

export type SeatVariant = "mobile" | "desktop"

type Status = {
  text: string
  tone?: "danger" | "uno" | "strong"
  crown?: string
}

/** Who plays after the current turn, walking the seating in play direction. */
function nextPlayerId(room: RoomSnapshot, game: Game | null): string | null {
  if (!game?.turnPlayerId) return null
  const active = room.players.filter((player) => {
    const state = game.players.find((entry) => entry.playerId === player.id)
    return (
      state &&
      !state.eliminated &&
      !state.voteKicked &&
      !state.waiting &&
      !state.winnerPlacement
    )
  })
  const index = active.findIndex((player) => player.id === game.turnPlayerId)
  if (index < 0 || active.length < 3) return null
  const step = game.direction === -1 ? -1 : 1
  return active[(index + step + active.length) % active.length]?.id ?? null
}

type Bubble = { id: string; body: string; emoji: boolean }

type Rect = {
  left: number
  top: number
  right: number
  bottom: number
  width: number
  height: number
}

/** Screen rects measured by the table, in viewport pixels. */
export type TableGeometry = {
  /** The stadium. Seat percentages are relative to it. */
  box: Rect
  /** Deck + discard + colour chip. */
  piles: Rect
  /** Everything in the middle (piles, staged cards, turn options). */
  column: Rect
  viewportWidth: number
  /** Bottom of the top bar. */
  headerBottom: number
}

type BubbleLayout = {
  /** above: over the status line. left/right: beside the face, outward. */
  placement: "above" | "left" | "right"
  /** Horizontal room the bubble may use, in viewport pixels. */
  lane: [number, number]
  /** No room for a line of text: emoji only. */
  compact: boolean
}

const BUBBLE_ROOM = 44 // 32px bubble + tail + breathing room
const TEXT_LANE_MIN = 72

/**
 * Where a seat's bubble may go so it never covers the pile, the middle
 * column, the hand or another seat: always on the outside of its seat.
 * Top seats and you get it above the status line; side seats above too but
 * kept in their outer lane (clear of the pile). With no room above (packed
 * tables, short phones) it shrinks to an emoji beside the face, outward.
 */
function layoutBubble(
  index: number,
  total: number,
  faceSize: number,
  isSelf: boolean,
  geometry: TableGeometry | null,
  seatPosition: SeatPositionFn = mobileTableSeatPosition,
  /** Name and count under a face: what a bubble below must clear. */
  labelsBelow = 40
): BubbleLayout {
  if (!geometry) return { placement: "above", lane: [8, 4000], compact: false }
  const { box, piles, column, viewportWidth: vw, headerBottom } = geometry
  const half = faceSize / 2
  const centre = (i: number) => {
    const spot = seatPosition(i, total)
    return {
      spot,
      x: box.left + (spot.left / 100) * box.width,
      y: box.top + (spot.top / 100) * box.height,
    }
  }
  const me = centre(index)
  const side = isSelf
    ? "self"
    : me.spot.left < 25
      ? "left"
      : me.spot.left > 75
        ? "right"
        : "top"
  const labelTop = me.y - half - LABEL_BLOCK

  // What sits directly above this seat.
  let ceiling = headerBottom
  if (side === "self") ceiling = Math.max(ceiling, column.bottom)
  if (side === "left" || side === "right") {
    for (let i = 0; i < total; i++) {
      if (i === index) continue
      const other = centre(i)
      if (
        Math.abs(other.spot.left - me.spot.left) < 20 &&
        other.spot.top < me.spot.top
      )
        ceiling = Math.max(ceiling, other.y + half + labelsBelow)
    }
  }
  const roomAbove = labelTop - ceiling >= BUBBLE_ROOM

  const lane: [number, number] =
    side === "left"
      ? [8, piles.left - 8]
      : side === "right"
        ? [piles.right + 8, vw - 8]
        : [8, vw - 8]

  if (roomAbove) {
    return {
      placement: "above",
      lane,
      compact: lane[1] - lane[0] < TEXT_LANE_MIN,
    }
  }
  // No room above: an emoji beside the face, on the outer side.
  if (side === "right")
    return {
      placement: "right",
      lane: [me.x + half + 6, vw - 4],
      compact: true,
    }
  if (side === "left")
    return { placement: "left", lane: [4, me.x - half - 6], compact: true }
  if (side === "self")
    return {
      placement: "left",
      lane: [me.x - half - 60, me.x - half - 6],
      compact: true,
    }
  return { placement: "above", lane, compact: true }
}

function latestBubbleFor(
  playerId: string,
  game: Game | null,
  messages: Array<ChatMessage>
): Bubble | null {
  let best: (Bubble & { at: number }) | null = null
  for (const reaction of game?.avatarEmojiReactions ?? []) {
    if ((reaction.supportedPlayerId ?? reaction.playerId) !== playerId) continue
    const at = Date.parse(reaction.createdAt)
    if (!best || at >= best.at)
      best = { id: reaction.id, body: reaction.body, emoji: true, at }
  }
  for (let i = messages.length - 1; i >= 0; i--) {
    const message = messages[i]
    if (message.playerId !== playerId || message.channel !== "public") continue
    if (
      message.kind !== "text" &&
      message.kind !== "emoji" &&
      message.kind !== "preset"
    )
      continue
    const at = Date.parse(message.createdAt)
    if (!best || at >= best.at)
      best = {
        id: message.id,
        body: message.body,
        emoji: message.kind === "emoji",
        at,
      }
    break
  }
  return best ? { id: best.id, body: best.body, emoji: best.emoji } : null
}

/** Status line height + gap: the face centre sits this far below the top. */
const LABEL_BLOCK = 22

function Seat({
  player,
  position,
  bubbleLayout,
  faceSize,
  dense,
  variant = "mobile",
  isSelf,
  isTurn,
  currentColor,
  status,
  detail,
  out,
  speaking,
  canSpectate,
  onSpectate,
  bubble,
  fallbackSrc,
  accessory,
}: {
  player: Player
  position: { left: number; top: number }
  bubbleLayout: BubbleLayout
  faceSize: number
  dense: boolean
  variant?: SeatVariant
  isSelf: boolean
  isTurn: boolean
  currentColor: PlayColor
  status: Status | null
  detail: string
  out: boolean
  speaking: boolean
  canSpectate: boolean
  onSpectate: () => void
  bubble: Bubble | null
  fallbackSrc: string | undefined
  accessory?: ReactNode
}) {
  const name = isSelf ? "You" : player.name
  const label = `${name}${status ? `, ${status.text}` : ""}, ${detail}${isTurn ? ", playing now" : ""}`
  const Root = canSpectate ? "button" : "div"
  const style: CSSProperties = {
    left: `${position.left}%`,
    top: `calc(${position.top}% - ${LABEL_BLOCK + faceSize / 2}px)`,
    zIndex: isTurn ? 3 : isSelf ? 2 : 1,
  }

  return (
    <Root
      {...(canSpectate
        ? {
            type: "button" as const,
            onClick: onSpectate,
            "aria-label": `Back ${player.name}`,
          }
        : { "aria-label": label, role: "group" })}
      data-seat-player-id={player.id}
      className={cn(
        "absolute flex -translate-x-1/2 flex-col items-center outline-none",
        variant === "desktop"
          ? dense
            ? "w-[104px]"
            : "w-[116px]"
          : dense
            ? "w-[76px]"
            : "w-[84px]",
        canSpectate &&
          "pointer-events-auto touch-manipulation rounded-mw-md focus-visible:ring-2 focus-visible:ring-white/30"
      )}
      style={style}
    >
      {/* Status line above the seat; a caret marks whose turn it is. */}
      <span
        aria-hidden
        className={cn(
          "flex h-4 max-w-full items-center justify-center gap-1 text-[12px] leading-4 font-bold whitespace-nowrap",
          status?.tone === "danger"
            ? "text-mw-danger"
            : status?.tone === "uno"
              ? "text-mw-yellow"
              : status?.tone === "strong"
                ? "text-mw-text-1"
                : "text-mw-text-3"
        )}
      >
        {isTurn ? (
          <span
            className="size-0 border-x-[7px] border-t-[8px] border-x-transparent"
            style={{ borderTopColor: `var(--mw-${currentColor})` }}
          />
        ) : status ? (
          <>
            {status.crown && (
              <img
                src={status.crown}
                alt=""
                draggable={false}
                className="h-3.5 w-4 object-contain"
              />
            )}
            <span className="truncate">{status.text}</span>
          </>
        ) : null}
      </span>

      <span className="relative mt-1.5">
        <SeatBubble bubble={bubble} layout={bubbleLayout} />
        {/* A soft pool of the colour in play under the active player. */}
        {isTurn && (
          <span
            aria-hidden
            className="absolute -inset-3 rounded-full opacity-70 blur-md"
            style={{
              background: `radial-gradient(circle, color-mix(in srgb, var(--mw-${currentColor}) 70%, transparent) 0%, transparent 70%)`,
            }}
          />
        )}
        <span
          className={cn(
            "relative block transition-[filter,opacity,transform] duration-(--mw-dur-slow) ease-(--mw-ease-out)",
            isTurn && "scale-[1.06]"
          )}
        >
          <PlayerFace
            player={player}
            size={faceSize}
            alt=""
            dimmed={out}
            fallbackSrc={fallbackSrc}
          />
        </span>
        {accessory && (
          <span className="pointer-events-auto absolute top-1/2 left-[calc(100%+14px)] -translate-y-1/2">
            {accessory}
          </span>
        )}
      </span>

      <span
        className={cn(
          "mt-1 flex max-w-full items-center gap-1 font-extrabold tracking-[-0.01em]",
          variant === "desktop"
            ? "text-[16px] leading-6"
            : "text-[15px] leading-5",
          out ? "text-mw-text-3" : "text-mw-text-1"
        )}
      >
        {speaking && (
          <span
            aria-label="Speaking"
            className="size-1.5 shrink-0 rounded-full bg-mw-green"
          />
        )}
        <span className="truncate">{name}</span>
      </span>
      <span
        className={cn(
          "max-w-full truncate font-medium text-mw-text-3 tabular-nums",
          variant === "desktop"
            ? "text-[14px] leading-5"
            : "text-[13px] leading-4"
        )}
      >
        {detail}
      </span>
    </Root>
  )
}

const EMOJI = /\p{Extended_Pictographic}/u
const HOLD_TEXT_MS = 2000
const HOLD_EMOJI_MS = 1500
const FADE_MS = 220

/**
 * A speech or emoji bubble on the outside of a seat: the player's latest
 * reaction or chat line. Fades in, holds ~2s (emoji ~1.5s), fades out; a new
 * one from the same player replaces it. Kept inside its lane (measured after
 * render) so it never leaves the screen or drifts over the board. Whatever
 * was already there on mount is skipped. Reduced motion: same timing, no
 * movement (the fade collapses with the --mw-dur tokens).
 */
function SeatBubble({
  bubble,
  layout,
}: {
  bubble: Bubble | null
  layout: BubbleLayout
}) {
  const [shown, setShown] = useState<Bubble | null>(null)
  const [visible, setVisible] = useState(false)
  const [shift, setShift] = useState(0)
  const seenRef = useRef<string | null>(bubble?.id ?? null)
  const nodeRef = useRef<HTMLSpanElement | null>(null)
  const timers = useRef<Array<number>>([])

  const compactBody = shown
    ? shown.emoji
      ? shown.body
      : (EMOJI.exec(shown.body)?.[0] ?? "💬")
    : ""
  const emojiOnly = Boolean(shown && (shown.emoji || layout.compact))

  useEffect(() => {
    if (!bubble || seenRef.current === bubble.id) return
    seenRef.current = bubble.id
    for (const timer of timers.current) window.clearTimeout(timer)
    setShown(bubble)
    setShift(0)
    setVisible(false)
    const hold = bubble.emoji || layout.compact ? HOLD_EMOJI_MS : HOLD_TEXT_MS
    timers.current = [
      window.setTimeout(() => setVisible(true), 16),
      window.setTimeout(() => setVisible(false), 16 + FADE_MS + hold),
      window.setTimeout(() => setShown(null), 16 + FADE_MS * 2 + hold),
    ]
  }, [bubble])

  useEffect(
    () => () => {
      for (const timer of timers.current) window.clearTimeout(timer)
    },
    []
  )

  // Keep the bubble inside its lane.
  const [laneStart, laneEnd] = layout.lane
  useLayoutEffect(() => {
    const node = nodeRef.current
    if (!node || layout.placement !== "above") return
    const rect = node.getBoundingClientRect()
    const left = rect.left - shift
    const right = rect.right - shift
    let next = 0
    if (right > laneEnd) next = laneEnd - right
    if (left + next < laneStart) next = laneStart - left
    if (Math.abs(next - shift) > 0.5) setShift(next)
  }, [shown?.id, laneStart, laneEnd, layout.placement, layout.compact])

  if (!shown) return null

  const above = layout.placement === "above"
  const maxWidth = Math.max(40, Math.min(168, laneEnd - laneStart))

  return (
    <span
      ref={nodeRef}
      key={shown.id}
      role="status"
      aria-label={shown.body}
      className={cn(
        "pointer-events-none absolute z-30 flex items-center justify-center bg-mw-selected text-mw-on-selected shadow-mw-pop transition-opacity duration-(--mw-dur-base) ease-(--mw-ease-out)",
        above
          ? "bottom-[calc(100%+30px)] left-1/2"
          : layout.placement === "left"
            ? "top-1/2 right-[calc(100%+8px)] -translate-y-1/2"
            : "top-1/2 left-[calc(100%+8px)] -translate-y-1/2",
        emojiOnly
          ? "size-8 rounded-full text-[18px] leading-none"
          : "h-8 rounded-full px-3 text-[13px] font-bold whitespace-nowrap",
        visible ? "opacity-100" : "opacity-0"
      )}
      style={{
        ...(above ? { translate: `calc(-50% + ${shift}px) 0` } : null),
        ...(emojiOnly ? null : { maxWidth }),
      }}
    >
      <span aria-hidden className={emojiOnly ? "" : "truncate"}>
        {emojiOnly ? compactBody : shown.body}
      </span>
      <span
        aria-hidden
        className={cn(
          "absolute size-2.5 rotate-45 bg-mw-selected",
          above
            ? "-bottom-1"
            : layout.placement === "left"
              ? "top-1/2 -right-1 -translate-y-1/2"
              : "top-1/2 -left-1 -translate-y-1/2"
        )}
        style={
          above
            ? {
                left: `clamp(10px, calc(50% - ${shift}px - 5px), calc(100% - 20px))`,
              }
            : undefined
        }
      />
    </span>
  )
}
