import { Check, Ellipsis, Link2, Mic, MicOff, Music2 } from "lucide-react"
import { useEffect, useLayoutEffect, useRef, useState } from "react"

import { cn } from "@workspace/ui/lib/utils"

import { Wordmark } from "../brand/wordmark"
import { lobbyHelperText, seatStatus, summarizeLobby } from "../lobby/lobby-state"
import { seatStatusLine } from "../lobby/lobby-seat-grid"
import { TableMenu } from "../table/table-menu"
import {
  CopyInviteChip,
  DesktopIconButton,
  DesktopPill,
  DesktopSoundButton,
} from "./desktop-ui"
import { EmptySeat, FaceSeat } from "./desktop-seats"
import type { LobbySummary } from "../lobby/lobby-state"
import type { TableSheetTab } from "../sheet/table-sheet"
import type { SidePanelControl } from "./desktop-game-table"
import type { ReactNode } from "react"
import type { Player, RoomSnapshot } from "@workspace/game"
import type { RoomVoiceController } from "@/lib/use-room-voice"
import { HowToPlayGuide } from "@/components/how-to-play-dialog"
import { unlockRoomMusic, useMusicNeedsTap } from "@/components/music-player"
import { useMusicController, useMusicPanel } from "@/lib/room-music"
import { saveActiveRoomCode } from "@/lib/session"

export type DesktopLobbyProps = {
  room: RoomSnapshot | null
  player: Player
  roomCode: string
  connected: boolean
  error: string | null
  isHost: boolean
  currentPlayerReady: boolean
  onReady: (ready: boolean) => void
  onStart: () => void
  onCopyInvite: () => Promise<void>
  voice: RoomVoiceController
  /**
   * Chat · Voice · Music, the same side panel as the game table. The room
   * renders it (chat state lives there) with the control given here.
   */
  renderSidePanel: (control: SidePanelControl) => ReactNode
}

/**
 * The desktop waiting room (>680px) in the mobile design language. Same
 * layout as before: a top bar, the table in the middle and the side column
 * on the right. The top bar and side panel match the game table, so starting
 * the game only turns the lights on. The table is the game's stadium with the
 * lights off; every seat the room allows sits on its rim (you at the
 * bottom), and the code, copy link and the one main action sit in the middle.
 */
export function DesktopLobby({
  room,
  player,
  roomCode,
  connected,
  error,
  isHost,
  currentPlayerReady,
  onReady,
  onStart,
  onCopyInvite,
  voice,
  renderSidePanel,
}: DesktopLobbyProps) {
  const summary = summarizeLobby(room, player.id, isHost)
  const visibleError = error ?? voice.error
  const wide = useMinWidth(1024)
  const [sideTab, setSideTab] = useState<TableSheetTab>("chat")
  const [sideCollapsed, setSideCollapsed] = useState(false)
  const [floatOpen, setFloatOpen] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [howToOpen, setHowToOpen] = useState(false)

  function openSide(tab: TableSheetTab) {
    setSideTab(tab)
    if (wide) setSideCollapsed(false)
    else setFloatOpen(true)
  }

  // Anything else that opens the shared music panel (the lounge HUD, a DJ
  // shortcut) lands in the side column's Music tab, as on the table.
  const musicPanel = useMusicPanel()
  useEffect(() => {
    if (!musicPanel.open) return
    musicPanel.setOpen(false)
    openSide("music")
  }, [musicPanel.open])

  const collapsed = wide ? sideCollapsed : !floatOpen
  const side = renderSidePanel({
    tab: sideTab,
    onTabChange: setSideTab,
    collapsed,
    onCollapsedChange: (next) => {
      if (wide) setSideCollapsed(next)
      else setFloatOpen(!next)
    },
    floating: !wide && floatOpen,
  })

  return (
    <>
      <main className="relative flex h-dvh flex-col overflow-hidden bg-mw-bg font-mw text-mw-text-1 antialiased">
        <LobbyHeader
          connected={connected}
          summary={summary}
          voice={voice}
          menuOpen={menuOpen}
          onToggleMenu={() => setMenuOpen((open) => !open)}
          onCloseMenu={() => setMenuOpen(false)}
          onHowToPlay={() => setHowToOpen(true)}
          onOpenSide={openSide}
          onCopyInvite={onCopyInvite}
        />

        <div className="relative flex min-h-0 flex-1 gap-4 pr-6 pb-5 pl-6">
          <LobbyStage
            room={room}
            player={player}
            summary={summary}
            voiceStates={voice.voiceStates}
          >
            <LobbyCentre
              roomCode={roomCode}
              connected={connected}
              summary={summary}
              isHost={isHost}
              currentPlayerReady={currentPlayerReady}
              error={visibleError}
              onReady={onReady}
              onStart={onStart}
              onCopyInvite={onCopyInvite}
            />
          </LobbyStage>

          {!wide && floatOpen ? (
            <>
              {/* Keeps the rail's room so the table does not jump. */}
              <span aria-hidden className="w-[60px] shrink-0" />
              <button
                type="button"
                aria-label="Close the side panel"
                tabIndex={-1}
                onClick={() => setFloatOpen(false)}
                className="absolute inset-0 z-[55] cursor-default bg-mw-scrim"
              />
              <div className="absolute top-0 right-6 bottom-5 z-[56] flex w-[min(380px,calc(100%-48px))] animate-[mw-pop-in_var(--mw-dur-base)_var(--mw-ease-out)] flex-col">
                {side}
              </div>
            </>
          ) : collapsed ? (
            <div className="flex shrink-0 flex-col">{side}</div>
          ) : (
            <div className="flex w-[320px] shrink-0 flex-col xl:w-[360px]">
              {side}
            </div>
          )}
        </div>
      </main>
      <HowToPlayGuide open={howToOpen} onOpenChange={setHowToOpen} />
    </>
  )
}

