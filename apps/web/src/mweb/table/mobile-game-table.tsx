import { useEffect, useLayoutEffect, useRef, useState } from "react"
import {
  ArrowLeftRight,
  Crown,
  Ellipsis,
  Hand,
  MessageCircle,
  Mic,
  MicOff,
  Music2,
  Repeat2,
  Shuffle,
  Smile,
  Volume2,
  VolumeX,
} from "lucide-react"
import { useWebHaptics } from "web-haptics/react"

import { AVATAR_REACTION_EMOJIS } from "@workspace/game"
import { cn } from "@workspace/ui/lib/utils"
import { IconButton, PillButton } from "../ui"
import { TableSeats } from "./table-seats"
import { StagedCardsFan, TablePiles, colourLabel, flyFrom } from "./table-piles"
import { TableMenu } from "./table-menu"
import {
  ActionChip,
  ColourPicker,
  ReactionPicker,
  SwapTargetPicker,
} from "./table-actions"
import type { TableGeometry } from "./table-seats"
import type { ReactNode, RefObject } from "react"
import type {
  Card,
  PlayColor,
  Player,
  PlayerGameSnapshot,
  RoomSnapshot,
} from "@workspace/game"
import type { TableSheetTab } from "../sheet/table-sheet"
import type { GameSocket } from "@/lib/realtime"
import type { RoomVoiceController } from "@/lib/use-room-voice"
import { PartyExperience } from "@/components/party-experience"
import { HowToPlayGuide } from "@/components/how-to-play-dialog"
import { unlockRoomMusic, useMusicNeedsTap } from "@/components/music-player"
import { useMusicController, useMusicPanel } from "@/lib/room-music"
import { playFx } from "@/lib/sound"
import { useSoundSystem } from "@/lib/use-sound-system"

type FlightRect = { left: number; top: number; width: number; height: number }

export type ChatSheetControl = {
  open: boolean
  onOpenChange: (open: boolean) => void
  tab: TableSheetTab
  onTabChange: (tab: TableSheetTab) => void
  /** Rows for a More tab; the table leaves it out (its menu has them). */
  more: ReactNode
  /** The sheet reports unread chat so the top bar can badge it. */
  onUnreadChange: (count: number) => void
}

export type MobileGameTableProps = {
  room: RoomSnapshot
  player: Player
  playerGame: PlayerGameSnapshot | null
  socket: GameSocket | null
  voice: RoomVoiceController
  /** The room's per-player fallback image for faces without an avatar. */
  avatarFor: (playerId: string) => string | undefined
  /** Seating order starting with you. */
  orderedPlayers: Array<Player>

  /** Drop target for dragged hand cards. */
  tableDropRef: RefObject<HTMLDivElement | null>
  tableDragActive: boolean
  cardDragging: boolean

  isMyTurn: boolean
  actionPending: boolean
  turnPlayerName: string | null
  isSelfEliminated: boolean
  spectatingPlayerId: string | null
  spectatablePlayerIds: Array<string>
  onSpectatePlayer: (playerId: string) => void
  crownPlayerId: string | null

  gameFinished: boolean
  winnerName: string | null
  canRestartGame: boolean
  nextMatchOrganiserName: string
  onOpenNextMatch: () => void

  canDraw: boolean
  onDraw: () => void
  canDrawRoulette: boolean
  rouletteColor: PlayColor | null
  /** Someone else is drawing until a colour: their name. */
  rouletteOtherName: string | null
  onDrawRoulette: () => void
  canTakeDrawPenalty: boolean
  drawStackAmount: number | null
  onTakePenalty: () => void

  stagedCards: Array<Card>
  stagedLabel: string
  stagedRoulette: boolean
  canEditStaged: boolean
  onStagedCardClick: (card: Card) => void

  selectedCount: number
  canSubmit: boolean
  canPassTurn: boolean
  onEndTurnButton: () => void

  needsColor: boolean
  chosenColor: PlayColor | null
  onChooseColor: (color: PlayColor) => void
  canChooseRotate: boolean
  wantsRotate: boolean
  onWantsRotate: (value: boolean) => void
  canChooseSwap: boolean
  wantsSwap: boolean
  onWantsSwap: (value: boolean) => void
  needsSwap: boolean
  swapWithPlayerId: string
  onSwapWith: (playerId: string) => void
  swapTargets: Array<Player>
  canDeclareUno: boolean
  declaredUno: boolean
  onDeclareUno: (value: boolean) => void
  catchablePlayers: Array<Player>
  onCatchUno: (playerId: string) => void

  onReact: (emoji: string) => void
  onShowDirection: () => void
  onTradeOpen: () => void

  /** The fanned hand (pinch to spread, paging). */
  hand: ReactNode
  /** The end-of-match recap; replaces the hand once a match ends. */
  recap: ReactNode
  /** Spectator view of the staged choices. */
  supportDecision: ReactNode
  /** Support requests in and out. */
  supportInbox: ReactNode
  errorBanner: ReactNode
  /** Celebration, card flights: full-screen, above everything. */
  overlays: ReactNode
  /** Drawn inside the seat box (the direction pulse). */
  tableOverlay: ReactNode
  /** Confirm dialogs and setup sheets. */
  dialogs: ReactNode
  renderChatSheet: (control: ChatSheetControl) => ReactNode
}

