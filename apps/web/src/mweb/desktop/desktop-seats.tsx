import { cn } from "@workspace/ui/lib/utils"

import { PlayerFace } from "../avatars"
import type { CSSProperties, ReactNode } from "react"
import type { Player } from "@workspace/game"

/**
 * Seat position on an elliptical rim, in % of the box. Index 0 sits at the
 * bottom centre (you); the rest go clockwise.
 */
export function rimPosition(
  index: number,
  total: number,
  { rx, ry }: { rx: number; ry: number }
) {
  const count = Math.max(total, 1)
  const angle = Math.PI / 2 + (index * Math.PI * 2) / count
  return {
    left: 50 + Math.cos(angle) * rx,
    top: 50 + Math.sin(angle) * ry,
  }
}

/** Absolutely placed seat, centred on its rim point (the face's centre). */
export function RimSlot({
  left,
  top,
  face,
  children,
  above = false,
  className,
  style,
}: {
  left: number
  top: number
  /** Face size: the slot centres the face, not face + labels. */
  face: number
  /** The slot's labels sit above the face, so anchor from the face's bottom. */
  above?: boolean
  children: ReactNode
  className?: string
  style?: CSSProperties
}) {
  return (
    <div
      className={cn(
        "absolute flex w-[132px] -translate-x-1/2 flex-col items-center",
        className
      )}
      style={{
        left: `${left}%`,
        ...(above
          ? { bottom: `calc(${100 - top}% - ${face / 2}px)` }
          : { top: `calc(${top}% - ${face / 2}px)` }),
        ...style,
      }}
    >
      {children}
    </div>
  )
}

/**
 * A taken seat: the 3D face, the name in bold and one muted line under it.
 * A quiet green ring while they talk; greyscale at half opacity when away
 * or out. Nothing stacked on the face.
 */
export function FaceSeat({
  player,
  size,
  line,
  lineTone = "muted",
  speaking = false,
  dimmed = false,
  index = 0,
  labelsAbove = false,
}: {
  player: Player
  size: number
  line: string
  lineTone?: "muted" | "danger"
  speaking?: boolean
  dimmed?: boolean
  index?: number
  /** Name and line above the face (seats on the far side of a table). */
  labelsAbove?: boolean
}) {
  return (
    <div
      role="listitem"
      aria-label={[player.name, line, speaking && "speaking"]
        .filter(Boolean)
        .join(", ")}
      data-mw-motion=""
      className={cn(
        "flex w-full min-w-0 animate-[mw-pop-in_var(--mw-dur-slow)_var(--mw-ease-spring)_both] items-center",
        labelsAbove ? "flex-col-reverse" : "flex-col"
      )}
      style={{ animationDelay: `${Math.min(index, 7) * 40}ms` }}
    >
      <span
        aria-hidden="true"
        className={cn(
          "flex shrink-0 rounded-full ring-2 ring-offset-[3px] ring-offset-[color:var(--seat-offset,var(--mw-bg))] transition-[box-shadow,opacity,filter] duration-(--mw-dur-base) ease-(--mw-ease-out)",
          speaking ? "ring-mw-green" : "ring-transparent",
          dimmed && "opacity-50 grayscale"
        )}
      >
        <PlayerFace player={player} size={size} alt="" />
      </span>
      <span
        aria-hidden="true"
        className={cn(
          "flex w-full flex-col items-center",
          labelsAbove ? "mb-1.5" : "mt-1.5"
        )}
      >
        <span
          className={cn(
            "block max-w-full truncate text-[16px] leading-5 font-bold tracking-[-0.01em]",
            dimmed ? "text-mw-text-3" : "text-mw-text-1"
          )}
        >
          {player.name}
        </span>
        <span
          className={cn(
            "mt-0.5 block max-w-full truncate text-[13px] leading-[18px] font-medium",
            lineTone === "danger" ? "text-mw-danger" : "text-mw-text-3"
          )}
        >
          {line}
        </span>
      </span>
    </div>
  )
}

/** An open seat: a thin ring the size of a face. */
export function EmptySeat({
  size,
  pulse = false,
  onWood = false,
}: {
  size: number
  pulse?: boolean
  /** Sits on the wood table: a slightly stronger ring over a dark wash. */
  onWood?: boolean
}) {
  return (
    <span
      role="listitem"
      aria-label="Empty seat"
      className={cn(
        "block shrink-0 rounded-full border-[1.5px]",
        onWood
          ? "border-white/22 bg-black/30"
          : "border-mw-hairline-strong",
        pulse && "animate-pulse motion-reduce:animate-none"
      )}
      style={{ width: size, height: size }}
    />
  )
}
