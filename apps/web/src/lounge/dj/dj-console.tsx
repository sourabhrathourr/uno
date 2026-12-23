import { useEffect, useRef, useState, useSyncExternalStore } from "react"
import {
  ChevronLeft,
  ChevronRight,
  Disc3,
  FileAudio,
  Loader2,
  LogOut,
  Pause,
  Play,
  Radio,
  Search,
  Users,
  Wind,
  X,
} from "lucide-react"

import { Fader, Knob, Pad } from "./controls"
import {
  HOT_CUE_COLORS,
  JogWheel,
  OverviewWaveform,
  ZoomedWaveform,
} from "./waveform"
import type { DeckId, DeckView, DjEngine } from "./engine"
import type { DjLibrary, LibraryEntry } from "./library"
import type { DjSession } from "./session"
import type { MusicTrack } from "@workspace/game"
import { searchMusic, useMusicController } from "@/lib/room-music"

const DECK_COLORS = ["#2ee6ff", "#ff3d9a"] as const
const DECK_NAMES = ["A", "B"] as const

type Pane = "a" | "mixer" | "b" | "songs"

/**
 * The DJ console, laid over the bottom of the lounge while you're on the
 * decks: two decks with a mixer between them and your songs underneath. On a
 * phone it shows one part at a time.
 */
export function DjConsole({ session }: { session: DjSession }) {
  const { engine, library } = session
  const [pane, setPane] = useState<Pane>("songs")
  const [songsOpen, setSongsOpen] = useState(true)
  const [dragging, setDragging] = useState(false)
  if (!engine || !library) return null

  const addFiles = (files: FileList | null) => {
    for (const file of Array.from(files ?? []))
      if (
        file.type.startsWith("audio/") ||
        /\.(mp3|m4a|wav|ogg|flac|aac|opus|webm)$/i.test(file.name)
      )
        library.addFile(file)
  }

  return (
    <div
      data-dj-console
      className="pointer-events-auto absolute inset-x-0 bottom-0 z-30 flex max-h-[78dvh] flex-col border-t border-white/10 bg-[#0b0a10]/92 text-white shadow-[0_-20px_60px_rgba(0,0,0,0.55)] backdrop-blur-xl min-[681px]:rounded-t-mw-xl min-[681px]:border-mw-hairline min-[681px]:bg-mw-surface-1/94 min-[681px]:font-mw min-[681px]:text-mw-text-1 min-[681px]:shadow-mw-sheet"
      onDragOver={(event) => {
        if (!event.dataTransfer.types.includes("Files")) return
        event.preventDefault()
        setDragging(true)
      }}
      onDragLeave={(event) => {
        if (event.currentTarget.contains(event.relatedTarget as Node | null))
          return
        setDragging(false)
      }}
      onDrop={(event) => {
        event.preventDefault()
        setDragging(false)
        addFiles(event.dataTransfer.files)
      }}
    >
      <ConsoleHeader session={session} />

      {/* Phone: one part at a time. */}
      <div className="flex gap-1 px-3 pb-2 md:hidden" role="tablist">
        {(
          [
            ["songs", "Songs"],
            ["a", "Deck A"],
            ["mixer", "Mixer"],
            ["b", "Deck B"],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={pane === key}
            onClick={() => setPane(key)}
            className={
              "flex-1 rounded-full py-1.5 text-xs font-semibold transition-colors " +
              (pane === key
                ? "bg-white text-black"
                : "bg-white/[0.06] text-white/70")
            }
          >
            {label}
          </button>
        ))}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-3 md:overflow-visible">
        <div className="grid gap-3 md:grid-cols-[1fr_auto_1fr]">
          <div className={"min-w-0 " + (pane === "a" ? "" : "max-md:hidden")}>
            <DeckPanel engine={engine} id={0} />
          </div>
          <div
            className={"min-w-0 " + (pane === "mixer" ? "" : "max-md:hidden")}
          >
            <MixerPanel engine={engine} />
          </div>
          <div className={"min-w-0 " + (pane === "b" ? "" : "max-md:hidden")}>
            <DeckPanel engine={engine} id={1} />
          </div>
        </div>
        <div
          className={
            "mt-3 " +
            (pane === "songs" ? "" : "max-md:hidden ") +
            (songsOpen ? "" : "md:hidden")
          }
        >
          <SongsPanel engine={engine} library={library} onFiles={addFiles} />
        </div>
        <button
          type="button"
          onClick={() => setSongsOpen((open) => !open)}
          className="mt-2 hidden text-xs font-medium text-white/50 hover:text-white/80 md:block min-[681px]:mt-3 min-[681px]:h-9 min-[681px]:cursor-pointer min-[681px]:rounded-full min-[681px]:bg-mw-surface-2 min-[681px]:px-4 min-[681px]:text-[13px] min-[681px]:font-bold min-[681px]:text-mw-text-1 min-[681px]:hover:bg-mw-surface-3 min-[681px]:hover:text-mw-text-1"
        >
          {songsOpen ? "Hide songs" : "Show songs"}
        </button>
      </div>

      {dragging && (
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center rounded-t-xl border-2 border-dashed border-fuchsia-400/70 bg-fuchsia-500/10 text-sm font-semibold">
          Drop songs to add them
        </div>
      )}
    </div>
  )
}

