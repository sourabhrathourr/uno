import { cn } from "@workspace/ui/lib/utils"
import type { ButtonHTMLAttributes, Ref } from "react"

export type IconButtonVariant = "surface" | "ghost" | "primary"
type IconButtonLook = IconButtonVariant | "selected"

export type IconButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  /** Required: icon-only buttons need a spoken name. */
  "aria-label": string
  /** surface: dark disc (default). ghost: no fill. primary: Uno red disc. */
  variant?: IconButtonVariant
  /** md = 44px disc. sm = 36px disc with a 44px hit area. */
  size?: "md" | "sm"
  /** "On" state (mic live, sound on...). Renders the light (selected) disc and sets aria-pressed. */
  active?: boolean
  /** Small dot in the top-right corner (unread chat...). */
  badge?: boolean
  ref?: Ref<HTMLButtonElement>
}

const base =
  "relative inline-grid shrink-0 touch-manipulation place-items-center rounded-full outline-none select-none transition-[background-color,color,transform] duration-(--mw-dur-fast) ease-(--mw-ease-out) active:scale-[0.94] focus-visible:ring-[3px] focus-visible:ring-white/30 disabled:pointer-events-none disabled:opacity-40"

const variants: Record<IconButtonLook, string> = {
  surface: "bg-mw-surface-2 text-mw-text-1 active:bg-mw-surface-3",
  ghost: "bg-transparent text-mw-text-2 active:bg-mw-surface-2",
  primary: "bg-mw-primary text-mw-on-primary active:bg-mw-primary-press",
  selected: "bg-mw-selected text-mw-on-selected active:bg-mw-selected-press",
}

const sizes = {
  md: "size-(--mw-icon-button) [&_svg]:size-5",
  // Visual 36px; the ::before extends the hit area to 44px.
  sm: "size-9 before:absolute before:-inset-1 before:content-[''] [&_svg]:size-[18px]",
}

export function IconButton({
  variant = "surface",
  size = "md",
  active,
  badge,
  className,
  children,
  type = "button",
  ref,
  ...props
}: IconButtonProps) {
  return (
    <button
      ref={ref}
      type={type}
      aria-pressed={active === undefined ? undefined : active}
      className={cn(
        base,
        variants[active ? "selected" : variant],
        sizes[size],
        className
      )}
      {...props}
    >
      {children}
      {badge && (
        <span
          aria-hidden
          className="absolute top-1 right-1 size-2.5 rounded-full bg-mw-red ring-2 ring-mw-bg"
        />
      )}
    </button>
  )
}
