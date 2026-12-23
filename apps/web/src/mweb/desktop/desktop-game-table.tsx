import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"
import {
  ArrowLeftRight,
  Check,
  Crown,
  Ellipsis,
  Hand,
  Link2,
  Mic,
  MicOff,
  Music2,
  Repeat2,
  Shuffle,
  Smile,
  Volume2,
  VolumeX,
} from "lucide-react"

import { AVATAR_REACTION_EMOJIS } from "@workspace/game"
import { cn } from "@workspace/ui/lib/utils"
import { IconButton, PillButton } from "../ui"
import { Wordmark } from "../brand/wordmark"
import { TableSeats } from "../table/table-seats"
import {
  StagedCardsFan,
  TablePiles,
  colourLabel,
  flyFrom,
} from "../table/table-piles"
import { TableMenu } from "../table/table-menu"
import {
  ActionChip,
  ColourPicker,
  ReactionPicker,
  SwapTargetPicker,
} from "../table/table-actions"
import { desktopSeatPositions } from "./seat-layout"
import type { TableGeometry } from "../table/table-seats"
import type { MobileGameTableProps } from "../table/mobile-game-table"
import type { TableSheetTab } from "../sheet/table-sheet"
import type { ReactNode } from "react"
import type { PlayColor } from "@workspace/game"
import { PartyExperience } from "@/components/party-experience"
import { HowToPlayGuide } from "@/components/how-to-play-dialog"
import { unlockRoomMusic, useMusicNeedsTap } from "@/components/music-player"
import { useMusicController, useMusicPanel } from "@/lib/room-music"
import { playFx } from "@/lib/sound"
import { useSoundSystem } from "@/lib/use-sound-system"

export type SidePanelControl = {
  tab: TableSheetTab
  onTabChange: (tab: TableSheetTab) => void
  collapsed: boolean
  onCollapsedChange: (collapsed: boolean) => void
  /** Narrow windows: the panel floats over the table when open. */
  floating: boolean
}

export type DesktopGameTableProps = Omit<
  MobileGameTableProps,
  "renderChatSheet" | "tableOverlay"
> & {
  onCopyInvite: () => Promise<void>
  /** The last move, as a quiet line in the top bar. */
  lastMove: ReactNode
  /** Keyboard hints under the action pills. */
  shortcutHints: ReactNode
  /** Drawn inside the table box with the real seat positions (direction pulse). */
  renderTableOverlay: (
    seats: Array<{ playerId: string; left: number; top: number }>
  ) => ReactNode
  sideTab: TableSheetTab
  onSideTabChange: (tab: TableSheetTab) => void
  sideCollapsed: boolean
  onSideCollapsedChange: (collapsed: boolean) => void
  renderSidePanel: (control: SidePanelControl) => ReactNode
}

type FlightRect = { left: number; top: number; width: number; height: number }

/** How far the table runs under the hand (matches --hand-overlap). */
const HAND_OVERLAP = 58
/** Face centre to the rim. */
const SEAT_INSET = 40
/** Uno card "sm", which the pile scales. */
const CARD_HEIGHT = 102

const HOVER_SURFACE = "hover:bg-mw-surface-3"

/**
 * The game on a desktop, in the phone's design language: round controls in
 * grouped pills on top, the same stadium table (wider, with everyone round
 * the rim and you at the bottom), your hand over the bottom rim, three
 * action pills under it, and Chat · Voice · Music in the side column.
 * Logic and sockets stay in the room route; this only lays it out.
 */