function ConsoleHeader({ session }: { session: DjSession }) {
  const engine = session.engine!
  const view = useSyncExternalStore(engine.subscribe, engine.getView)
  const live = view.decks.some(
    (deck, index) =>
      deck.playing && engine.deck(index as DeckId).loudness() > 0.02
  )
  return (
    <div className="flex items-center gap-3 px-4 pt-3 pb-2 min-[681px]:px-5 min-[681px]:pt-4 min-[681px]:pb-3">
      <Disc3
        className={
          "size-5 text-fuchsia-300 min-[681px]:size-6 " +
          (live ? "animate-spin [animation-duration:2.4s]" : "")
        }
        strokeWidth={2}
      />
      <div className="min-w-0 flex-1">
        <div className="text-sm font-semibold min-[681px]:text-[17px] min-[681px]:font-[800] min-[681px]:tracking-[-0.01em]">
          You&apos;re on the decks
        </div>
        <div className="flex items-center gap-2 text-xs text-white/55 min-[681px]:mt-0.5 min-[681px]:gap-3 min-[681px]:text-[13px] min-[681px]:text-mw-text-3">
          {live ? (
            <span className="flex items-center gap-1 font-semibold text-rose-300 min-[681px]:text-mw-danger">
              <Radio className="size-3" strokeWidth={2.4} /> Live to the room
            </span>
          ) : (
            <span>Start a deck to go live</span>
          )}
          <span className="flex items-center gap-1 tabular-nums">
            <Users className="size-3" strokeWidth={2.2} />
            {session.listeners} listening
          </span>
        </div>
      </div>
      <Co2Button onBlast={session.blast} />
      <button
        type="button"
        onClick={session.leave}
        className="flex items-center gap-1.5 rounded-full bg-white/[0.08] px-3 py-1.5 text-xs font-semibold text-white/85 transition-[background-color,transform] active:scale-[0.97] [@media(hover:hover)]:hover:bg-white/[0.14] min-[681px]:h-10 min-[681px]:cursor-pointer min-[681px]:gap-2 min-[681px]:bg-mw-red/16 min-[681px]:px-4 min-[681px]:text-[14px] min-[681px]:font-[800] min-[681px]:text-mw-danger min-[681px]:[@media(hover:hover)]:hover:bg-mw-red/24 min-[681px]:[&_svg]:size-4"
      >
        <LogOut className="size-3.5" strokeWidth={2.2} />
        <span className="max-sm:hidden">Leave the decks</span>
        <span className="sm:hidden">Leave</span>
      </button>
    </div>
  )
}

/**
 * Hold to fire the stage's CO2 cannons (or hold C). Like the real thing, the
 * jets run while it's held, so you can time them to a drop.
 */
