import { cn } from "@workspace/ui/lib/utils"
import type { ReactNode } from "react"

/**
 * Row of round icon buttons at the top of a mobile screen. Left and right
 * slots hug the edges; the optional center slot (a "Round 2 of 5" pill, a
 * title) stays centred whatever the sides hold. Pads for the safe area.
 */
export function TopBar({
  left,
  center,
  right,
  className,
}: {
  left?: ReactNode
  center?: ReactNode
  right?: ReactNode
  className?: string
}) {
  return (
    <header
      className={cn(
        "relative z-10 grid shrink-0 grid-cols-[1fr_auto_1fr] items-center gap-2 pt-[calc(var(--mw-safe-top)+var(--mw-top-inset))] pr-[calc(var(--mw-safe-right)+16px)] pb-2 pl-[calc(var(--mw-safe-left)+16px)] font-mw",
        className
      )}
    >
      <div className="flex min-w-0 items-center justify-start gap-2">
        {left}
      </div>
      <div className="flex min-w-0 items-center justify-center">{center}</div>
      <div className="flex min-w-0 items-center justify-end gap-2">{right}</div>
    </header>
  )
}