function useMinWidth(px: number) {
  const query = `(min-width: ${px}px)`
  const [matches, setMatches] = useState(() =>
    typeof window === "undefined" ? true : window.matchMedia(query).matches
  )
  useEffect(() => {
    const list = window.matchMedia(query)
    const update = () => setMatches(list.matches)
    update()
    list.addEventListener("change", update)
    return () => list.removeEventListener("change", update)
  }, [query])
  return matches
}

/* ------------------------------------------------------------------ */
/* Top bar: the same controls, sizes and order as the game table's.    */
/* ------------------------------------------------------------------ */

function LobbyHeader({
  connected,
  summary,
  voice,
  menuOpen,
  onToggleMenu,
  onCloseMenu,
  onHowToPlay,
  onOpenSide,
  onCopyInvite,
}: {
  connected: boolean
  summary: LobbySummary
  voice: RoomVoiceController
  menuOpen: boolean
  onToggleMenu: () => void
  onCloseMenu: () => void
  onHowToPlay: () => void
  onOpenSide: (tab: TableSheetTab) => void
  onCopyInvite: () => Promise<void>
}) {
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return
    const timer = window.setTimeout(() => setCopied(false), 1600)
    return () => window.clearTimeout(timer)
  }, [copied])
  const micOn = Boolean(voice.enabled && !voice.muted)
  // Same wording as the table's mic button.
  const micLabel = voice.error
    ? voice.error
    : !voice.enabled
      ? "Join voice"
      : voice.muted
        ? "Unmute mic"
        : "Mute mic"
  const status = !connected
    ? "Reconnecting…"
    : summary.seatCount < 2
      ? "Waiting for friends"
      : summary.everyoneReady
        ? "Everyone's ready"
        : `${summary.readyCount} of ${summary.activeCount} ready`

  return (
    <header className="relative z-[62] flex shrink-0 items-center gap-3 px-6 pt-4 pb-3">
      <Wordmark className="mr-1 text-[30px]" />
      <div
        role="status"
        aria-live="polite"
        className="flex h-11 min-w-0 shrink-0 items-center gap-2.5 rounded-full bg-mw-surface-2 pr-5 pl-4 text-[16px] font-extrabold tracking-[-0.01em] whitespace-nowrap"
      >
        <span
          aria-hidden
          className={cn(
            "size-2 shrink-0 rounded-full",
            connected
              ? summary.everyoneReady
                ? "bg-mw-green"
                : "bg-mw-yellow"
              : "animate-pulse bg-mw-text-4 motion-reduce:animate-none"
          )}
        />
        {status}
      </div>
      <span className="flex-1" />

      <DesktopIconButton
        aria-label={micLabel}
        title={micLabel}
        active={micOn}
        disabled={voice.connecting}
        onClick={voice.toggle}
        className={cn(voice.error && !micOn && "text-mw-danger")}
      >
        {micOn ? <Mic strokeWidth={2.2} /> : <MicOff strokeWidth={2.2} />}
      </DesktopIconButton>

      <div
        role="group"
        aria-label="Music and sound"
        className="flex h-11 shrink-0 items-center rounded-full bg-mw-surface-2 [&>button]:bg-transparent"
      >
        <MusicIconButton onOpen={() => onOpenSide("music")} />
        <DesktopSoundButton />
      </div>

      <DesktopIconButton
        aria-label={copied ? "Invite link copied" : "Copy invite link"}
        title={copied ? "Copied" : "Copy invite link"}
        onClick={() => {
          void onCopyInvite().then(() => setCopied(true))
        }}
        className={cn(copied && "text-mw-green")}
      >
        {copied ? <Check strokeWidth={2.4} /> : <Link2 strokeWidth={2.2} />}
      </DesktopIconButton>

      {/* The phone's menu card, anchored under this button. */}
      <div className="relative [&>[role=dialog]]:top-[54px] [&>[role=dialog]]:right-0">
        <DesktopIconButton
          aria-label="Menu"
          aria-expanded={menuOpen}
          title="Menu"
          onClick={onToggleMenu}
          className={cn(menuOpen && "bg-mw-surface-3")}
        >
          <Ellipsis strokeWidth={2.4} />
        </DesktopIconButton>
        <TableMenu
          open={menuOpen}
          onClose={onCloseMenu}
          onHowToPlay={onHowToPlay}
          onVoiceSettings={() => onOpenSide("voice")}
        />
      </div>
    </header>
  )
}