function Co2Button({ onBlast }: { onBlast: (on: boolean) => void }) {
  const [held, setHeld] = useState(false)
  const fire = (on: boolean) => {
    setHeld(on)
    onBlast(on)
  }
  const fireRef = useRef(fire)
  fireRef.current = fire

  useEffect(() => {
    const down = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== "c" || event.repeat) return
      const target = event.target as HTMLElement | null
      if (target?.closest("input, textarea, [contenteditable]")) return
      if (event.metaKey || event.ctrlKey || event.altKey) return
      fireRef.current(true)
    }
    const up = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() === "c") fireRef.current(false)
    }
    const blur = () => fireRef.current(false)
    window.addEventListener("keydown", down)
    window.addEventListener("keyup", up)
    window.addEventListener("blur", blur)
    return () => {
      window.removeEventListener("keydown", down)
      window.removeEventListener("keyup", up)
      window.removeEventListener("blur", blur)
    }
  }, [])

  // Let go when the console goes away mid-blast.
  useEffect(() => () => fireRef.current(false), [])

  return (
    <button
      type="button"
      aria-label="Fire the CO2 cannons (hold, or hold C)"
      aria-pressed={held}
      title="Hold to fire the CO₂ cannons (C)"
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId)
        fire(true)
      }}
      onPointerUp={() => fire(false)}
      onPointerCancel={() => fire(false)}
      onContextMenu={(event) => event.preventDefault()}
      className={
        "flex touch-none items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition-[background-color,box-shadow,transform] duration-100 select-none active:scale-[0.97] min-[681px]:h-10 min-[681px]:cursor-pointer min-[681px]:gap-2 min-[681px]:px-4 min-[681px]:text-[14px] min-[681px]:font-[800] min-[681px]:[&_svg]:size-4 " +
        (held
          ? "bg-white text-black shadow-[0_0_28px_rgba(255,255,255,0.7)] min-[681px]:bg-mw-primary min-[681px]:text-mw-on-primary"
          : "bg-white/[0.08] text-white/85 [@media(hover:hover)]:hover:bg-white/[0.14] min-[681px]:bg-mw-surface-2 min-[681px]:text-mw-text-1 min-[681px]:[@media(hover:hover)]:hover:bg-mw-surface-3")
      }
    >
      <Wind className="size-3.5" strokeWidth={2.2} />
      CO₂
      <kbd className="rounded bg-black/20 px-1 text-[10px] font-medium max-md:hidden">
        C
      </kbd>
    </button>
  )
}

function useEngineView(engine: DjEngine) {
  return useSyncExternalStore(engine.subscribe, engine.getView)
}

