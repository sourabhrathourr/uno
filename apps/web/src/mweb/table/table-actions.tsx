import { Check, X } from "lucide-react"

import { cn } from "@workspace/ui/lib/utils"
import { PlayerFace } from "../avatars"
import { colourLabel } from "./table-piles"
import type { PlayColor, Player } from "@workspace/game"
import type { ReactNode } from "react"

const COLOURS: Array<PlayColor> = ["red", "yellow", "green", "blue"]

/** Small toggle / action chip in the row between the table and the hand. */
export function ActionChip({
  pressed,
  tone = "default",
  leading,
  onClick,
  disabled,
  children,
  ariaLabel,
}: {
  pressed?: boolean
  tone?: "default" | "alert"
  leading?: ReactNode
  onClick?: () => void
  disabled?: boolean
  children: ReactNode
  ariaLabel?: string
}) {
  return (
    <button
      type="button"
      data-chip=""
      aria-pressed={pressed}
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "relative inline-flex h-9 shrink-0 touch-manipulation items-center gap-1.5 rounded-full px-3.5 text-[13px] font-semibold whitespace-nowrap outline-none transition-[background-color,color,transform] duration-(--mw-dur-fast) ease-(--mw-ease-out) before:absolute before:inset-x-0 before:-inset-y-1 before:content-[''] active:scale-[0.97] focus-visible:ring-2 focus-visible:ring-white/30 disabled:opacity-40 [&_svg]:size-4",
        tone === "alert"
          ? "bg-mw-yellow text-black"
          : pressed
            ? "bg-mw-selected text-mw-on-selected"
            : "bg-mw-surface-2 text-mw-text-1 shadow-[0_0_0_1px_var(--mw-hairline)]"
      )}
    >
      {leading}
      {children}
    </button>
  )
}

/** A card that rises above the action bar (colour, swap target, reactions). */
export function Popover({
  title,
  onClose,
  children,
  label,
}: {
  title?: string
  onClose?: () => void
  children: ReactNode
  label: string
}) {
  return (
    <div
      role="dialog"
      aria-label={label}
      data-mw-motion
      className="pointer-events-auto mx-auto w-full max-w-[400px] animate-[mw-rise-in_var(--mw-dur-base)_var(--mw-ease-out)] rounded-mw-xl bg-mw-surface-1 p-4 shadow-mw-pop ring-1 ring-mw-hairline"
    >
      {(title || onClose) && (
        <div className="mb-3 flex min-h-8 items-center justify-between gap-3">
          {title && (
            <p className="text-[15px] leading-5 font-semibold text-mw-text-1">
              {title}
            </p>
          )}
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="relative -mr-1 grid size-8 place-items-center rounded-full bg-mw-surface-2 text-mw-text-2 before:absolute before:-inset-1.5 before:content-[''] active:bg-mw-surface-3"
            >
              <X className="size-4" strokeWidth={2.25} />
            </button>
          )}
        </div>
      )}
      {children}
    </div>
  )
}

/** Four big colour discs. Shown as soon as a wild needs a colour. */
export function ColourPicker({
  value,
  onChange,
  onClose,
}: {
  value: PlayColor | null
  onChange: (color: PlayColor) => void
  onClose?: () => void
}) {
  return (
    <Popover label="Choose a colour" title="Pick a colour" onClose={onClose}>
      <div role="radiogroup" className="grid grid-cols-4 gap-3">
        {COLOURS.map((color) => {
          const selected = value === color
          return (
            <button
              key={color}
              type="button"
              role="radio"
              aria-checked={selected}
              aria-label={colourLabel(color)}
              onClick={() => onChange(color)}
              className="flex touch-manipulation flex-col items-center gap-1.5 outline-none"
            >
              <span
                className={cn(
                  "grid size-14 place-items-center rounded-full transition-[transform,box-shadow] duration-(--mw-dur-fast) ease-(--mw-ease-out) active:scale-95",
                  selected
                    ? "shadow-[0_0_0_3px_var(--mw-surface-1),0_0_0_5px_var(--mw-text-1)]"
                    : "shadow-[0_0_0_1px_rgb(255_255_255/0.14)_inset]"
                )}
                style={{ background: `var(--mw-${color})` }}
              >
                {selected && (
                  <Check
                    className={cn(
                      "size-6",
                      color === "yellow" ? "text-black" : "text-white"
                    )}
                    strokeWidth={3}
                  />
                )}
              </span>
              <span
                className={cn(
                  "text-[12px] font-semibold",
                  selected ? "text-mw-text-1" : "text-mw-text-3"
                )}
              >
                {colourLabel(color)}
              </span>
            </button>
          )
        })}
      </div>
    </Popover>
  )
}

/** Who to swap hands with (a 7 with the swap house rule). */
export function SwapTargetPicker({
  players,
  value,
  onChange,
  avatarFor,
}: {
  players: Array<Player>
  value: string
  onChange: (playerId: string) => void
  avatarFor: (playerId: string) => string | undefined
}) {
  return (
    <Popover label="Swap hands with" title="Swap hands with">
      <div className="flex flex-wrap gap-3">
        {players.map((player) => {
          const selected = value === player.id
          return (
            <button
              key={player.id}
              type="button"
              aria-pressed={selected}
              onClick={() => onChange(player.id)}
              className="flex w-16 touch-manipulation flex-col items-center gap-1.5 outline-none"
            >
              <span
                className={cn(
                  "rounded-full transition-[box-shadow] duration-(--mw-dur-fast)",
                  selected
                    ? "shadow-[0_0_0_3px_var(--mw-surface-1),0_0_0_5px_var(--mw-text-1)]"
                    : ""
                )}
              >
                <PlayerFace
                  player={player}
                  size={48}
                  alt=""
                  fallbackSrc={avatarFor(player.id)}
                />
              </span>
              <span
                className={cn(
                  "max-w-full truncate text-[12px] font-semibold",
                  selected ? "text-mw-text-1" : "text-mw-text-3"
                )}
              >
                {player.name}
              </span>
            </button>
          )
        })}
      </div>
    </Popover>
  )
}

/** The avatar reactions that float over your seat. */
export function ReactionPicker({
  emojis,
  onReact,
  onClose,
}: {
  emojis: ReadonlyArray<string>
  onReact: (emoji: string) => void
  onClose: () => void
}) {
  return (
    <Popover label="React at the table">
      <div className="flex items-center justify-between gap-1">
        {emojis.map((emoji) => (
          <button
            key={emoji}
            type="button"
            onClick={() => onReact(emoji)}
            aria-label={`React ${emoji}`}
            className="grid size-11 touch-manipulation place-items-center rounded-full text-[26px] leading-none transition-transform duration-(--mw-dur-fast) ease-(--mw-ease-spring) active:scale-[0.85] active:bg-mw-surface-2"
          >
            {emoji}
          </button>
        ))}
        <button
          type="button"
          onClick={onClose}
          aria-label="Close reactions"
          className="grid size-11 shrink-0 place-items-center rounded-full bg-mw-surface-2 text-mw-text-2 active:bg-mw-surface-3"
        >
          <X className="size-4" strokeWidth={2.25} />
        </button>
      </div>
    </Popover>
  )
}