export function DesktopGameTable(props: DesktopGameTableProps) {
  const { room, gameFinished, isSelfEliminated, avatarFor } = props
  const game = room.game
  const currentColor: PlayColor = game?.currentColor ?? "red"

  const [menuOpen, setMenuOpen] = useState(false)
  const [howToOpen, setHowToOpen] = useState(false)
  const [reactionsOpen, setReactionsOpen] = useState(false)
  const [colourOpen, setColourOpen] = useState(true)
  const wide = useMinWidth(1180)
  const [floatOpen, setFloatOpen] = useState(false)

  const { onSideTabChange, onSideCollapsedChange } = props
  function openSide(tab: TableSheetTab) {
    onSideTabChange(tab)
    if (wide) onSideCollapsedChange(false)
    else setFloatOpen(true)
  }

  // Anything else that opens the shared music panel (the lounge HUD, a DJ
  // shortcut) lands in the side column's Music tab instead.
  const musicPanel = useMusicPanel()
  useEffect(() => {
    if (!musicPanel.open) return
    musicPanel.setOpen(false)
    openSide("music")
  }, [musicPanel.open])

  useEffect(() => {
    if (props.needsColor && !props.chosenColor) setColourOpen(true)
  }, [props.needsColor, props.chosenColor])

  useEffect(() => {
    if (game?.turnPlayerId === null) setReactionsOpen(false)
  }, [game?.turnPlayerId])

  const reactionsAvailable = Boolean(game) && game?.turnPlayerId !== null
  const collapsed = wide ? props.sideCollapsed : !floatOpen

  const side = props.renderSidePanel({
    tab: props.sideTab,
    onTabChange: onSideTabChange,
    collapsed,
    onCollapsedChange: (next) => {
      if (wide) onSideCollapsedChange(next)
      else setFloatOpen(!next)
    },
    floating: !wide && floatOpen,
  })

  return (
    <>
      <main
        className="relative flex h-dvh flex-col overflow-hidden bg-mw-bg font-mw text-mw-text-1 antialiased"
        style={{ WebkitTapHighlightColor: "transparent" }}
      >
        {props.overlays}

        <TopBar
          {...props}
          menuOpen={menuOpen}
          onToggleMenu={() => setMenuOpen((open) => !open)}
          onCloseMenu={() => setMenuOpen(false)}
          onHowToPlay={() => setHowToOpen(true)}
          onOpenSide={openSide}
        />

        <div className="relative flex min-h-0 flex-1 gap-4 pr-6 pb-5 pl-6">
          <section
            aria-label="Table"
            className="relative flex min-w-0 flex-1 flex-col"
          >
            {/* Errors and support requests float under the bar. */}
            <div className="pointer-events-none absolute inset-x-0 top-1 z-40 flex flex-col items-center gap-2">
              {props.errorBanner}
              {props.supportInbox && (
                <div className="pointer-events-auto flex w-full max-w-[440px] flex-col gap-2">
                  {props.supportInbox}
                </div>
              )}
            </div>

            <Stage
              {...props}
              currentColor={currentColor}
              selfAccessory={
                reactionsAvailable ? (
                  <button
                    type="button"
                    aria-label="React"
                    title="React"
                    aria-pressed={reactionsOpen}
                    onClick={() => setReactionsOpen((open) => !open)}
                    className={cn(
                      "relative grid size-10 place-items-center rounded-full transition-[background-color,color,transform] duration-(--mw-dur-fast) outline-none focus-visible:ring-2 focus-visible:ring-white/30 active:scale-[0.94] [&_svg]:size-5",
                      reactionsOpen
                        ? "bg-mw-selected text-mw-on-selected"
                        : "bg-black/35 text-mw-text-1 ring-1 ring-white/15 backdrop-blur-md hover:bg-black/50"
                    )}
                  >
                    <Smile strokeWidth={2.2} />
                  </button>
                ) : null
              }
              pickers={
                <>
                  {props.needsColor && colourOpen && !isSelfEliminated && (
                    <ColourPicker
                      value={props.chosenColor}
                      onChange={(color) => {
                        props.onChooseColor(color)
                        setColourOpen(false)
                      }}
                      onClose={
                        props.chosenColor
                          ? () => setColourOpen(false)
                          : undefined
                      }
                    />
                  )}
                  {props.needsSwap &&
                    !props.swapWithPlayerId &&
                    !isSelfEliminated &&
                    !(props.needsColor && colourOpen) && (
                      <SwapTargetPicker
                        players={props.swapTargets}
                        value={props.swapWithPlayerId}
                        onChange={props.onSwapWith}
                        avatarFor={avatarFor}
                      />
                    )}
                  {reactionsOpen && (
                    <ReactionPicker
                      emojis={AVATAR_REACTION_EMOJIS}
                      onReact={(emoji) => {
                        props.onReact(emoji)
                        setReactionsOpen(false)
                      }}
                      onClose={() => setReactionsOpen(false)}
                    />
                  )}
                </>
              }
              onReopenColour={() => setColourOpen(true)}
            />

            <ActionBar {...props} />
          </section>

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

      {props.dialogs}
      <span className="sr-only">{gameFinished ? "Match over" : ""}</span>
    </>
  )
}

