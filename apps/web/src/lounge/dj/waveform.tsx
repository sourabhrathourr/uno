import { useEffect, useRef } from "react"

import type { DeckId, DeckView, DjEngine } from "./engine"

/**
 * Deck displays drawn on canvas every frame: the zoomed waveform scrolling
 * past a centre playhead with the beat grid, the whole-song overview you can
 * click to jump, and the spinning platter.
 */

/** Seconds shown either side of the playhead. */
const WINDOW_SEC = 3.2

function useCanvasLoop(
  draw: (ctx: CanvasRenderingContext2D, width: number, height: number) => void
) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const drawRef = useRef(draw)
  drawRef.current = draw
  useEffect(() => {
    const element = canvas.current
    if (!element) return
    const ctx = element.getContext("2d")
    if (!ctx) return
    let frame = 0
    const loop = () => {
      frame = requestAnimationFrame(loop)
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      const width = element.clientWidth
      const height = element.clientHeight
      if (!width || !height) return
      if (element.width !== Math.round(width * dpr)) {
        element.width = Math.round(width * dpr)
        element.height = Math.round(height * dpr)
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, width, height)
      drawRef.current(ctx, width, height)
    }
    loop()
    return () => cancelAnimationFrame(frame)
  }, [])
  return canvas
}

export function ZoomedWaveform({
  engine,
  id,
  view,
  color,
}: {
  engine: DjEngine
  id: DeckId
  view: DeckView
  color: string
}) {
  const canvas = useCanvasLoop((ctx, width, height) => {
    const analysis = view.analysis
    const mid = height / 2
    if (!analysis) {
      ctx.fillStyle = "rgba(255,255,255,0.25)"
      ctx.font = "12px ui-sans-serif, system-ui"
      ctx.textAlign = "center"
      ctx.fillText("Load a song", width / 2, mid + 4)
      return
    }
    const position = engine.deck(id).positionSec()
    const pxPerSec = width / (WINDOW_SEC * 2)
    const start = position - WINDOW_SEC

    // Loop region.
    if (view.loopBeats) {
      const period = 60 / analysis.bpm
      const loopStart =
        analysis.firstBeatSec +
        Math.floor((position - analysis.firstBeatSec) / period + 0.02) * period
      ctx.fillStyle = `${color}22`
      ctx.fillRect(
        (loopStart - start) * pxPerSec,
        0,
        view.loopBeats * period * pxPerSec,
        height
      )
    }

    // Waveform: bass in the deck colour, mids lighter, highs white on top.
    const layers: Array<[Uint8Array, string, number]> = [
      [analysis.low, color, 0.95],
      [analysis.mid, "rgba(255,255,255,0.55)", 0.6],
      [analysis.high, "rgba(255,255,255,0.9)", 0.35],
    ]
    for (const [peaks, fill, scale] of layers) {
      ctx.fillStyle = fill
      for (let x = 0; x < width; x += 2) {
        const t = start + x / pxPerSec
        if (t < 0 || t > analysis.durationSec) continue
        const value = peaks[Math.floor(t * analysis.peaksPerSec)] ?? 0
        const h = (value / 255) * mid * scale
        ctx.fillRect(x, mid - h, 1.5, h * 2)
      }
    }

    // Beat grid: every beat, brighter on the bar.
    const period = 60 / analysis.bpm
    const firstIndex = Math.ceil((start - analysis.firstBeatSec) / period)
    for (let i = firstIndex; ; i++) {
      const t = analysis.firstBeatSec + i * period
      const x = (t - start) * pxPerSec
      if (x > width) break
      const bar = ((i % 4) + 4) % 4 === 0
      ctx.fillStyle = bar ? "rgba(255,255,255,0.55)" : "rgba(255,255,255,0.18)"
      ctx.fillRect(x, 0, 1, bar ? 7 : 4)
      ctx.fillRect(x, height - (bar ? 7 : 4), 1, bar ? 7 : 4)
    }

    // Cue and hot cue markers.
    const marker = (t: number, fill: string) => {
      const x = (t - start) * pxPerSec
      if (x < -6 || x > width + 6) return
      ctx.fillStyle = fill
      ctx.beginPath()
      ctx.moveTo(x - 5, 0)
      ctx.lineTo(x + 5, 0)
      ctx.lineTo(x, 7)
      ctx.fill()
    }
    marker(view.cueSec, "#ffb02e")
    view.hotCues.forEach((cue, index) => {
      if (cue !== null) marker(cue, HOT_CUE_COLORS[index])
    })

    // Playhead.
    ctx.fillStyle = "#ffffff"
    ctx.fillRect(width / 2 - 1, 0, 2, height)
  })
  return <canvas ref={canvas} className="block h-full w-full" />
}

export const HOT_CUE_COLORS = ["#ff3d6e", "#3dd6ff", "#7dff6a", "#ffcf3d"]

