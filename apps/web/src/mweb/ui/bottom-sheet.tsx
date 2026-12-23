import { X } from "lucide-react"
import { useId } from "react"

import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerTitle,
} from "@workspace/ui/components/drawer"
import { cn } from "@workspace/ui/lib/utils"

import { IconButton } from "./icon-button"
import type { ReactNode } from "react"

export type BottomSheetTab = {
  id: string
  label: ReactNode
  /** true = dot, number = count (unread messages...). */
  badge?: boolean | number
}

export type BottomSheetProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: ReactNode
  /** Screen-reader description. Visually hidden. */
  description?: string
  /** Optional segmented tabs under the title (Chat · Voice · Music). */
  tabs?: ReadonlyArray<BottomSheetTab>
  activeTab?: string
  onTabChange?: (id: string) => void
  /** Pinned under the scroll area (composer, actions). Gets the bottom safe area. */
  footer?: ReactNode
  /** "auto" fits the content (max ~92% of the screen); "tall" is a fixed 86dvh. */
  height?: "auto" | "tall"
  /** Extra classes for the scrolling body. */
  bodyClassName?: string
  children: ReactNode
}

/**
 * Rounded sheet that rises from the bottom (vaul under the hood: drag to
 * dismiss, focus trap, scroll lock). Motion collapses to instant when the
 * user prefers reduced motion (see globals.css).
 */
export function BottomSheet({
  open,
  onOpenChange,
  title,
  description,
  tabs,
  activeTab,
  onTabChange,
  footer,
  height = "auto",
  bodyClassName,
  children,
}: BottomSheetProps) {
  const baseId = useId()
  const tabId = (id: string) => `${baseId}-tab-${id}`
  const hasTabs = Boolean(tabs && tabs.length > 0)

  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent
        data-mw-sheet=""
        className={cn(
          "mt-0 max-h-[calc(100dvh-var(--mw-safe-top)-16px)] rounded-t-[var(--mw-radius-sheet)] border-0 bg-mw-surface-1 font-mw text-mw-text-1 shadow-[var(--mw-shadow-sheet)]",
          height === "tall" && "h-[86dvh]"
        )}
      >
        <div className="flex shrink-0 items-center justify-between gap-3 pt-3 pr-[calc(var(--mw-safe-right)+16px)] pb-4 pl-[calc(var(--mw-safe-left)+20px)]">
          <DrawerTitle className="min-w-0 truncate text-[28px] leading-8 font-[800] tracking-[-0.02em] text-mw-text-1">
            {title}
          </DrawerTitle>
          <IconButton aria-label="Close" onClick={() => onOpenChange(false)}>
            <X strokeWidth={2.25} />
          </IconButton>
        </div>
        <DrawerDescription className="sr-only">
          {description ?? (typeof title === "string" ? title : "")}
        </DrawerDescription>

        {hasTabs && (
          <div
            role="tablist"
            aria-orientation="horizontal"
            className="mr-[calc(var(--mw-safe-right)+20px)] mb-4 ml-[calc(var(--mw-safe-left)+20px)] flex shrink-0 gap-1 rounded-full bg-mw-surface-2 p-1"
          >
            {tabs!.map((tab) => {
              const selected = tab.id === activeTab
              return (
                <button
                  key={tab.id}
                  id={tabId(tab.id)}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  aria-controls={`${baseId}-panel`}
                  tabIndex={selected ? 0 : -1}
                  onClick={() => onTabChange?.(tab.id)}
                  onKeyDown={(event) => {
                    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft")
                      return
                    const list = tabs!
                    const index = list.findIndex((item) => item.id === tab.id)
                    const step = event.key === "ArrowRight" ? 1 : -1
                    const next =
                      list[(index + step + list.length) % list.length]
                    onTabChange?.(next.id)
                    document.getElementById(tabId(next.id))?.focus()
                  }}
                  className={cn(
                    "relative flex h-10 min-w-0 flex-1 touch-manipulation items-center justify-center gap-1.5 rounded-full px-3 text-[15px] font-bold transition-[background-color,color] duration-(--mw-dur-base) ease-(--mw-ease-out) outline-none before:absolute before:inset-x-0 before:-inset-y-1 before:content-[''] focus-visible:ring-2 focus-visible:ring-white/30",
                    selected
                      ? "bg-mw-surface-3 text-mw-text-1 shadow-[0_1px_0_rgb(255_255_255/0.06)_inset]"
                      : "text-mw-text-3 active:text-mw-text-2"
                  )}
                >
                  <span className="truncate">{tab.label}</span>
                  {tab.badge !== undefined && tab.badge !== false && (
                    <span
                      aria-label={
                        typeof tab.badge === "number"
                          ? `${tab.badge} new`
                          : "New"
                      }
                      className={
                        typeof tab.badge === "number"
                          ? "grid h-[18px] min-w-[18px] place-items-center rounded-full bg-mw-red px-1 text-[11px] leading-none font-bold text-white tabular-nums"
                          : "size-2 rounded-full bg-mw-red"
                      }
                    >
                      {typeof tab.badge === "number" ? tab.badge : null}
                    </span>
                  )}
                </button>
              )
            })}
          </div>
        )}

        <div
          id={`${baseId}-panel`}
          role={hasTabs ? "tabpanel" : undefined}
          aria-labelledby={hasTabs && activeTab ? tabId(activeTab) : undefined}
          className={cn(
            "min-h-0 flex-1 overflow-y-auto overscroll-contain pr-[calc(var(--mw-safe-right)+20px)] pl-[calc(var(--mw-safe-left)+20px)]",
            !footer && "pb-[calc(var(--mw-safe-bottom)+20px)]",
            bodyClassName
          )}
        >
          {children}
        </div>

        {footer && (
          <div className="shrink-0 border-t border-mw-hairline pt-3 pr-[calc(var(--mw-safe-right)+16px)] pb-[calc(var(--mw-safe-bottom)+12px)] pl-[calc(var(--mw-safe-left)+16px)]">
            {footer}
          </div>
        )}
      </DrawerContent>
    </Drawer>
  )
}