/**
 * Wordmark, whose turn it is and the last move on the left; mic, music and
 * sound, invite and the menu on the right. 44px round controls; related ones
 * share a pill.
 */
function TopBar(
  props: DesktopGameTableProps & {
    menuOpen: boolean
    onToggleMenu: () => void
    onCloseMenu: () => void
    onHowToPlay: () => void
    onOpenSide: (tab: TableSheetTab) => void
  }
) {
  const { voice } = props
  const micOn = Boolean(voice.enabled && !voice.muted)
  const sound = useSoundSystem()
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (!copied) return
    const timer = window.setTimeout(() => setCopied(false), 1600)
    return () => window.clearTimeout(timer)
  }, [copied])

  return (
    <header className="relative z-[62] flex shrink-0 items-center gap-3 px-6 pt-4 pb-3">
      <Wordmark className="mr-1 text-[30px]" />
      <StatusPill {...props} />
      <div className="flex min-w-0 flex-1 items-center">{props.lastMove}</div>

      <IconButton
        aria-label={
          voice.error
            ? voice.error
            : !voice.enabled
              ? "Join voice"
              : voice.muted
                ? "Unmute mic"
                : "Mute mic"
        }
        title={!voice.enabled ? "Join voice" : micOn ? "Mute mic" : "Unmute mic"}
        active={micOn}
        disabled={voice.connecting}
        onClick={voice.toggle}
        className={cn(
          !micOn && HOVER_SURFACE,
          voice.error && !micOn && "text-mw-danger"
        )}
      >
        {micOn ? <Mic strokeWidth={2.2} /> : <MicOff strokeWidth={2.2} />}
      </IconButton>

      <div
        role="group"
        aria-label="Music and sound"
        className="flex h-11 shrink-0 items-center rounded-full bg-mw-surface-2"
      >
        <MusicButton onOpen={() => props.onOpenSide("music")} />
        <button
          type="button"
          role="switch"
          aria-checked={sound.enabled}
          aria-label="Sound effects"
          title={sound.enabled ? "Sound effects on" : "Sound effects off"}
          onClick={() => {
            const next = !sound.enabled
            sound.setEnabled(next)
            if (next) playFx("buttonSoft", { volume: 0.5 })
          }}
          className={cn(
            "grid size-11 place-items-center rounded-full outline-none hover:bg-mw-surface-3 focus-visible:ring-2 focus-visible:ring-white/30 active:bg-mw-surface-3 [&_svg]:size-5",
            sound.enabled ? "text-mw-text-1" : "text-mw-text-3"
          )}
        >
          {sound.enabled ? (
            <Volume2 strokeWidth={2.2} />
          ) : (
            <VolumeX strokeWidth={2.2} />
          )}
        </button>
      </div>

      <IconButton
        aria-label={copied ? "Invite link copied" : "Copy invite link"}
        title={copied ? "Copied" : "Copy invite link"}
        onClick={() => {
          void props.onCopyInvite().then(() => setCopied(true))
        }}
        className={cn(HOVER_SURFACE, copied && "text-mw-green")}
      >
        {copied ? <Check strokeWidth={2.4} /> : <Link2 strokeWidth={2.2} />}
      </IconButton>

      {/* The phone's menu card, anchored under this button. */}
      <div className="relative [&>[role=dialog]]:top-[54px] [&>[role=dialog]]:right-0">
        <IconButton
          aria-label="Menu"
          aria-expanded={props.menuOpen}
          title="Menu"
          onClick={props.onToggleMenu}
          className={cn(HOVER_SURFACE, props.menuOpen && "bg-mw-surface-3")}
        >
          <Ellipsis strokeWidth={2.4} />
        </IconButton>
        <TableMenu
          open={props.menuOpen}
          onClose={props.onCloseMenu}
          onHowToPlay={props.onHowToPlay}
          onVoiceSettings={() => props.onOpenSide("voice")}
        />
      </div>
    </header>
  )
}

