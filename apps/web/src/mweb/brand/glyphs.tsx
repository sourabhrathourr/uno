import { cn } from "@workspace/ui/lib/utils"
import type { CSSProperties, ReactNode } from "react"


/**
 * Shared drawing for the mobile-web logo. The letters are our own: a heavy,
 * round-ended monoline "u", "n" and "o" built from strokes, so the mark never
 * depends on a font file and stays crisp at 20px and at 120px.
 *
 * Units: each letter sits in a 104 x 104 box (its x-height), drawn with a
 * 34-unit stroke on a 17-unit inset centre line.
 */
export const LETTER = 104
export const STROKE = 34
const I = STROKE / 2 // centre-line inset
const R = LETTER / 2 - I // bowl radius

export type Letter = "u" | "n" | "o"
export const LETTERS: Array<Letter> = ["u", "n", "o"]
export const LETTER_GAP = 12 // between letters

/** The centre-line path for one letter whose box starts at (x, y). */
export function letterPath(letter: Letter, x: number, y: number): string {
  const left = x + I
  const right = x + LETTER - I
  const top = y + I
  const mid = y + LETTER / 2
  const bottom = y + LETTER - I
  if (letter === "u") {
    return `M${left} ${top}V${mid}A${R} ${R} 0 0 0 ${right} ${mid}V${top}M${right} ${mid}V${bottom}`
  }
  if (letter === "n") {
    return `M${left} ${bottom}V${mid}A${R} ${R} 0 0 1 ${right} ${mid}V${bottom}`
  }
  // "o": two half arcs so it shares the stroke pipeline with the others.
  return `M${left} ${mid}A${R} ${R} 0 0 1 ${right} ${mid}A${R} ${R} 0 0 1 ${left} ${mid}Z`
}

/** Stroke style for a letter. */
export function letterStyle(color: string): CSSProperties {
  return {
    fill: "none",
    stroke: color,
    strokeWidth: STROKE,
    strokeLinecap: "round",
    strokeLinejoin: "round",
  }
}

/**
 * Size the svg from the surrounding font-size, so callers keep sizing the
 * logo with a `text-[..px]` class: the logo is `height` em tall.
 */
export function svgSize(
  viewBoxWidth: number,
  viewBoxHeight: number,
  height = 1
): CSSProperties {
  return {
    display: "block",
    height: `${height}em`,
    width: `${(height * viewBoxWidth) / viewBoxHeight}em`,
    overflow: "visible",
  }
}

export type WordmarkProps = {
  className?: string
  label?: string
}

/**
 * The accessible wrapper every logo option shares: a `role="img"` span
 * sized by font-size (default 72px), holding one svg.
 */
export function LogoFrame({
  className,
  label = "uno",
  viewBox,
  height,
  children,
}: WordmarkProps & {
  viewBox: [number, number, number, number]
  height?: number
  children: ReactNode
}) {
  return (
    <span
      role="img"
      aria-label={label}
      className={cn(
        "inline-flex shrink-0 items-center font-mw text-[72px] leading-none text-mw-text-1",
        className
      )}
    >
      <svg
        aria-hidden
        focusable="false"
        viewBox={viewBox.join(" ")}
        style={svgSize(viewBox[2], viewBox[3], height)}
      >
        {children}
      </svg>
    </span>
  )
}
