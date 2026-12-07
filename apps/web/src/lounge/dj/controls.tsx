import { useRef } from "react"
import type { CSSProperties, KeyboardEvent, ReactNode } from "react"

/**
 * Mixer hardware for the DJ console: knobs, faders and pads that work with a
 * mouse, a finger or the keyboard. Values are plain numbers; double-click (or
 * double-tap) puts a control back to its default.
 */

type RangeProps = {
  value: number
  min: number
  max: number
  defaultValue: number
  onChange: (value: number) => void
  label: string
  /** Shown to screen readers and on hover, e.g. "-12 dB". */
  format?: (value: number) => string
}

function useDrag(
  props: RangeProps,
  pixelsForFullRange: number,
  axis: "x" | "y"
) {
  const start = useRef<{ at: number; value: number } | null>(null)
  const lastTap = useRef(0)
  const { value, min, max, defaultValue, onChange } = props
  const clamp = (next: number) => Math.min(max, Math.max(min, next))
  return {
    onPointerDown: (
      event: React.PointerEvent<HTMLElement>,
      startValue = value
    ) => {
      event.currentTarget.setPointerCapture(event.pointerId)
      const now = performance.now()
      if (now - lastTap.current < 300) {
        onChange(defaultValue)
        lastTap.current = 0
        start.current = null
        return
      }
      lastTap.current = now
      start.current = {
        at: axis === "y" ? event.clientY : event.clientX,
        value: startValue,
      }
    },
    onPointerMove: (event: React.PointerEvent<HTMLElement>) => {
      if (!start.current) return
      const delta =
        axis === "y"
          ? start.current.at - event.clientY
          : event.clientX - start.current.at
      const fine = event.shiftKey ? 0.2 : 1
      onChange(
        clamp(
          start.current.value +
            (delta / pixelsForFullRange) * (max - min) * fine
        )
      )
    },
    onPointerUp: () => {
      start.current = null
    },
    onPointerCancel: () => {
      start.current = null
    },
    onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
      const step = (max - min) / (event.shiftKey ? 100 : 20)
      if (event.key === "ArrowUp" || event.key === "ArrowRight")
        onChange(clamp(value + step))
      else if (event.key === "ArrowDown" || event.key === "ArrowLeft")
        onChange(clamp(value - step))
      else if (event.key === "Home") onChange(min)
      else if (event.key === "End") onChange(max)
      else if (event.key === "Enter" || event.key === "0")
        onChange(defaultValue)
      else return
      event.preventDefault()
    },
  }
}

export function Knob({
  color = "#ffffff",
  size = 40,
  ...props
}: RangeProps & { color?: string; size?: number }) {
  const drag = useDrag(props, 180, "y")
  const { value, min, max, defaultValue, label, format } = props
  const t = (value - min) / (max - min)
  const zero = (defaultValue - min) / (max - min)
  const sweep = 270
  const angle = -135 + t * sweep
  const r = 15
  const arc = (from: number, to: number) => {
    const a0 = ((-225 + from * sweep) * Math.PI) / 180
    const a1 = ((-225 + to * sweep) * Math.PI) / 180
    const large = Math.abs(to - from) * sweep > 180 ? 1 : 0
    const sweepFlag = to > from ? 1 : 0
    return `M ${20 + r * Math.cos(a0)} ${20 + r * Math.sin(a0)} A ${r} ${r} 0 ${large} ${sweepFlag} ${20 + r * Math.cos(a1)} ${20 + r * Math.sin(a1)}`
  }
  const text = format ? format(value) : value.toFixed(2)
  return (
    <div className="flex flex-col items-center gap-1">
      <div
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={value}
        aria-valuetext={text}
        title={`${label}: ${text}`}
        className="cursor-ns-resize touch-none rounded-full outline-none select-none focus-visible:ring-2 focus-visible:ring-white/50"
        style={{ width: size, height: size }}
        {...drag}
      >
        <svg viewBox="0 0 40 40" width={size} height={size} aria-hidden>
          <path
            d={arc(0, 1)}
            fill="none"
            stroke="rgba(255,255,255,0.12)"
            strokeWidth={3}
            strokeLinecap="round"
          />
          {Math.abs(t - zero) > 0.005 && (
            <path
              d={arc(Math.min(t, zero), Math.max(t, zero))}
              fill="none"
              stroke={color}
              strokeWidth={3}
              strokeLinecap="round"
            />
          )}
          <circle
            cx={20}
            cy={20}
            r={10.5}
            fill="#1b1a22"
            stroke="rgba(255,255,255,0.14)"
          />
          <line
            x1={20}
            y1={20}
            x2={20}
            y2={11.5}
            stroke="white"
            strokeWidth={2}
            strokeLinecap="round"
            transform={`rotate(${angle} 20 20)`}
          />
        </svg>
      </div>
      <span className="text-[10px] font-medium tracking-wide text-white/55 uppercase">
        {label.split(" ").pop()}
      </span>
    </div>
  )
}