function StatusPill({
  room,
  isMyTurn,
  gameFinished,
  winnerName,
  turnPlayerName,
}: DesktopGameTableProps) {
  const text = gameFinished
    ? winnerName
      ? `${winnerName} won`
      : "Match over"
    : isMyTurn
      ? "Your turn"
      : room.game?.lastGift
        ? "Last gift…"
        : `${turnPlayerName ?? "Someone"}'s turn`
  const mine = isMyTurn && !gameFinished
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex h-11 max-w-[280px] min-w-0 shrink-0 items-center gap-2.5 rounded-full bg-mw-surface-2 pr-5 pl-4 text-[16px] font-extrabold tracking-[-0.01em] whitespace-nowrap"
    >
      {gameFinished ? (
        <Crown
          aria-hidden
          className="size-4 shrink-0 text-mw-yellow"
          strokeWidth={2.4}
        />
      ) : (
        <span
          aria-hidden
          className={cn(
            "size-2.5 shrink-0 rounded-full",
            mine && "motion-safe:animate-pulse"
          )}
          style={{
            background: mine
              ? `var(--mw-${room.game?.currentColor ?? "red"})`
              : "var(--mw-text-4)",
          }}
        />
      )}
      <span className="min-w-0 truncate">{text}</span>
    </div>
  )
}

function MusicButton({ onOpen }: { onOpen: () => void }) {
  const controller = useMusicController()
  const needsTap = useMusicNeedsTap()
  const playing = controller?.snapshot?.status === "playing"
  const label = needsTap
    ? "Music: tap to hear the room's music"
    : playing
      ? `Music: ${controller.snapshot?.nowPlaying?.title ?? "playing"}`
      : "Music"
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={() => {
        if (needsTap) unlockRoomMusic()
        onOpen()
      }}
      className="relative grid size-11 place-items-center rounded-full text-mw-text-1 outline-none hover:bg-mw-surface-3 focus-visible:ring-2 focus-visible:ring-white/30 active:bg-mw-surface-3 [&_svg]:size-5"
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
        <Music2 strokeWidth={2.2} />
      )}
      {needsTap && (
        <span
          aria-hidden
          className="absolute top-2 right-2 size-2 rounded-full bg-mw-red"
        />
      )}
    </button>
  )
}

/**
 * The table and your hand. The table is a stadium sized from the room it
 * has (container units), seats are placed on its rim by angle, and the hand
 * overlaps the bottom rim like on the phone.
 */