/** Opens the side column's Music tab. Equaliser bars while a song plays. */
function MusicIconButton({ onOpen }: { onOpen: () => void }) {
  const controller = useMusicController()
  const needsTap = useMusicNeedsTap()
  const playing = controller?.snapshot?.status === "playing"
  const label = needsTap
    ? "Music: tap to hear the room's music"
    : playing
      ? `Music: ${controller.snapshot?.nowPlaying?.title ?? "playing"}`
      : "Music"

  return (
    <DesktopIconButton
      aria-label={label}
      title={label}
      badge={needsTap}
      onClick={() => {
        if (needsTap) unlockRoomMusic()
        onOpen()
      }}
    >
      {playing && !needsTap ? (
        <span aria-hidden className="flex h-4 items-end gap-[3px]">
          {[0, 180, 360].map((delay) => (
            <span
              key={delay}
              data-mw-motion
              className="h-full w-[3px] origin-bottom rounded-full bg-current motion-safe:animate-[mw-eq_900ms_ease-in-out_infinite_alternate]"
              style={{ animationDelay: `${delay}ms` }}
            />
          ))}
          <style>{`@keyframes mw-eq{0%{transform:scaleY(.3)}100%{transform:scaleY(1)}}`}</style>
        </span>
      ) : (
        <Music2 strokeWidth={2.1} />
      )}
    </DesktopIconButton>
  )
}

/* ------------------------------------------------------------------ */
/* The table                                                           */
/* ------------------------------------------------------------------ */

/** Wood under the seats, for the speaking ring's offset gap. */
const WOOD_EDGE = "#4b2917"