function formatTime(seconds: number) {
  const s = Math.max(0, Math.floor(seconds))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`
}

/** Elapsed and remaining time, ticking without re-rendering the deck. */
function DeckClock({
  engine,
  id,
  view,
}: {
  engine: DjEngine
  id: DeckId
  view: DeckView
}) {
  const elapsed = useRef<HTMLSpanElement>(null)
  const remaining = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    let frame = 0
    const tick = () => {
      frame = requestAnimationFrame(tick)
      const position = engine.deck(id).positionSec()
      const duration = view.analysis?.durationSec ?? 0
      if (elapsed.current) elapsed.current.textContent = formatTime(position)
      if (remaining.current)
        remaining.current.textContent = `-${formatTime(duration - position)}`
    }
    tick()
    return () => cancelAnimationFrame(frame)
  }, [engine, id, view.analysis])
  return (
    <div className="flex gap-2 text-xs text-white/60 tabular-nums">
      <span ref={elapsed}>0:00</span>
      <span ref={remaining} className="text-white/40">
        -0:00
      </span>
    </div>
  )
}

/** Phones get a smaller platter so the deck fits across. */
function useNarrow() {
  const query = "(max-width: 480px)"
  return useSyncExternalStore(
    (listener) => {
      const media = window.matchMedia(query)
      media.addEventListener("change", listener)
      return () => media.removeEventListener("change", listener)
    },
    () => window.matchMedia(query).matches,
    () => false
  )
}

function DeckPanel({ engine, id }: { engine: DjEngine; id: DeckId }) {
  const view = useEngineView(engine).decks[id]
  const narrow = useNarrow()
  const deck = engine.deck(id)
  const color = DECK_COLORS[id]
  const percent = view.tempo * view.tempoRange * 100
  return (
    <section
      aria-label={`Deck ${DECK_NAMES[id]}`}
      className="rounded-2xl border border-white/[0.07] bg-white/[0.03] p-3"
    >
      <div className="flex items-start gap-2">
        <span
          className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-md text-xs font-black text-black"
          style={{ background: color }}
        >
          {DECK_NAMES[id]}
        </span>
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold">
            {view.track?.title ?? "Empty deck"}
          </div>
          <div className="truncate text-xs text-white/50">
            {view.track?.artist || (view.track ? " " : "Pick a song below")}
          </div>
        </div>
        <div className="text-right">
          <div className="text-sm font-semibold tabular-nums">
            {view.bpm ? view.bpm.toFixed(1) : "--.-"}
            <span className="ml-1 text-[10px] font-medium text-white/45">
              BPM
            </span>
          </div>
          <DeckClock engine={engine} id={id} view={view} />
        </div>
      </div>

      <div className="mt-2 h-16 overflow-hidden rounded-lg bg-black/40">
        <ZoomedWaveform engine={engine} id={id} view={view} color={color} />
      </div>
      <div className="mt-1 h-6 overflow-hidden rounded bg-black/30">
        <OverviewWaveform engine={engine} id={id} view={view} color={color} />
      </div>

      <div className="mt-3 flex items-center gap-2 sm:gap-3">
        <div className="flex flex-col items-center gap-2">
          <JogWheel
            engine={engine}
            id={id}
            color={color}
            size={narrow ? 92 : 118}
          />
          <div className="flex gap-1">
            <Pad
              label="Slow down while held"
              onPress={() => deck.nudge(-0.04)}
              onRelease={() => deck.nudge(0)}
            >
              <ChevronLeft className="size-4" />
            </Pad>
            <Pad
              label="Speed up while held"
              onPress={() => deck.nudge(0.04)}
              onRelease={() => deck.nudge(0)}
            >
              <ChevronRight className="size-4" />
            </Pad>
          </div>
        </div>

        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <div className="flex gap-1.5">
            <Pad
              label={view.playing ? "Back to cue" : "Set cue here"}
              onPress={() => deck.cue()}
              disabled={!view.track}
              className="flex-1"
            >
              CUE
            </Pad>
            <Pad
              label={view.playing ? "Pause" : "Play"}
              active={view.playing}
              color={color}
              onPress={() => {
                void engine.resume()
                deck.togglePlay()
              }}
              disabled={!view.track}
              className="flex-1"
            >
              {view.playing ? (
                <Pause className="size-4" />
              ) : (
                <Play className="size-4" />
              )}
            </Pad>
            <Pad
              label="Match tempo and beat to the other deck"
              onPress={() => engine.sync(id)}
              disabled={
                !view.track || !engine.getView().decks[id === 0 ? 1 : 0].track
              }
              className="flex-1"
            >
              SYNC
            </Pad>
          </div>
          <div className="grid grid-cols-4 gap-1.5">
            {view.hotCues.map((cue, index) => (
              <Pad
                key={index}
                label={
                  cue === null
                    ? `Set hot cue ${index + 1}`
                    : `Jump to hot cue ${index + 1} (right-click or hold to clear)`
                }
                active={cue !== null}
                color={HOT_CUE_COLORS[index]}
                onPress={() => deck.hotCue(index)}
                onClear={() => deck.clearHotCue(index)}
                disabled={!view.track}
              >
                {index + 1}
              </Pad>
            ))}
          </div>
          <div className="grid grid-cols-4 gap-1.5">
            {[1, 2, 4, 8].map((beats) => (
              <Pad
                key={beats}
                label={`Loop ${beats} beat${beats > 1 ? "s" : ""}`}
                active={view.loopBeats === beats}
                color={color}
                onPress={() => deck.loop(beats)}
                disabled={!view.track}
              >
                {beats === 1 ? "1" : beats}
                <span className="ml-0.5 text-[9px] opacity-60">LOOP</span>
              </Pad>
            ))}
          </div>
        </div>

        <div className="flex flex-col items-center gap-1">
          <span className="text-[10px] font-medium tracking-wide text-white/50 uppercase">
            Tempo
          </span>
          <Fader
            label={`Deck ${DECK_NAMES[id]} tempo`}
            value={view.tempo}
            min={-1}
            max={1}
            defaultValue={0}
            onChange={(value) => deck.setTempo(value)}
            length={narrow ? 96 : 110}
            color={color}
            centerDetent
            invert
            format={() => `${percent >= 0 ? "+" : ""}${percent.toFixed(1)}%`}
          />
          <button
            type="button"
            onClick={() =>
              deck.setTempoRange(
                view.tempoRange === 0.08
                  ? 0.16
                  : view.tempoRange === 0.16
                    ? 0.5
                    : 0.08
              )
            }
            title="Tempo range"
            className="rounded bg-white/[0.06] px-1.5 py-0.5 text-[10px] font-semibold text-white/70 tabular-nums"
          >
            ±{Math.round(view.tempoRange * 100)}%
          </button>
          <span className="text-[10px] text-white/55 tabular-nums">
            {percent >= 0 ? "+" : ""}
            {percent.toFixed(1)}%
          </span>
        </div>
      </div>
    </section>
  )
}

const dbFormat = (value: number) =>
  value <= -0.98
    ? "Kill"
    : `${value >= 0 ? "+" : ""}${(value >= 0 ? value * 6 : value * 30).toFixed(0)} dB`

function MixerPanel({ engine }: { engine: DjEngine }) {
  const view = useEngineView(engine)
  return (
    <section
      aria-label="Mixer"
      className="flex flex-col items-center gap-3 rounded-2xl border border-white/[0.07] bg-white/[0.03] p-3"
    >
      <div className="flex gap-4">
        {([0, 1] as const).map((id) => {
          const deck = view.decks[id]
          const color = DECK_COLORS[id]
          return (
            <div key={id} className="flex flex-col items-center gap-2">
              <Knob
                label={`Deck ${DECK_NAMES[id]} Hi`}
                value={deck.eq.high}
                min={-1}
                max={1}
                defaultValue={0}
                color={color}
                format={dbFormat}
                onChange={(value) => engine.deck(id).setEq("high", value)}
              />
              <Knob
                label={`Deck ${DECK_NAMES[id]} Mid`}
                value={deck.eq.mid}
                min={-1}
                max={1}
                defaultValue={0}
                color={color}
                format={dbFormat}
                onChange={(value) => engine.deck(id).setEq("mid", value)}
              />
              <Knob
                label={`Deck ${DECK_NAMES[id]} Low`}
                value={deck.eq.low}
                min={-1}
                max={1}
                defaultValue={0}
                color={color}
                format={dbFormat}
                onChange={(value) => engine.deck(id).setEq("low", value)}
              />
              <Knob
                label={`Deck ${DECK_NAMES[id]} Filter`}
                value={deck.filter}
                min={-1}
                max={1}
                defaultValue={0}
                color="#ffb02e"
                format={(value) =>
                  Math.abs(value) < 0.03
                    ? "Off"
                    : value < 0
                      ? `Low-pass ${Math.round(-value * 100)}%`
                      : `High-pass ${Math.round(value * 100)}%`
                }
                onChange={(value) => engine.deck(id).setFilter(value)}
              />
              <Fader
                label={`Deck ${DECK_NAMES[id]} volume`}
                value={deck.fader}
                min={0}
                max={1}
                defaultValue={0.85}
                color={color}
                length={104}
                format={(value) => `${Math.round(value * 100)}%`}
                onChange={(value) => engine.deck(id).setFader(value)}
              />
            </div>
          )
        })}
        <div className="flex flex-col items-center gap-2 border-l border-white/[0.07] pl-4">
          <Knob
            label="Echo"
            value={view.echo}
            min={0}
            max={1}
            defaultValue={0}
            color="#b388ff"
            format={(value) => `${Math.round(value * 100)}%`}
            onChange={(value) => engine.setEcho(value)}
          />
          <Knob
            label="Reverb"
            value={view.reverb}
            min={0}
            max={1}
            defaultValue={0}
            color="#b388ff"
            format={(value) => `${Math.round(value * 100)}%`}
            onChange={(value) => engine.setReverb(value)}
          />
          <Knob
            label="Your speakers"
            value={view.monitor}
            min={0}
            max={1}
            defaultValue={0.8}
            format={(value) => `${Math.round(value * 100)}%`}
            onChange={(value) => engine.setMonitor(value)}
          />
          <LevelMeter engine={engine} />
        </div>
      </div>
      <div className="flex items-center gap-2">
        <span className="text-xs font-black" style={{ color: DECK_COLORS[0] }}>
          A
        </span>
        <Fader
          orientation="horizontal"
          label="Crossfader"
          value={view.crossfader}
          min={-1}
          max={1}
          defaultValue={0}
          length={170}
          centerDetent
          format={(value) =>
            Math.abs(value) < 0.03
              ? "Centre"
              : value < 0
                ? `Toward A ${Math.round(-value * 100)}%`
                : `Toward B ${Math.round(value * 100)}%`
          }
          onChange={(value) => engine.setCrossfader(value)}
        />
        <span className="text-xs font-black" style={{ color: DECK_COLORS[1] }}>
          B
        </span>
      </div>
    </section>
  )
}

/** Master output level, straight from the mix. */
function LevelMeter({ engine }: { engine: DjEngine }) {
  const bar = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const data = new Float32Array(engine.analyser.fftSize)
    let frame = 0
    let level = 0
    const tick = () => {
      frame = requestAnimationFrame(tick)
      engine.analyser.getFloatTimeDomainData(data)
      let peak = 0
      for (const value of data) peak = Math.max(peak, Math.abs(value))
      level = Math.max(peak, level * 0.92)
      if (bar.current)
        bar.current.style.transform = `scaleY(${Math.min(1, level)})`
    }
    tick()
    return () => cancelAnimationFrame(frame)
  }, [engine])
  return (
    <div
      className="relative mt-1 h-14 w-2 overflow-hidden rounded-full bg-black/50"
      aria-hidden
    >
      <div
        ref={bar}
        className="absolute inset-0 origin-bottom bg-gradient-to-t from-emerald-400 via-yellow-300 to-rose-500"
        style={{ transform: "scaleY(0)" }}
      />
    </div>
  )
}

function SongsPanel({
  engine,
  library,
  onFiles,
}: {
  engine: DjEngine
  library: DjLibrary
  onFiles: (files: FileList | null) => void
}) {
  const entries = useSyncExternalStore(library.subscribe, library.getEntries)
  const view = useEngineView(engine)
  const music = useMusicController()
  const [query, setQuery] = useState("")
  const [results, setResults] = useState<Array<MusicTrack>>([])
  const [searching, setSearching] = useState(false)
  const [searchError, setSearchError] = useState<string | null>(null)
  const [pendingDeck, setPendingDeck] = useState<Record<string, DeckId>>({})
  const fileInput = useRef<HTMLInputElement>(null)

  // Search as you type (links work too).
  useEffect(() => {
    const value = query.trim()
    if (!value) {
      setResults([])
      setSearchError(null)
      return
    }
    const abort = new AbortController()
    const timer = window.setTimeout(() => {
      setSearching(true)
      searchMusic(value, abort.signal)
        .then((found) => {
          setResults(found)
          setSearchError(null)
        })
        .catch((cause: unknown) => {
          if (abort.signal.aborted) return
          setSearchError(
            cause instanceof Error ? cause.message : "Search failed."
          )
        })
        .finally(() => {
          if (!abort.signal.aborted) setSearching(false)
        })
    }, 350)
    return () => {
      abort.abort()
      window.clearTimeout(timer)
    }
  }, [query])

  // Songs asked for a deck go onto it as soon as they're ready.
  useEffect(() => {
    for (const [key, deckId] of Object.entries(pendingDeck)) {
      const entry = entries.find((e) => e.key === key)
      if (!entry || entry.status === "error") {
        setPendingDeck(({ [key]: _, ...rest }) => rest)
        continue
      }
      if (entry.status !== "ready") continue
      setPendingDeck(({ [key]: _, ...rest }) => rest)
      void library.loadForDeck(key).then((track) => {
        if (track && !engine.getView().decks[deckId].playing)
          engine.deck(deckId).load(track)
      })
    }
  }, [entries, pendingDeck, library, engine])

  const loadTo = (key: string, deckId: DeckId) =>
    setPendingDeck((current) => ({ ...current, [key]: deckId }))

  const suggestions: Array<MusicTrack> = query.trim()
    ? results
    : [
        ...(music?.snapshot?.nowPlaying ? [music.snapshot.nowPlaying] : []),
        ...(music?.snapshot?.queue ?? []),
      ].filter(
        (track, index, all) => all.findIndex((t) => t.id === track.id) === index
      )

  const deckButtons = (key: string, onPick: (deckId: DeckId) => void) =>
    ([0, 1] as const).map((deckId) => {
      const busy = view.decks[deckId].playing
      return (
        <button
          key={deckId}
          type="button"
          disabled={busy}
          onClick={() => onPick(deckId)}
          title={
            busy
              ? `Deck ${DECK_NAMES[deckId]} is playing`
              : `Load onto deck ${DECK_NAMES[deckId]}`
          }
          aria-label={`Load onto deck ${DECK_NAMES[deckId]}`}
          className="flex size-7 shrink-0 items-center justify-center rounded-md text-xs font-black text-black transition-[transform,opacity] active:scale-[0.94] disabled:opacity-25"
          style={{ background: DECK_COLORS[deckId] }}
          data-key={key}
        >
          {DECK_NAMES[deckId]}
        </button>
      )
    })

  return (
    <section aria-label="Songs" className="grid gap-3 md:grid-cols-2">
      <div className="min-w-0 rounded-2xl border border-white/[0.07] bg-white/[0.03] p-3">
        <div className="flex items-center gap-2">
          <label className="flex min-w-0 flex-1 items-center gap-2 rounded-full bg-black/40 px-3 py-2">
            {searching ? (
              <Loader2 className="size-4 shrink-0 animate-spin text-white/50" />
            ) : (
              <Search className="size-4 shrink-0 text-white/50" />
            )}
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search YouTube or paste a link"
              className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-white/35"
            />
            {query && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setQuery("")}
              >
                <X className="size-4 text-white/50" />
              </button>
            )}
          </label>
          <button
            type="button"
            onClick={() => fileInput.current?.click()}
            className="flex shrink-0 items-center gap-1.5 rounded-full bg-white/[0.08] px-3 py-2 text-xs font-semibold text-white/80 [@media(hover:hover)]:hover:bg-white/[0.14]"
          >
            <FileAudio className="size-4" strokeWidth={2} />
            Files
          </button>
          <input
            ref={fileInput}
            type="file"
            accept="audio/*"
            multiple
            hidden
            onChange={(event) => {
              onFiles(event.target.files)
              event.target.value = ""
            }}
          />
        </div>
        <div className="mt-2 text-[11px] font-medium tracking-wide text-white/40 uppercase">
          {query.trim() ? "Results" : "From the room's music"}
        </div>
        {searchError && (
          <p className="mt-1 text-xs text-rose-300">{searchError}</p>
        )}
        <ul className="mt-1 max-h-44 space-y-1 overflow-y-auto">
          {suggestions.map((track) => (
            <li
              key={track.id}
              className="flex items-center gap-2 rounded-lg p-1 hover:bg-white/[0.04]"
            >
              <img
                src={track.thumbnailUrl}
                alt=""
                className="size-9 shrink-0 rounded object-cover"
                loading="lazy"
              />
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm">{track.title}</div>
                <div className="truncate text-xs text-white/45">
                  {track.artist}
                  {track.durationSec
                    ? ` · ${formatTime(track.durationSec)}`
                    : ""}
                </div>
              </div>
              {deckButtons(`yt:${track.id}`, (deckId) =>
                loadTo(library.addYouTube(track), deckId)
              )}
            </li>
          ))}
          {suggestions.length === 0 && !searching && (
            <li className="py-3 text-center text-xs text-white/40">
              {query.trim()
                ? "Nothing found."
                : "Search for a song, paste a YouTube link, or drop in files."}
            </li>
          )}
        </ul>
      </div>

      <div className="min-w-0 rounded-2xl border border-white/[0.07] bg-white/[0.03] p-3">
        <div className="text-[11px] font-medium tracking-wide text-white/40 uppercase">
          Your crate
        </div>
        <ul className="mt-1 max-h-52 space-y-1 overflow-y-auto">
          {entries.map((entry) => (
            <CrateRow
              key={entry.key}
              entry={entry}
              waiting={entry.key in pendingDeck}
              buttons={
                entry.status === "ready"
                  ? deckButtons(entry.key, (deckId) =>
                      loadTo(entry.key, deckId)
                    )
                  : null
              }
              onRemove={() => library.remove(entry.key)}
            />
          ))}
          {entries.length === 0 && (
            <li className="py-3 text-center text-xs text-white/40">
              Songs you load show up here, with their tempo.
            </li>
          )}
        </ul>
      </div>
    </section>
  )
}

function CrateRow({
  entry,
  waiting,
  buttons,
  onRemove,
}: {
  entry: LibraryEntry
  waiting: boolean
  buttons: React.ReactNode
  onRemove: () => void
}) {
  const status =
    entry.status === "loading"
      ? entry.source === "youtube"
        ? "Downloading…"
        : "Reading…"
      : entry.status === "analyzing"
        ? "Finding the beat…"
        : entry.status === "error"
          ? (entry.error ?? "Couldn't load it")
          : `${entry.analysis?.bpm.toFixed(1)} BPM · ${formatTime(entry.analysis?.durationSec ?? 0)}`
  return (
    <li className="group flex items-center gap-2 rounded-lg p-1 hover:bg-white/[0.04]">
      {entry.thumbnailUrl ? (
        <img
          src={entry.thumbnailUrl}
          alt=""
          className="size-9 shrink-0 rounded object-cover"
        />
      ) : (
        <div className="flex size-9 shrink-0 items-center justify-center rounded bg-white/[0.06]">
          <FileAudio className="size-4 text-white/50" />
        </div>
      )}
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm">{entry.title}</div>
        <div
          className={
            "flex items-center gap-1 truncate text-xs " +
            (entry.status === "error" ? "text-rose-300" : "text-white/45")
          }
        >
          {(entry.status === "loading" ||
            entry.status === "analyzing" ||
            waiting) &&
            entry.status !== "error" && (
              <Loader2 className="size-3 shrink-0 animate-spin" />
            )}
          <span className="truncate">
            {waiting && entry.status === "ready"
              ? "Loading onto the deck…"
              : status}
          </span>
        </div>
      </div>
      {buttons}
      <button
        type="button"
        aria-label={`Remove ${entry.title}`}
        onClick={onRemove}
        className="flex size-7 shrink-0 items-center justify-center rounded-md text-white/40 opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100 max-md:opacity-100"
      >
        <X className="size-4" />
      </button>
    </li>
  )
}
