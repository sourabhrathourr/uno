import { cn } from "@workspace/ui/lib/utils"
import type { InputHTMLAttributes, Ref } from "react"

/** Centred name input in a dark pill (54px). Width comes from the parent. */
export function NamePill({
  className,
  invalid,
  ref,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & {
  invalid?: boolean
  ref?: Ref<HTMLInputElement>
}) {
  return (
    <input
      ref={ref}
      type="text"
      maxLength={24}
      autoComplete="nickname"
      autoCapitalize="words"
      autoCorrect="off"
      spellCheck={false}
      enterKeyHint="go"
      aria-invalid={invalid || undefined}
      className={cn(
        "h-(--mw-pill-height) w-full min-w-0 rounded-full border-[1.5px] bg-mw-surface-2 px-6 text-center font-mw text-[17px] font-[800] text-mw-text-1 caret-mw-text-1 transition-[border-color,background-color] duration-(--mw-dur-base) ease-(--mw-ease-out) outline-none placeholder:font-bold placeholder:text-mw-text-3 focus:bg-mw-surface-3",
        invalid
          ? "border-mw-danger/70"
          : "border-transparent focus:border-mw-hairline-strong",
        className
      )}
      {...props}
    />
  )
}