function useBoxSize<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [size, setSize] = useState({ width: 0, height: 0 })
  useLayoutEffect(() => {
    const element = ref.current
    if (!element) return
    const update = () =>
      setSize({ width: element.clientWidth, height: element.clientHeight })
    update()
    const observer = new ResizeObserver(update)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  return [ref, size] as const
}

/**
 * Evenly spaced points along a stadium's rim (round ends, flat top and
 * bottom), starting at the bottom centre and going clockwise on screen:
 * left along the bottom, up the left end, across the top, down the right.
 */
function stadiumSeats(width: number, height: number, count: number) {
  const r = height / 2
  const flat = Math.max(0, width - 2 * r)
  const arc = Math.PI * r
  const perimeter = 2 * flat + 2 * arc
  const points: Array<{ x: number; y: number; side: "top" | "bottom" | "end" }> = []
  for (let index = 0; index < count; index++) {
    let s = (index * perimeter) / count
    // Bottom, from the centre to the left end.
    if (s <= flat / 2) {
      points.push({ x: width / 2 - s, y: height, side: "bottom" })
      continue
    }
    s -= flat / 2
    // Left end, bottom to top.
    if (s <= arc) {
      const a = Math.PI / 2 + s / r
      points.push({
        x: r + Math.cos(a) * r,
        y: r + Math.sin(a) * r,
        side: Math.sin(a) < -0.5 ? "top" : Math.sin(a) > 0.5 ? "bottom" : "end",
      })
      continue
    }
    s -= arc
    // Top, left to right.
    if (s <= flat) {
      points.push({ x: r + s, y: 0, side: "top" })
      continue
    }
    s -= flat
    // Right end, top to bottom.
    if (s <= arc) {
      const a = -Math.PI / 2 + s / r
      points.push({
        x: width - r + Math.cos(a) * r,
        y: r + Math.sin(a) * r,
        side: Math.sin(a) < -0.5 ? "top" : Math.sin(a) > 0.5 ? "bottom" : "end",
      })
      continue
    }
    s -= arc
    // Bottom, right end back towards the centre.
    points.push({ x: width - r - s, y: height, side: "bottom" })
  }
  return points
}

function LobbyStage({
  room,
  player,
  summary,
  voiceStates,
  children,
}: {
  room: RoomSnapshot | null
  player: Player
  summary: LobbySummary
  voiceStates: RoomVoiceController["voiceStates"]
  children: ReactNode
}) {
  const [ref, box] = useBoxSize<HTMLDivElement>()
  const compact = box.height < 600 || box.width < 720
  const face = compact ? 60 : 72
  // Room round the table for faces and their labels.
  const padX = face / 2 + 44
  const padY = face / 2 + 50
  const availW = Math.max(0, box.width - 2 * padX)
  const availH = Math.max(0, box.height - 2 * padY)
  // A wide stadium; on narrow stages it rounds towards a circle so the
  // middle still fits the code and the main pill.
  const tableH = Math.min(availH, availW, Math.max(availW / 1.8, 440))
  const tableW = Math.min(availW, tableH * 2.2)
  const left = (box.width - tableW) / 2
  const top = (box.height - tableH) / 2

  // You at the bottom centre, the rest in seat order after you.
  const players = [...summary.players].sort((a, b) => a.seat - b.seat)
  const selfIndex = players.findIndex((candidate) => candidate.id === player.id)
  const ordered =
    selfIndex < 0
      ? players
      : [...players.slice(selfIndex), ...players.slice(0, selfIndex)]
  const total = Math.max(summary.maxPlayers, ordered.length)
  const seats = tableW > 0 ? stadiumSeats(tableW, tableH, total) : []

  return (
    <div
      ref={ref}
      aria-label="Table"
      className="relative min-h-0 min-w-0 flex-1"
      style={{ ["--seat-offset" as string]: WOOD_EDGE }}
    >
      {tableW > 0 && (
        <>
          {/* The old Uno wood table (shared class), in the game's stadium. */}
          <div
            aria-hidden="true"
            className="uno-wood-table absolute rounded-full"
            style={{ left, top, width: tableW, height: tableH }}
          />
          <div
            className="absolute flex flex-col items-center justify-center"
            style={{ left, top, width: tableW, height: tableH }}
          >
            {children}
          </div>
          <div
            role="list"
            aria-label={`Seats, ${ordered.length} of ${summary.maxPlayers} taken`}
          >
            {seats.map((point, index) => {
              const candidate = ordered[index]
              const x = left + point.x
              const y = top + point.y
              const above = point.side === "top"
              const slotStyle = above
                ? { left: x, bottom: box.height - y - face / 2 }
                : { left: x, top: y - face / 2 }
              if (index >= ordered.length) {
                return (
                  <div
                    key={`empty-${index}`}
                    className="absolute -translate-x-1/2"
                    style={{ left: x, top: y - face / 2 }}
                  >
                    <EmptySeat size={face} onWood />
                  </div>
                )
              }
              const status = seatStatus(candidate, {
                hostPlayerId: room?.hostPlayerId ?? null,
                voteKickedIds: summary.voteKickedIds,
              })
              const voice = voiceStates[candidate.id]
              return (
                <div
                  key={candidate.id}
                  className="absolute w-[136px] -translate-x-1/2 [text-shadow:0_1px_3px_rgb(0_0_0/0.7)]"
                  style={slotStyle}
                >
                  <FaceSeat
                    player={candidate}
                    size={face}
                    index={index}
                    labelsAbove={above}
                    dimmed={status === "away" || status === "out"}
                    speaking={Boolean(
                      voice?.enabled && !voice.muted && voice.speaking
                    )}
                    lineTone={status === "out" ? "danger" : "muted"}
                    line={seatStatusLine({
                      isYou: candidate.id === player.id,
                      isHost: candidate.id === room?.hostPlayerId,
                      status,
                    })}
                  />
                </div>
              )
            })}
          </div>
        </>
      )}
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Middle of the table                                                 */
/* ------------------------------------------------------------------ */

function LobbyCentre({
  roomCode,
  connected,
  summary,
  isHost,
  currentPlayerReady,
  error,
  onReady,
  onStart,
  onCopyInvite,
}: {
  roomCode: string
  connected: boolean
  summary: LobbySummary
  isHost: boolean
  currentPlayerReady: boolean
  error: string | null
  onReady: (ready: boolean) => void
  onStart: () => void
  onCopyInvite: () => Promise<void>
}) {
  const helper = lobbyHelperText(summary, { isHost })
  function leave() {
    // No server-side "leave": like closing the tab, the seat shows as Away
    // and the invite link brings you back to it.
    saveActiveRoomCode("")
    window.location.assign("/")
  }

  return (
    <div
      data-mw-motion
      className="flex animate-[mw-rise-in_var(--mw-dur-slow)_var(--mw-ease-out)_both] flex-col items-center px-6 text-center"
    >
      <p
        role="status"
        className="text-[15px] leading-5 font-semibold text-white/72 [text-shadow:0_1px_2px_rgb(0_0_0/0.45)]"
      >
        {connected ? "Table code" : "Reconnecting…"}
      </p>
      <p
        aria-label={roomCode.split("").join(" ")}
        className="mt-2 pl-[0.1em] text-[clamp(44px,5.4vw,68px)] leading-none font-[900] tracking-[0.1em] whitespace-nowrap text-mw-text-1 tabular-nums select-all"
      >
        {roomCode}
      </p>
      <CopyInviteChip onCopy={onCopyInvite} className="mt-4" />

      <div className="mt-[clamp(24px,4.6vh,44px)] flex flex-col items-center">
        {isHost ? (
          <DesktopPill
            variant={summary.canStart ? "primary" : "secondary"}
            disabled={!summary.canStart}
            onClick={onStart}
            className="w-[220px] disabled:bg-black/45 disabled:text-white/65 disabled:opacity-100"
          >
            Start game
          </DesktopPill>
        ) : summary.selfVoteKicked ? null : currentPlayerReady ? (
          <DesktopPill
            variant="secondary"
            onClick={() => onReady(false)}
            className="w-[220px]"
          >
            Not ready
          </DesktopPill>
        ) : (
          <DesktopPill onClick={() => onReady(true)} className="w-[220px]">
            I'm ready
          </DesktopPill>
        )}

        <div className="flex min-h-9 w-full max-w-[300px] items-start justify-center pt-2.5">
          {(error || helper) && (
            <p
              role={error ? "alert" : undefined}
              aria-live="polite"
              className={cn(
                "text-center text-[13px] leading-[18px] text-pretty",
                "rounded-full bg-black/35 px-3 py-1",
                error ? "font-medium text-mw-danger" : "text-white/80"
              )}
            >
              {error ?? helper}
            </p>
          )}
        </div>

        <DesktopPill
          variant="destructive"
          size="md"
          onClick={leave}
          // A darker wash so the red tint still reads on the wood.
          className="w-[128px] bg-black/45 [@media(hover:hover)]:hover:bg-black/60"
        >
          Leave
        </DesktopPill>
      </div>
    </div>
  )
}
