import { cn } from "@workspace/ui/lib/utils"

import type { MwebAvatarGender } from "../avatars"

const OPTIONS: ReadonlyArray<{ value: MwebAvatarGender; label: string }> = [
  { value: "male", label: "Male" },
  { value: "female", label: "Female" },
]

/** Male / Female segmented choice. Picks which avatar set faces come from. */
export function GenderChoice({
  value,
  onChange,
  invalid = false,
  className,
}: {
  value: MwebAvatarGender | null
  onChange: (value: MwebAvatarGender) => void
  invalid?: boolean
  className?: string
}) {
  return (
    <div
      role="radiogroup"
      aria-label="Avatar set"
      aria-invalid={invalid || undefined}
      className={cn(
        "grid h-11 grid-cols-2 gap-1 rounded-full border-[1.5px] bg-mw-surface-2 p-[3px] font-mw transition-[border-color] duration-(--mw-dur-base)",
        invalid ? "border-mw-danger/70" : "border-transparent",
        className
      )}
    >
      {OPTIONS.map((option) => {
        const selected = value === option.value
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(option.value)}
            onKeyDown={(event) => {
              if (
                event.key === "ArrowRight" ||
                event.key === "ArrowLeft" ||
                event.key === "ArrowDown" ||
                event.key === "ArrowUp"
              ) {
                event.preventDefault()
                const next = option.value === "male" ? "female" : "male"
                onChange(next)
                const sibling =
                  event.currentTarget.parentElement?.querySelector<HTMLButtonElement>(
                    `[data-value="${next}"]`
                  )
                sibling?.focus()
              }
            }}
            data-value={option.value}
            tabIndex={
              selected || (value === null && option.value === "male") ? 0 : -1
            }
            className={cn(
              "relative touch-manipulation rounded-full text-[15px] font-bold transition-[background-color,color,box-shadow] duration-(--mw-dur-base) ease-(--mw-ease-out) outline-none before:absolute before:inset-x-0 before:-inset-y-[5px] before:content-[''] focus-visible:ring-2 focus-visible:ring-white/30",
              selected
                ? "bg-mw-surface-3 text-mw-text-1 shadow-[inset_0_1px_0_rgb(255_255_255/0.07),0_2px_8px_rgb(0_0_0/0.25)]"
                : "text-mw-text-3 active:text-mw-text-2"
            )}
          >
            {option.label}
          </button>
        )
      })}
    </div>
  )
}
