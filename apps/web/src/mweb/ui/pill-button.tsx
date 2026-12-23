import { cn } from "@workspace/ui/lib/utils"
import type { ButtonHTMLAttributes, ReactNode, Ref } from "react"

export type PillButtonVariant =
  | "primary"
  | "secondary"
  | "destructive"
  /** @deprecated Text-only buttons are out on mobile; use secondary. */
  | "ghost"
export type PillButtonSize = "lg" | "md"

export type PillButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  /**
   * primary: Uno red pill with white text, the one main action on a screen.
   * secondary: dark surface pill (every other action).
   * destructive: red-tinted pill with red text (Leave, Leave game).
   */
  variant?: PillButtonVariant
  /** lg = 54px tall (main pills), md = 45px tall (bottom action bar). */
  size?: PillButtonSize
  /** Stretch to the container width. */
  block?: boolean
  leading?: ReactNode
  trailing?: ReactNode
  /** Shows a spinner and blocks clicks without changing the width. */
  loading?: boolean
  ref?: Ref<HTMLButtonElement>
}

const base =
  "relative inline-flex shrink-0 touch-manipulation items-center justify-center gap-2 rounded-full font-mw font-[800] tracking-[-0.01em] whitespace-nowrap select-none outline-none transition-[background-color,color,transform,opacity,box-shadow] duration-(--mw-dur-fast) ease-(--mw-ease-out) active:scale-[0.97] focus-visible:ring-[3px] focus-visible:ring-white/30 disabled:pointer-events-none disabled:opacity-40 [&_svg]:size-[19px] [&_svg]:shrink-0 [&_svg]:stroke-[2.5]"

const variants: Record<PillButtonVariant, string> = {
  primary: "bg-mw-primary text-mw-on-primary active:bg-mw-primary-press",
  secondary:
    "bg-mw-secondary text-mw-on-secondary active:bg-mw-secondary-press",
  // Uno red at 16% over the page, text in the lighter danger red
  // (#ff7a6e on the tint is about 6.9:1). Reads apart from the solid red
  // primary.
  destructive: "bg-mw-red/16 text-mw-danger active:bg-mw-red/24",
  ghost:
    "bg-transparent font-bold text-mw-text-3 active:text-mw-text-1 active:scale-100",
}

const sizes: Record<PillButtonSize, string> = {
  lg: "h-(--mw-pill-height) px-6 text-[17px]",
  md: "h-(--mw-pill-height-sm) px-5 text-[16px]",
}

export function PillButton({
  variant = "primary",
  size = "lg",
  block = false,
  leading,
  trailing,
  loading = false,
  disabled,
  className,
  children,
  type = "button",
  ref,
  ...props
}: PillButtonProps) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled}
      // Loading blocks taps but keeps full colour (disabled dims the pill).
      aria-disabled={loading || undefined}
      aria-busy={loading || undefined}
      className={cn(
        base,
        variants[variant],
        sizes[size],
        block && "w-full",
        loading && "pointer-events-none",
        className
      )}
      {...props}
    >
      <span
        className={cn("inline-flex items-center gap-2", loading && "opacity-0")}
      >
        {leading}
        {children}
        {trailing}
      </span>
      {loading && (
        <span aria-hidden className="absolute inset-0 grid place-items-center">
          <span className="size-[18px] animate-spin rounded-full border-2 border-current border-t-transparent motion-reduce:animate-none" />
        </span>
      )}
    </button>
  )
}
