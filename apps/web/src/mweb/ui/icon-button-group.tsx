import { cn } from "@workspace/ui/lib/utils"
import type { ReactNode } from "react"

/**
 * Related round icon buttons sharing one pill (sound + music + menu in a top
 * bar). The buttons inside drop their own disc so the pill reads as one
 * control; each keeps its 44px hit area and pressed state.
 */
export function IconButtonGroup({
  label,
  className,
  children,
}: {
  /** Spoken name of the group, e.g. "Sound and music". */
  label: string
  className?: string
  children: ReactNode
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className={cn(
        "flex h-(--mw-icon-button) shrink-0 items-center rounded-full bg-mw-surface-2 [&>button]:bg-transparent [&>button]:active:bg-mw-surface-3",
        className
      )}
    >
      {children}
    </div>
  )
}