/**
 * The game on a phone: round icon buttons on top, a calm oval table with
 * everyone round it, your hand at the bottom and the actions under your
 * thumb. Logic and sockets stay in the room route; this only lays it out.
 */

/**
 * The game on a phone: a row of round controls on top, a tall stadium table
 * with everyone round the rim and you at the bottom, your hand over the
 * bottom rim and three action pills under your thumb. Logic and sockets stay
 * in the room route; this only lays it out.
 */
export function MobileGameTable(props: MobileGameTableProps) {
  const { room, gameFinished, isSelfEliminated, avatarFor } = props
  const game = room.game
  const currentColor: PlayColor = game?.currentColor ?? "red"

  const [sheetOpen, setSheetOpen] = useState(false)
  const [sheetTab, setSheetTab] = useState<TableSheetTab>("chat")
  const [unread, setUnread] = useState(0)
  const [menuOpen, setMenuOpen] = useState(false)
  const [howToOpen, setHowToOpen] = useState(false)
  const [reactionsOpen, setReactionsOpen] = useState(false)
  const [colourOpen, setColourOpen] = useState(true)

  // Anything else that opens the shared music panel (the lounge HUD, a DJ
  // shortcut) lands in the sheet's Music tab instead of a second sheet.
  const musicPanel = useMusicPanel()
  useEffect(() => {
    if (!musicPanel.open) return
    musicPanel.setOpen(false)
    setSheetTab("music")
    setSheetOpen(true)
  }, [musicPanel.open])

  // A new wild always asks for its colour again.
  useEffect(() => {
    if (props.needsColor && !props.chosenColor) setColourOpen(true)
  }, [props.needsColor, props.chosenColor])

  useEffect(() => {
    if (game?.turnPlayerId === null) setReactionsOpen(false)
  }, [game?.turnPlayerId])

  function openSheet(tab: TableSheetTab) {
    setMenuOpen(false)
    setSheetTab(tab)
    setSheetOpen(true)
  }

  const reactionsAvailable = Boolean(game) && game?.turnPlayerId !== null

  return (
    <>
      <main
        className="relative flex h-dvh flex-col overflow-hidden bg-mw-bg text-mw-text-1 antialiased select-none"
        style={{ WebkitTapHighlightColor: "transparent" }}
      >
        {props.overlays}

        <TableTopBar
          {...props}
          unread={unread}
          menuOpen={menuOpen}
          onOpenSheet={openSheet}
          onToggleMenu={() => setMenuOpen((open) => !open)}
        />
        <TableMenu
          open={menuOpen}
          onClose={() => setMenuOpen(false)}
          onHowToPlay={() => setHowToOpen(true)}
          onVoiceSettings={() => openSheet("voice")}
        />

        {/* Errors and support requests float under the bar. */}
        <div className="pointer-events-none absolute inset-x-4 top-[calc(var(--mw-safe-top)+64px)] z-40 flex flex-col items-center gap-2">
          {props.errorBanner}
          {props.supportInbox && (
            <div className="pointer-events-auto flex w-full max-w-[400px] flex-col gap-2">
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
                aria-pressed={reactionsOpen}
                onClick={() => setReactionsOpen((open) => !open)}
                className={cn(
                  "relative grid size-9 touch-manipulation place-items-center rounded-full transition-[background-color,color,transform] duration-(--mw-dur-fast) before:absolute before:-inset-1 before:content-[''] active:scale-[0.94] [&_svg]:size-[18px]",
                  reactionsOpen
                    ? "bg-mw-selected text-mw-on-selected"
                    : "bg-black/35 text-mw-text-1 ring-1 ring-white/15 backdrop-blur-md"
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
                    props.chosenColor ? () => setColourOpen(false) : undefined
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
      </main>

      {props.renderChatSheet({
        open: sheetOpen,
        onOpenChange: setSheetOpen,
        tab: sheetTab,
        onTabChange: setSheetTab,
        onUnreadChange: setUnread,
        more: null,
      })}

      <HowToPlayGuide open={howToOpen} onOpenChange={setHowToOpen} />

      {props.dialogs}
      <span className="sr-only">{gameFinished ? "Match over" : ""}</span>
    </>
  )
}

/**
 * Chat and mic on the left, the turn in a status pill, then music and sound
 * grouped in one pill and the menu. 44px controls, 10px from the top.
 */
function TableTopBar(
  props: MobileGameTableProps & {
    unread: number
    menuOpen: boolean
    onOpenSheet: (tab: TableSheetTab) => void
    onToggleMenu: () => void
  }
) {
  const { voice, unread } = props
  const micOn = Boolean(voice.enabled && !voice.muted)
  const sound = useSoundSystem()
  const haptic = useWebHaptics()

  return (
    <header className="relative z-[62] flex shrink-0 items-center gap-1.5 pt-[calc(var(--mw-safe-top)+10px)] pr-[calc(var(--mw-safe-right)+16px)] pb-2 pl-[calc(var(--mw-safe-left)+16px)]">
      <span className="relative shrink-0">
        <IconButton
          aria-label={
            unread > 0
              ? `Open chat, ${unread} unread message${unread === 1 ? "" : "s"}`
              : "Open chat"
          }
          onClick={() => props.onOpenSheet("chat")}
        >
          <MessageCircle strokeWidth={2.2} />
        </IconButton>
        {unread > 0 && (
          <span
            aria-hidden
            className="pointer-events-none absolute -top-0.5 -right-0.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-mw-red px-1 text-[11px] leading-none font-bold text-white tabular-nums shadow-[0_0_0_2px_var(--mw-bg)]"
          >
            {Math.min(unread, 99)}
          </span>
        )}
      </span>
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
        active={micOn}
        disabled={voice.connecting}
        onClick={voice.toggle}
        className={cn(voice.error && !micOn && "text-mw-danger")}
      >
        {micOn ? <Mic strokeWidth={2.2} /> : <MicOff strokeWidth={2.2} />}
      </IconButton>

      <StatusPill {...props} />

      <div
        role="group"
        aria-label="Music and sound"
        className="flex h-11 shrink-0 items-center rounded-full bg-mw-surface-2"
      >
        <MusicButton onOpen={() => props.onOpenSheet("music")} />
        <button
          type="button"
          role="switch"
          aria-checked={sound.enabled}
          aria-label="Sound effects"
          onClick={() => {
            const next = !sound.enabled
            sound.setEnabled(next)
            haptic.trigger("light")
            if (next) playFx("buttonSoft", { volume: 0.5 })
          }}
          className={cn(
            "grid size-11 touch-manipulation place-items-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-white/30 active:bg-mw-surface-3 [&_svg]:size-5",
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
        variant="ghost"
        size="sm"
        aria-label="Menu"
        aria-expanded={props.menuOpen}
        onClick={props.onToggleMenu}
        className={cn("text-mw-text-1", props.menuOpen && "bg-mw-surface-2")}
      >
        <Ellipsis strokeWidth={2.4} />
      </IconButton>
    </header>
  )
}

function StatusPill({
  room,
  isMyTurn,
  gameFinished,
  winnerName,
  turnPlayerName,
}: MobileGameTableProps) {
  const text = gameFinished
    ? winnerName
      ? `${winnerName} won`
      : "Match over"
    : isMyTurn
      ? "Your turn"
      : room.game?.lastGift
        ? "Last gift…"
        : (turnPlayerName ?? "Someone")
  // "'s turn" drops on narrow phones; the caret on the seat says it too.
  const suffix =
    !gameFinished && !isMyTurn && !room.game?.lastGift ? "'s turn" : ""
  const mine = isMyTurn && !gameFinished
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex h-11 min-w-0 flex-1 items-center gap-2 rounded-full bg-mw-surface-2 px-3.5 text-[15px] font-extrabold tracking-[-0.01em] whitespace-nowrap text-mw-text-1 max-[379px]:px-3 max-[379px]:text-[14px]"
    >
      {gameFinished ? (
        <Crown
          aria-hidden
          className="size-4 shrink-0 text-mw-yellow"
          strokeWidth={2.4}
        />
      ) : mine ? (
        <span
          aria-hidden
          className="size-2.5 shrink-0 rounded-full motion-safe:animate-pulse max-[379px]:hidden"
          style={{
            background: `var(--mw-${room.game?.currentColor ?? "red"})`,
          }}
        />
      ) : null}
      <span className="min-w-0 truncate">
        {text}
        {suffix && <span className="max-[379px]:hidden">{suffix}</span>}
      </span>
    </div>
  )
}

function MusicButton({ onOpen }: { onOpen: () => void }) {
  const controller = useMusicController()
  const needsTap = useMusicNeedsTap()
  const playing = controller?.snapshot?.status === "playing"
  return (
    <button
      type="button"
      aria-label={
        needsTap
          ? "Music: tap to hear the room's music"
          : playing
            ? `Music: ${controller.snapshot?.nowPlaying?.title ?? "playing"}`
            : "Music"
      }
      onClick={() => {
        if (needsTap) unlockRoomMusic()
        onOpen()
      }}
      className="relative grid size-11 touch-manipulation place-items-center rounded-full text-mw-text-1 outline-none focus-visible:ring-2 focus-visible:ring-white/30 active:bg-mw-surface-3 [&_svg]:size-5"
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
 * The middle of the screen: the stadium table with seats round its rim, the
 * pile in the middle, and your hand overlapping the bottom rim.
 */
function Stage(
  props: MobileGameTableProps & {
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
  const height = geometry?.box.height ?? 520

  // Measure the board so seat bubbles can stay clear of it.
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
      setGeometry({
        box: rect(box),
        piles: rect(piles),
        column: rect(column),
        viewportWidth: window.innerWidth,
        headerBottom: stage.getBoundingClientRect().top,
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

  // The pile shrinks on short screens so the seats keep their room.
  const pileScale = Math.max(0.64, Math.min(1, (height - 80) / 440))
  const showRecap = gameFinished && Boolean(props.recap)

  // --- Staged cards: flights between hand and fan, greyed hand, hint. ---
  const ownStaged = props.canEditStaged && props.stagedCards.length > 0
  const handRects = useRef(new Map<string, FlightRect>())
  const takeBackRects = useRef(new Map<string, FlightRect>())
  const previousStaged = useRef<Array<string>>([])
  const stagedIds = props.stagedCards.map((card) => card.id).join(":")

  // A card taken back flies from the fan into its slot in the hand.
  useLayoutEffect(() => {
    const now = props.stagedCards.map((card) => card.id)
    for (const id of previousStaged.current) {
      if (now.includes(id)) continue
      const from = takeBackRects.current.get(id)
      takeBackRects.current.delete(id)
      const target = document.querySelector<HTMLElement>(
        `[data-self-hand] [data-hand-card="${CSS.escape(id)}"]`
      )
      if (from && target) flyFrom(target, from)
    }
    previousStaged.current = now
  }, [stagedIds])

  // "Tap a card to take it back" only the first two times per session;
  // after that the wobble and the flights carry it.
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
    <div ref={stageRef} className="relative min-h-0 flex-1">
      {/* The table: a tall stadium, inset so seats sit on its rim. */}
      <div
        ref={(node) => {
          boxRef.current = node
          props.tableDropRef.current = node
        }}
        data-table-surface="true"
        className={cn(
          // Short phones (SE, 360x640): start higher, overlap the hand less.
          "absolute inset-x-[15%] top-[76px] [@media(max-height:720px)]:top-[52px]",
          showRecap
            ? "bottom-[calc(clamp(232px,36dvh,300px)+12px)]"
            : "bottom-[calc(clamp(148px,21dvh,176px)-52px)] [@media(max-height:720px)]:bottom-[calc(clamp(148px,21dvh,176px)-24px)]"
        )}
      >
        {/* The original Uno wood table (shared with desktop); the colour in
            play shows on the pile and the turn. */}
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

        {props.tableOverlay}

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
        />

        <div
          ref={columnRef}
          className={cn(
            "pointer-events-none absolute inset-x-0 z-10 flex flex-col items-center gap-3 [@media(max-height:720px)]:gap-2",
            props.orderedPlayers.length >= 6
              ? "top-[29%]"
              : "top-[25%] [@media(max-height:720px)]:top-[27%]"
          )}
        >
          <div ref={pilesRef} className="pointer-events-auto">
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
              orderShowing={Boolean(props.tableOverlay)}
            />
          </div>
          <TurnOptions {...props} />
        </div>
      </div>

      {/* Your hand, over the bottom rim. */}
      <section
        data-self-hand="true"
        aria-label={showRecap ? "Match recap" : "Your hand"}
        onPointerDownCapture={(event) => {
          // Remember where a tapped card sits, to fly it to the fan.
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
        className={cn(
          "absolute inset-x-0 bottom-0 z-30 flex flex-col",
          showRecap
            ? "h-[clamp(232px,36dvh,300px)] px-4"
            : "h-[clamp(148px,21dvh,176px)] px-2"
        )}
      >
        {showRecap ? (
          <div className="flex min-h-0 flex-1 flex-col pb-2">{props.recap}</div>
        ) : (
          <>
            {props.supportDecision}
            {/* While your cards are put up, the rest of the hand steps back
                (still tappable to add another). */}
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
        <div className="pointer-events-none absolute inset-x-4 bottom-2 z-50 flex flex-col gap-2">
          {props.pickers}
        </div>
      </section>
    </div>
  )
}

/**
 * Choices that exist only for a moment (trade, cycle, swap, catch, the
 * colour you picked) sit under the pile. PartyExperience is always mounted
 * here because it also owns the incoming-trade and last-gift sheets.
 */
function TurnOptions(
  props: MobileGameTableProps & { onReopenColour: () => void }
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
      className="pointer-events-auto flex max-w-full flex-wrap justify-center gap-2 px-2 empty:hidden"
    >
      <PartyExperience
        asSheet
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

/** Three equal 45px pills: Draw · UNO · Play (or the one end-state action). */
function ActionBar(props: MobileGameTableProps) {
  const { room, isMyTurn, actionPending, gameFinished, isSelfEliminated } =
    props
  const shell =
    "relative z-40 grid shrink-0 grid-cols-3 gap-2.5 pt-2.5 pr-[calc(var(--mw-safe-right)+20px)] pb-[calc(var(--mw-safe-bottom)+18px)] pl-[calc(var(--mw-safe-left)+20px)]"
  const pill = "h-[45px] min-w-0 px-3 text-[16px] font-extrabold"

  if (gameFinished) {
    return (
      <div className={shell}>
        {props.canRestartGame ? (
          <PillButton
            leading={<Crown />}
            onClick={props.onOpenNextMatch}
            className={cn(pill, "col-span-3")}
          >
            Set up next match
          </PillButton>
        ) : (
          <p className="col-span-3 flex h-[45px] items-center justify-center gap-2 rounded-full bg-mw-surface-2 px-5 text-[15px] font-bold text-mw-text-2">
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
        <p className="col-span-3 flex h-[45px] items-center justify-center rounded-full bg-mw-surface-2 px-5 text-[15px] font-bold text-mw-text-2">
          <span className="truncate">
            {backing
              ? `Backing ${backing.name}`
              : "You're out. Tap a player to back them."}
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

  return (
    <div className={shell}>
      {takePenalty ? (
        <PillButton
          variant="secondary"
          onClick={props.onTakePenalty}
          className={cn(pill, "border-transparent text-mw-danger")}
        >
          Take +{props.drawStackAmount}
        </PillButton>
      ) : props.canDrawRoulette && props.rouletteColor ? (
        <PillButton
          variant="secondary"
          onClick={props.onDrawRoulette}
          className={cn(pill, "border-transparent")}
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
          className={cn(pill, "border-transparent")}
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
          "border-transparent",
          props.canDeclareUno &&
            (props.declaredUno
              ? "bg-mw-yellow text-black active:bg-mw-yellow"
              : "text-mw-yellow shadow-[inset_0_0_0_2px_var(--mw-yellow)]")
        )}
      >
        UNO{props.declaredUno && props.canDeclareUno ? "!" : ""}
      </PillButton>

      <PillButton
        disabled={!primaryEnabled}
        aria-busy={actionPending || undefined}
        onClick={props.onEndTurnButton}
        className={pill}
      >
        {primaryLabel}
      </PillButton>
    </div>
  )
}