function Stage(
  props: DesktopGameTableProps & {
    currentColor: PlayColor
    selfAccessory: ReactNode
    pickers: ReactNode
    onReopenColour: () => void
  }
) {
  const { room, currentColor, gameFinished } = props
  const game = room.game
  const stageRef = useRef<HTMLDivElement | null>(null)
  const boxRef = useRef<HTMLDivElement | null>(null)
  const pilesRef = useRef<HTMLDivElement | null>(null)
  const columnRef = useRef<HTMLDivElement | null>(null)
  const [geometry, setGeometry] = useState<TableGeometry | null>(null)
  // Unmeasured (or zero, as in jsdom): fall back to a typical table.
  const boxWidth = geometry?.box.width || 900
  const boxHeight = geometry?.box.height || 560

  useEffect(() => {
    const nodes = [stageRef, boxRef, pilesRef, columnRef].map(
      (ref) => ref.current
    )
    if (nodes.some((node) => !node) || typeof ResizeObserver === "undefined")
      return
    const [stage, box, piles, column] = nodes as Array<HTMLDivElement>
    const measure = () => {
      const rect = (node: HTMLElement) => {
        const r = node.getBoundingClientRect()
        return {
          left: r.left,
          top: r.top,
          right: r.right,
          bottom: r.bottom,
          width: r.width,
          height: r.height,
        }
      }
      const stageRect = stage.getBoundingClientRect()
      setGeometry({
        box: rect(box),
        piles: rect(piles),
        column: rect(column),
        // Bubbles stay inside the table column, clear of the side panel.
        viewportWidth: stageRect.right,
        headerBottom: stageRect.top,
      })
    }
    const observer = new ResizeObserver(measure)
    for (const node of nodes) observer.observe(node as Element)
    window.addEventListener("resize", measure)
    measure()
    return () => {
      observer.disconnect()
      window.removeEventListener("resize", measure)
    }
  }, [])

  const dense = props.orderedPlayers.length >= 6
  const faceSize = dense ? 60 : 68
  // Your face sits just above the hand: half a face, then your name and
  // count, then the hand's overlap.
  const selfClearance = HAND_OVERLAP + faceSize / 2 + 54
  const seatPosition = useMemo(
    () =>
      desktopSeatPositions(boxWidth, boxHeight, SEAT_INSET, selfClearance),
    [boxWidth, boxHeight, selfClearance]
  )
  // The pile fills the gap between the top seats' labels and your status
  // line, scaled to fit: deck, then the colour / order chip under it.
  const others = props.orderedPlayers.length - 1
  const topSeatsBottom =
    others === 2 ? 40 : SEAT_INSET + faceSize / 2 + 4 + 24 + 20
  const selfStatusTop =
    boxHeight - selfClearance - faceSize / 2 - 26
  const pileRoom = selfStatusTop - topSeatsBottom - 28
  const pileScale = Math.max(
    0.78,
    Math.min(1.3, (pileRoom - 44) / CARD_HEIGHT)
  )
  const pileHeight = CARD_HEIGHT * pileScale + 44
  const pileTop = Math.max(
    topSeatsBottom + 10,
    topSeatsBottom + (selfStatusTop - topSeatsBottom - pileHeight) / 2
  )
  const pulseSeats = props.orderedPlayers.map((player, index) => ({
    playerId: player.id,
    ...seatPosition(index, props.orderedPlayers.length),
  }))

  const showRecap = gameFinished && Boolean(props.recap)
  const tableOverlay = props.renderTableOverlay(pulseSeats)
  const pulseOn = Boolean(tableOverlay)

  // --- Staged cards (same behaviour as the phone): cards fly from the hand
  // to the fan and back, the rest of the hand steps back while anything of
  // yours is put up, and the take-back hint shows twice per session. ---
  const ownStaged = props.canEditStaged && props.stagedCards.length > 0
  const handRects = useRef(new Map<string, FlightRect>())
  const takeBackRects = useRef(new Map<string, FlightRect>())
  const previousStaged = useRef<Array<string>>([])
  const stagedIds = props.stagedCards.map((card) => card.id).join(":")
  useLayoutEffect(() => {
    const now = props.stagedCards.map((card) => card.id)
    for (const id of previousStaged.current) {
      if (now.includes(id)) continue
      const from = takeBackRects.current.get(id)
      takeBackRects.current.delete(id)
      if (!from || typeof CSS === "undefined") continue
      const target = document.querySelector<HTMLElement>(
        `[data-self-hand] [data-hand-card="${CSS.escape(id)}"]`
      )
      if (target) flyFrom(target, from)
    }
    previousStaged.current = now
  }, [stagedIds])
  const [hintAllowed, setHintAllowed] = useState(false)
  useEffect(() => {
    if (!ownStaged) return
    const key = "mweb:staged-hint-count"
    const count = Number(window.sessionStorage.getItem(key) ?? "0")
    setHintAllowed(count < 2)
    window.sessionStorage.setItem(key, String(count + 1))
  }, [ownStaged])
  const stagedLabel =
    props.stagedCards.length === 0
      ? undefined
      : props.canEditStaged
        ? hintAllowed
          ? props.stagedLabel
          : undefined
        : props.stagedLabel

  return (
    <div
      ref={stageRef}
      // Container units size the table from the room it has. Kept in class
      // names (not inline styles) so every CSS parser, jsdom's included,
      // reads them.
      className={cn(
        "relative min-h-0 flex-1 [container-type:size]",
        showRecap
          ? "[--hand-h:clamp(250px,40cqh,330px)] [--hand-overlap:-16px]"
          : "[--hand-h:clamp(160px,28cqh,224px)] [--hand-overlap:58px]"
      )}
    >
      {/* The table: a wide stadium, inset so seats sit on its rim. */}
      <div
        ref={(node) => {
          boxRef.current = node
          props.tableDropRef.current = node
        }}
        data-table-surface="true"
        className="absolute top-[76px] bottom-[calc(var(--hand-h)-var(--hand-overlap))] left-1/2 w-[min(calc(100cqw-150px),calc((100cqh-76px-var(--hand-h)+var(--hand-overlap))*1.85))] -translate-x-1/2"
      >
        {/* The wood table (shared class), in a stadium so seats sit on its rim. */}
        <div
          aria-hidden
          data-drop={
            props.tableDragActive
              ? "active"
              : props.cardDragging
                ? "dragging"
                : undefined
          }
          className="uno-wood-table absolute inset-0 rounded-[999px]"
        />

        {tableOverlay}

        <TableSeats
          room={room}
          game={game}
          orderedPlayers={props.orderedPlayers}
          selfPlayerId={props.player.id}
          crownPlayerId={props.crownPlayerId}
          voiceStates={props.voice.voiceStates}
          currentColor={currentColor}
          spectatingPlayerId={props.spectatingPlayerId}
          spectatablePlayerIds={props.spectatablePlayerIds}
          onSpectatePlayer={props.onSpectatePlayer}
          avatarFor={props.avatarFor}
          selfAccessory={props.selfAccessory}
          geometry={geometry}
          seatPosition={seatPosition}
          variant="desktop"
        />

        <div
          ref={columnRef}
          className="pointer-events-none absolute inset-x-0 z-10 flex flex-col items-center"
          style={{ top: pileTop }}
        >
          <div ref={pilesRef} className="pointer-events-auto relative">
            <TablePiles
              topDiscard={game?.topDiscard ?? null}
              drawPileCount={game?.drawPileCount ?? 0}
              canDraw={props.canDrawRoulette || props.canDraw}
              roulette={props.canDrawRoulette ? props.rouletteColor : null}
              onDraw={
                props.canDrawRoulette ? props.onDrawRoulette : props.onDraw
              }
              currentColor={currentColor}
              direction={game?.direction ?? 1}
              onShowDirection={props.onShowDirection}
              scale={pileScale}
              staged={
                props.stagedCards.length > 0 ? (
                  <StagedCardsFan
                    cards={props.stagedCards}
                    canEdit={props.canEditStaged}
                    onCardClick={props.onStagedCardClick}
                    roulette={props.stagedRoulette}
                    flightSource={(id) => handRects.current.get(id)}
                    onTakeBack={(id, rect) =>
                      takeBackRects.current.set(id, rect)
                    }
                  />
                ) : undefined
              }
              stagedLabel={stagedLabel}
              orderShowing={pulseOn}
            />
            {/* Short-lived turn options sit beside the pile, where the
                wide table has room, so your seat keeps its space below. */}
            <div className="absolute top-0 left-[calc(100%+20px)] flex h-full items-center">
              <TurnOptions {...props} />
            </div>
          </div>
        </div>
      </div>

      {/* Your hand, over the bottom rim. */}
      <section
        data-self-hand="true"
        aria-label={showRecap ? "Match recap" : "Your hand"}
        onPointerDownCapture={(event) => {
          // Remember where a clicked card sits, to fly it to the fan.
          const card = (event.target as Element).closest<HTMLElement>(
            "[data-hand-card]"
          )
          const id = card?.dataset.handCard
          if (!card || !id) return
          const rect = card.getBoundingClientRect()
          handRects.current.set(id, {
            left: rect.left,
            top: rect.top,
            width: rect.width,
            height: rect.height,
          })
        }}
        className="absolute inset-x-0 bottom-0 z-30 mx-auto flex h-(--hand-h) w-full max-w-[760px] flex-col"
      >
        {showRecap ? (
          <div className="flex min-h-0 flex-1 flex-col">{props.recap}</div>
        ) : (
          <>
            {props.supportDecision}
            {/* While your cards are put up, the rest of the hand steps back
                (still clickable to add another). */}
            <div
              className={cn(
                "flex min-h-0 flex-1 flex-col transition-[filter,opacity] duration-[180ms] ease-(--mw-ease-out) motion-reduce:duration-0",
                ownStaged && "opacity-45 grayscale"
              )}
            >
              {props.hand}
            </div>
          </>
        )}
        <div className="pointer-events-none absolute inset-x-4 bottom-8 z-50 flex flex-col gap-2">
          {props.pickers}
        </div>
      </section>
    </div>
  )
}

