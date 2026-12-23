import { cn } from "@workspace/ui/lib/utils"
import type { ReactNode } from "react"

/** A labelled group inside a sheet tab: small grey title, optional hint. */
export function SheetSection({
  title,
  hint,
  action,
  className,
  children,
}: {
  title: string
  hint?: ReactNode
  action?: ReactNode
  className?: string
  children: ReactNode
}) {
  return (
    <section className={cn("flex flex-col", className)}>
      <div className="mb-2 flex min-h-6 items-end justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-[13px] leading-5 font-semibold text-mw-text-3">
            {title}
          </h3>
          {hint && (
            <p className="text-[12px] leading-4 text-mw-text-4">{hint}</p>
          )}
        </div>
        {action}
      </div>
      {children}
    </section>
  )
}

/** One tappable row in a sheet list (More tab, settings). 56px tall. */
export function SheetRow({
  icon,
  label,
  detail,
  trailing,
  onClick,
  disabled,
  pressed,
}: {
  icon: ReactNode
  label: ReactNode
  detail?: ReactNode
  trailing?: ReactNode
  onClick?: () => void
  disabled?: boolean
  /** Renders as a switch (role="switch") when set. */
  pressed?: boolean
}) {
  const isSwitch = pressed !== undefined
  return (
    <button
      type="button"
      role={isSwitch ? "switch" : undefined}
      aria-checked={isSwitch ? pressed : undefined}
      disabled={disabled}
      onClick={onClick}
      className="flex min-h-14 w-full touch-manipulation items-center gap-3 rounded-mw-md px-3 text-left transition-[background-color] duration-(--mw-dur-fast) outline-none focus-visible:ring-2 focus-visible:ring-white/30 active:bg-mw-surface-3 disabled:opacity-40"
    >
      <span className="grid size-9 shrink-0 place-items-center rounded-full bg-mw-surface-3 text-mw-text-1 [&_svg]:size-[18px]">
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] leading-5 font-medium text-mw-text-1">
          {label}
        </span>
        {detail && (
          <span className="block truncate text-[13px] leading-5 text-mw-text-3">
            {detail}
          </span>
        )}
      </span>
      {isSwitch ? (
        <span
          aria-hidden
          className={cn(
            "relative h-7 w-12 shrink-0 rounded-full transition-[background-color] duration-(--mw-dur-base)",
            pressed ? "bg-mw-selected" : "bg-mw-surface-3"
          )}
        >
          <span
            className={cn(
              "absolute top-1 left-1 size-5 rounded-full transition-[transform,background-color] duration-(--mw-dur-base) ease-(--mw-ease-out)",
              pressed
                ? "translate-x-5 bg-mw-on-selected"
                : "translate-x-0 bg-mw-text-2"
            )}
          />
        </span>
      ) : (
        trailing
      )}
    </button>
  )
}