/** A vertical fader (channel volume, tempo) or horizontal (crossfader). */
export function Fader({
  orientation = "vertical",
  length = 120,
  color = "#ffffff",
  centerDetent = false,
  invert = false,
  ...props
}: RangeProps & {
  orientation?: "vertical" | "horizontal"
  length?: number
  color?: string
  centerDetent?: boolean
  /** Tempo faders: up is slower, like the hardware. */
  invert?: boolean
}) {
  const vertical = orientation === "vertical"
  const { value, min, max, label, format, onChange } = props
  const drag = useDrag(
    { ...props, onChange: (next) => onChange(snap(next)) },
    (length - 24) * (invert ? -1 : 1),
    vertical ? "y" : "x"
  )
  function snap(next: number) {
    const mid = (min + max) / 2
    return centerDetent && Math.abs(next - mid) < (max - min) * 0.025
      ? mid
      : next
  }
  let t = (value - min) / (max - min)
  if (invert) t = 1 - t
  const thumb = 22
  const travel = length - thumb
  const offset = vertical ? (1 - t) * travel : t * travel
  const text = format ? format(value) : value.toFixed(2)
  const style: CSSProperties = vertical
    ? { height: length, width: 34 }
    : { width: length, height: 34 }

  // Pressing the track (not the thumb) jumps the thumb there first.
  const press = (event: React.PointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect()
    const along = vertical
      ? event.clientY - rect.top
      : event.clientX - rect.left
    if (along >= offset && along <= offset + thumb) {
      drag.onPointerDown(event)
      return
    }
    let pos = vertical
      ? 1 - (event.clientY - rect.top - thumb / 2) / travel
      : (event.clientX - rect.left - thumb / 2) / travel
    pos = Math.min(1, Math.max(0, pos))
    if (invert) pos = 1 - pos
    const next = snap(min + pos * (max - min))
    onChange(next)
    drag.onPointerDown(event, next)
  }

  return (
    <div
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-orientation={orientation}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={value}
      aria-valuetext={text}
      title={`${label}: ${text}`}
      className="relative touch-none rounded-md outline-none select-none focus-visible:ring-2 focus-visible:ring-white/50"
      style={style}
      {...drag}
      onPointerDown={press}
    >
      <div
        className="pointer-events-none absolute rounded-full bg-black/60 shadow-[inset_0_1px_2px_rgba(0,0,0,0.8)]"
        style={
          vertical
            ? { left: 15, width: 4, top: thumb / 2, bottom: thumb / 2 }
            : { top: 15, height: 4, left: thumb / 2, right: thumb / 2 }
        }
      />
      {centerDetent && (
        <div
          className="pointer-events-none absolute bg-white/30"
          style={
            vertical
              ? { left: 6, right: 6, height: 1, top: length / 2 }
              : { top: 6, bottom: 6, width: 1, left: length / 2 }
          }
        />
      )}
      <div
        className="pointer-events-none absolute rounded-[5px] border border-white/25 bg-gradient-to-b from-[#3a3946] to-[#1d1c24] shadow-[0_2px_6px_rgba(0,0,0,0.6)]"
        style={
          vertical
            ? { left: 3, right: 3, height: thumb, top: offset }
            : { top: 3, bottom: 3, width: thumb, left: offset }
        }
      >
        <div
          className="absolute rounded-full"
          style={{
            background: color,
            ...(vertical
              ? { left: 4, right: 4, height: 2, top: thumb / 2 - 1 }
              : { top: 4, bottom: 4, width: 2, left: thumb / 2 - 1 }),
          }}
        />
      </div>
    </div>
  )
}

export function Pad({
  children,
  active = false,
  color = "#ffffff",
  onPress,
  onRelease,
  onClear,
  label,
  className = "",
  disabled = false,
}: {
  children: ReactNode
  active?: boolean
  color?: string
  onPress: () => void
  onRelease?: () => void
  /** Right-click or long-press. */
  onClear?: () => void
  label: string
  className?: string
  disabled?: boolean
}) {
  const hold = useRef(0)
  const cleared = useRef(false)
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={active}
      title={label}
      disabled={disabled}
      className={
        "flex h-9 min-w-0 touch-none items-center justify-center rounded-lg border px-2 text-xs font-semibold tracking-wide transition-[transform,background-color,border-color,box-shadow] duration-100 ease-out select-none active:scale-[0.95] disabled:opacity-35 " +
        (active
          ? "text-black"
          : "border-white/12 bg-white/[0.06] text-white/80 [@media(hover:hover)]:hover:bg-white/[0.11]") +
        " " +
        className
      }
      style={
        active
          ? {
              background: color,
              borderColor: color,
              boxShadow: `0 0 18px ${color}66`,
            }
          : undefined
      }
      onPointerDown={(event) => {
        if (event.button !== 0) return
        cleared.current = false
        if (onClear)
          hold.current = window.setTimeout(() => {
            cleared.current = true
            onClear()
          }, 550)
        if (!onRelease) return
        onPress()
      }}
      onPointerUp={() => {
        window.clearTimeout(hold.current)
        onRelease?.()
      }}
      onPointerLeave={() => {
        window.clearTimeout(hold.current)
        onRelease?.()
      }}
      onClick={() => {
        if (onRelease || cleared.current) return
        onPress()
      }}
      onContextMenu={(event) => {
        if (!onClear) return
        event.preventDefault()
        onClear()
      }}
    >
      {children}
    </button>
  )
}