/**
 * Choices that exist only for a moment (trade, cycle, swap, catch, the
 * colour you picked) sit under the pile. PartyExperience is always mounted
 * here because it also owns the incoming-trade and last-gift dialogs.
 */
function TurnOptions(
  props: DesktopGameTableProps & { onReopenColour: () => void }
) {
  const { room, player, playerGame, isSelfEliminated, gameFinished } = props
  const chips: Array<ReactNode> = []

  if (!isSelfEliminated && !gameFinished) {
    if (props.needsColor && props.chosenColor) {
      const chosen = props.chosenColor
      chips.push(
        <ActionChip
          key="colour"
          leading={
            <span
              aria-hidden
              className="size-4 rounded-full"
              style={{ background: `var(--mw-${chosen})` }}
            />
          }
          ariaLabel={`Colour: ${colourLabel(chosen)}. Change`}
          onClick={props.onReopenColour}
        >
          {colourLabel(chosen)}
        </ActionChip>
      )
    }
    if (props.canChooseRotate) {
      chips.push(
        <ActionChip
          key="rotate"
          pressed={props.wantsRotate}
          leading={<Repeat2 />}
          onClick={() => props.onWantsRotate(!props.wantsRotate)}
        >
          Cycle hands
        </ActionChip>
      )
    }
    if (props.canChooseSwap) {
      const target = room.players.find(
        (entry) => entry.id === props.swapWithPlayerId
      )
      chips.push(
        <ActionChip
          key="swap"
          pressed={props.wantsSwap}
          leading={<Shuffle />}
          onClick={() =>
            props.wantsSwap && target
              ? props.onSwapWith("")
              : props.onWantsSwap(!props.wantsSwap)
          }
        >
          {props.wantsSwap && target ? `Swap: ${target.name}` : "Swap hands"}
        </ActionChip>
      )
    }
    for (const target of props.catchablePlayers) {
      chips.push(
        <ActionChip
          key={`catch-${target.id}`}
          tone="alert"
          leading={<Hand />}
          onClick={() => props.onCatchUno(target.id)}
        >
          Catch {target.name}
        </ActionChip>
      )
    }
  }

  if (
    props.rouletteOtherName &&
    props.rouletteColor &&
    !props.canDrawRoulette
  ) {
    chips.push(
      <span
        key="roulette"
        className="inline-flex h-9 shrink-0 items-center gap-2 rounded-full bg-black/40 px-3.5 text-[13px] font-bold text-mw-text-1 backdrop-blur-md"
      >
        <span
          aria-hidden
          className="size-3 rounded-full"
          style={{ background: `var(--mw-${props.rouletteColor})` }}
        />
        {props.rouletteOtherName} draws to {props.rouletteColor}
      </span>
    )
  }

  return (
    <div
      role="group"
      aria-label="Turn options"
      className="pointer-events-auto flex w-max max-w-[220px] flex-col items-start gap-2 empty:hidden [&_[data-chip]]:hover:brightness-110"
    >
      <PartyExperience
        room={room}
        playerId={player.id}
        playerGame={playerGame}
        socket={props.socket}
        onOpen={props.onTradeOpen}
        renderTrigger={({ disabled, onClick }) =>
          props.stagedCards.length > 0 ? null : (
            <ActionChip
              leading={<ArrowLeftRight />}
              disabled={disabled}
              onClick={onClick}
            >
              Trade
            </ActionChip>
          )
        }
      />
      {chips}
    </div>
  )
}

