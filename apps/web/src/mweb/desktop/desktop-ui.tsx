import { Check, Link2, Volume2, VolumeX } from "lucide-react"
import { useEffect, useState } from "react"

import { cn } from "@workspace/ui/lib/utils"

import { IconButton, PillButton } from "../ui"
import type { IconButtonProps, PillButtonProps } from "../ui"

import { isSfxEnabled, playFx, setSfxEnabled } from "@/lib/sound"

/**
 * Desktop (>680px) wrappers around the mobile primitives: same shapes and
 * tokens, plus pointer hover states and a pointer cursor. Mobile screens never
 * import these.
 */
const pillHover: Record<NonNullable<PillButtonProps["variant"]>, string> = {
  primary: "[@media(hover:hover)]:hover:bg-mw-primary-hover",
  secondary: "[@media(hover:hover)]:hover:bg-mw-surface-3",
  destructive: "[@media(hover:hover)]:hover:bg-mw-red/24",
  ghost: "[@media(hover:hover)]:hover:text-mw-text-1",
}

export function DesktopPill({
  variant = "primary",
  className,
  ...props
}: PillButtonProps) {
  return (
    <PillButton
      variant={variant}
      className={cn("cursor-pointer", pillHover[variant], className)}
      {...props}
    />
  )
}

const iconHover: Record<NonNullable<IconButtonProps["variant"]>, string> = {
  surface: "[@media(hover:hover)]:hover:bg-mw-surface-3",
  ghost:
    "[@media(hover:hover)]:hover:bg-mw-surface-2 [@media(hover:hover)]:hover:text-mw-text-1",
  primary: "[@media(hover:hover)]:hover:bg-mw-primary-hover",
}

export function DesktopIconButton({
  variant = "surface",
  className,
  ...props
}: IconButtonProps) {
  return (
    <IconButton
      variant={variant}
      className={cn(
        "cursor-pointer",
        props.active
          ? "[@media(hover:hover)]:hover:bg-mw-selected-press"
          : iconHover[variant],
        className
      )}
      {...props}
    />
  )
}

/** Thin label with hairlines either side ("or join a friend"). */
export function DividerLabel({ children }: { children: string }) {
  return (
    <div className="flex items-center gap-4" role="presentation">
      <span className="h-px flex-1 bg-mw-hairline" />
      <span className="text-[14px] leading-5 font-bold text-mw-text-3">
        {children}
      </span>
      <span className="h-px flex-1 bg-mw-hairline" />
    </div>
  )
}

/** Inline error, left aligned, one reserved line so nothing jumps. */
export function DesktopFormError({
  id,
  message,
  className,
}: {
  id: string
  message: string | null
  className?: string
}) {
  return (
    <p
      id={id}
      role="alert"
      className={cn(
        "min-h-5 text-[14px] leading-5 font-medium text-pretty text-mw-danger",
        className
      )}
    >
      {message}
    </p>
  )
}

/**
 * Round sound-effects toggle (same stored setting as SoundIconButton and the
 * table's SoundToggle), with desktop hover. Does not preload the sound system.
 */
export function DesktopSoundButton({
  size = "md",
  className,
}: {
  size?: "md" | "sm"
  className?: string
}) {
  const [enabled, setEnabled] = useState(true)
  useEffect(() => setEnabled(isSfxEnabled()), [])
  const label = enabled ? "Mute sound effects" : "Unmute sound effects"
  return (
    <DesktopIconButton
      size={size}
      aria-label={label}
      title={label}
      onClick={() => {
        const next = !enabled
        setSfxEnabled(next)
        setEnabled(next)
        if (next) playFx("buttonSoft", { volume: 0.5 })
      }}
      className={cn(!enabled && "text-mw-text-3", className)}
    >
      {enabled ? <Volume2 strokeWidth={2} /> : <VolumeX strokeWidth={2} />}
    </DesktopIconButton>
  )
}

/**
 * "Copy invite link" chip: a dark pill that turns into "Link copied" with a
 * green tick for a moment. Uses the room's own invite copy.
 */
export function CopyInviteChip({
  onCopy,
  className,
}: {
  onCopy: () => Promise<void>
  className?: string
}) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle")

  useEffect(() => {
    if (state === "idle") return
    const timer = window.setTimeout(
      () => setState("idle"),
      state === "copied" ? 1600 : 2200
    )
    return () => window.clearTimeout(timer)
  }, [state])

  return (
    <DesktopPill
      variant="secondary"
      size="md"
      aria-live="polite"
      onClick={async () => {
        try {
          await onCopy()
          setState("copied")
        } catch (error) {
          setState("failed")
          console.error("Failed to copy invite link", error)
        }
      }}
      leading={
        state === "copied" ? (
          <Check className="text-mw-green" strokeWidth={3} />
        ) : (
          <Link2 />
        )
      }
      className={cn(
        "h-10 px-[18px] text-[15px] font-bold [&_svg]:size-4",
        state === "failed" && "text-mw-danger",
        className
      )}
    >
      {state === "copied"
        ? "Link copied"
        : state === "failed"
          ? "Couldn't copy, try again"
          : "Copy invite link"}
    </DesktopPill>
  )
}