export function OverviewWaveform({
  engine,
  id,
  view,
  color,
}: {
  engine: DjEngine
  id: DeckId
  view: DeckView
  color: string
}) {
  const canvas = useCanvasLoop((ctx, width, height) => {
    const analysis = view.analysis
    if (!analysis) {
      ctx.fillStyle = "rgba(255,255,255,0.08)"
      ctx.fillRect(0, height / 2, width, 1)
      return
    }
    const position = engine.deck(id).positionSec()
    const playedX = (position / analysis.durationSec) * width
    const mid = height / 2
    const slices = analysis.low.length
    for (let x = 0; x < width; x++) {
      const from = Math.floor((x / width) * slices)
      const to = Math.max(from + 1, Math.floor(((x + 1) / width) * slices))
      let peak = 0
      for (let i = from; i < to; i++)
        peak = Math.max(peak, analysis.low[i], analysis.mid[i])
      const h = (peak / 255) * mid
      ctx.fillStyle = x < playedX ? "rgba(255,255,255,0.28)" : color
      ctx.fillRect(x, mid - h, 1, h * 2)
    }
    ctx.fillStyle = "#ffffff"
    ctx.fillRect(playedX - 1, 0, 2, height)
  })
  return (
    <canvas
      ref={canvas}
      className="block h-full w-full cursor-pointer"
      onPointerDown={(event) => {
        const analysis = view.analysis
        if (!analysis) return
        const rect = event.currentTarget.getBoundingClientRect()
        const t = (event.clientX - rect.left) / rect.width
        engine.deck(id).seek(t * analysis.durationSec)
      }}
    />
  )
}

/** Seconds of song under one full turn of the platter (33⅓ rpm vinyl). */
const SECONDS_PER_TURN = 1.8

/**
 * The platter: grab it to scratch (or scrub while stopped). The speed of
 * your hand sets the playback speed, backwards included.
 */
export function JogWheel({
  engine,
  id,
  color,
  size = 132,
}: {
  engine: DjEngine
  id: DeckId
  color: string
  size?: number
}) {
  const grab = useRef<{
    angle: number
    at: number
    idle: number
  } | null>(null)
  const canvas = useCanvasLoop((ctx, width, height) => {
    const deck = engine.deck(id)
    const r = Math.min(width, height) / 2 - 2
    const cx = width / 2
    const cy = height / 2
    const turn = (deck.positionSec() / SECONDS_PER_TURN) * Math.PI * 2
    ctx.fillStyle = "#121117"
    ctx.beginPath()
    ctx.arc(cx, cy, r, 0, Math.PI * 2)
    ctx.fill()
    // Grooves.
    ctx.strokeStyle = "rgba(255,255,255,0.05)"
    for (let g = r * 0.42; g < r * 0.95; g += 4) {
      ctx.beginPath()
      ctx.arc(cx, cy, g, 0, Math.PI * 2)
      ctx.stroke()
    }
    ctx.strokeStyle = grab.current ? "#ffffff" : color
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.arc(cx, cy, r - 1.5, 0, Math.PI * 2)
    ctx.stroke()
    ctx.lineWidth = 1
    // Label and the spinning marker.
    ctx.fillStyle = `${color}44`
    ctx.beginPath()
    ctx.arc(cx, cy, r * 0.34, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = "#ffffff"
    ctx.lineWidth = 3
    ctx.lineCap = "round"
    ctx.beginPath()
    ctx.moveTo(cx + Math.sin(turn) * r * 0.45, cy - Math.cos(turn) * r * 0.45)
    ctx.lineTo(cx + Math.sin(turn) * r * 0.9, cy - Math.cos(turn) * r * 0.9)
    ctx.stroke()
    ctx.lineWidth = 1
  })

  const angleOf = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = event.currentTarget.getBoundingClientRect()
    return Math.atan2(
      event.clientY - (rect.top + rect.height / 2),
      event.clientX - (rect.left + rect.width / 2)
    )
  }

  const release = () => {
    if (!grab.current) return
    window.clearTimeout(grab.current.idle)
    grab.current = null
    engine.deck(id).scratchEnd()
  }

  return (
    <canvas
      ref={canvas}
      aria-label={`Deck ${id === 0 ? "A" : "B"} platter: drag to scratch`}
      role="img"
      className="block cursor-grab touch-none active:cursor-grabbing"
      style={{ width: size, height: size }}
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId)
        grab.current = { angle: angleOf(event), at: performance.now(), idle: 0 }
        engine.deck(id).scratchStart()
      }}
      onPointerMove={(event) => {
        const held = grab.current
        if (!held) return
        const angle = angleOf(event)
        const now = performance.now()
        let delta = angle - held.angle
        delta = Math.atan2(Math.sin(delta), Math.cos(delta))
        const dt = Math.max(0.008, (now - held.at) / 1_000)
        const speed = ((delta / (Math.PI * 2)) * SECONDS_PER_TURN) / dt
        engine.deck(id).scratchMove(speed)
        held.angle = angle
        held.at = now
        // A still hand holds the record still.
        window.clearTimeout(held.idle)
        held.idle = window.setTimeout(() => engine.deck(id).scratchMove(0), 45)
      }}
      onPointerUp={release}
      onPointerCancel={release}
    />
  )
}