/** Draw · UNO · Play, centred under the hand (or the one end-state action). */
function ActionBar(props: DesktopGameTableProps) {
  const { room, isMyTurn, actionPending, gameFinished, isSelfEliminated } =
    props
  const shell =
    "relative z-40 -mt-5 flex shrink-0 items-center justify-center gap-3"
  const pill = "h-12 w-[164px] px-5 text-[16px] font-extrabold"
  const hints = (
    <div className="pointer-events-none absolute top-1/2 right-0 mt-1.5 hidden -translate-y-1/2 xl:block">
      {props.shortcutHints}
    </div>
  )

  if (gameFinished) {
    return (
      <div className={shell}>
        {props.canRestartGame ? (
          <PillButton
            leading={<Crown />}
            onClick={props.onOpenNextMatch}
            className={cn(pill, "w-auto px-7 hover:bg-mw-primary-hover")}
          >
            Set up next match
          </PillButton>
        ) : (
          <p className="flex h-12 items-center justify-center gap-2 rounded-full bg-mw-surface-2 px-6 text-[15px] font-bold text-mw-text-2">
            <Crown className="size-4 text-mw-yellow" strokeWidth={2.4} />
            <span className="truncate">
              {props.nextMatchOrganiserName} starts the next match
            </span>
          </p>
        )}
      </div>
    )
  }

  if (isSelfEliminated) {
    const backing = props.spectatingPlayerId
      ? room.players.find((entry) => entry.id === props.spectatingPlayerId)
      : null
    return (
      <div className={shell}>
        <p className="flex h-12 items-center justify-center rounded-full bg-mw-surface-2 px-6 text-[15px] font-bold text-mw-text-2">
          <span className="truncate">
            {backing
              ? `Backing ${backing.name}`
              : "You're out. Pick a player on the table to back them."}
          </span>
        </p>
      </div>
    )
  }

  const takePenalty = props.drawStackAmount !== null && props.canTakeDrawPenalty
  const primaryLabel = actionPending
    ? "Sending…"
    : props.selectedCount > 0
      ? props.selectedCount > 1
        ? `Play ${props.selectedCount}`
        : "Play"
      : props.canPassTurn
        ? "Pass"
        : "Play"
  const primaryEnabled =
    isMyTurn && (props.selectedCount > 0 ? props.canSubmit : props.canPassTurn)
  const secondary = "border-transparent hover:bg-mw-surface-3"

  return (
    <div className={shell}>
      {takePenalty ? (
        <PillButton
          variant="secondary"
          onClick={props.onTakePenalty}
          aria-keyshortcuts="D"
          className={cn(pill, secondary, "text-mw-danger")}
        >
          Take +{props.drawStackAmount}
        </PillButton>
      ) : props.canDrawRoulette && props.rouletteColor ? (
        <PillButton
          variant="secondary"
          onClick={props.onDrawRoulette}
          className={cn(pill, secondary)}
          leading={
            <span
              aria-hidden
              className="size-3 rounded-full"
              style={{ background: `var(--mw-${props.rouletteColor})` }}
            />
          }
        >
          Draw
        </PillButton>
      ) : (
        <PillButton
          variant="secondary"
          disabled={!props.canDraw}
          onClick={props.onDraw}
          aria-keyshortcuts="D"
          className={cn(pill, secondary)}
        >
          Draw
        </PillButton>
      )}

      <PillButton
        variant="secondary"
        aria-pressed={props.declaredUno && props.canDeclareUno}
        disabled={!props.canDeclareUno}
        onClick={() => props.onDeclareUno(!props.declaredUno)}
        className={cn(
          pill,
          secondary,
          props.canDeclareUno &&
            (props.declaredUno
              ? "bg-mw-yellow text-black hover:bg-mw-yellow active:bg-mw-yellow"
              : "text-mw-yellow shadow-[inset_0_0_0_2px_var(--mw-yellow)]")
        )}
      >
        UNO{props.declaredUno && props.canDeclareUno ? "!" : ""}
      </PillButton>

      <PillButton
        disabled={!primaryEnabled}
        aria-busy={actionPending || undefined}
        aria-keyshortcuts="Enter"
        onClick={props.onEndTurnButton}
        className={cn(pill, "hover:bg-mw-primary-hover")}
      >
        {primaryLabel}
      </PillButton>
      {hints}
    </div>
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
