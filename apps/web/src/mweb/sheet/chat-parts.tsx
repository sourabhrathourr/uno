import { MessageCircle } from "lucide-react"

import { cn } from "@workspace/ui/lib/utils"
import type { ReactNode } from "react"

/**
 * One row of tappable emoji that send straight to chat. Scrolls sideways
 * when it does not fit; the edge fades tell you there is more.
 */
export function QuickEmojiRow({
  emojis,
  disabled,
  onSend,
}: {
  emojis: ReadonlyArray<string>
  disabled?: boolean
  onSend: (emoji: string) => void
}) {
  return (
    <ScrollRow label="Quick emoji">
      {emojis.map((emoji) => (
        <button
          key={emoji}
          type="button"
          disabled={disabled}
          onClick={() => onSend(emoji)}
          aria-label={`Send ${emoji}`}
          className="grid size-11 shrink-0 touch-manipulation place-items-center rounded-full text-[24px] leading-none transition-[background-color,transform] duration-(--mw-dur-fast) ease-(--mw-ease-out) outline-none focus-visible:ring-2 focus-visible:ring-white/30 active:scale-90 active:bg-mw-surface-2 disabled:opacity-40"
        >
          {emoji}
        </button>
      ))}
    </ScrollRow>
  )
}

/** Ready-made lines as chips. One tap sends. */
export function QuickPhraseRow({
  phrases,
  disabled,
  onSend,
}: {
  phrases: ReadonlyArray<string>
  disabled?: boolean
  onSend: (phrase: string) => void
}) {
  return (
    <ScrollRow label="Quick phrases" gap="gap-2">
      {phrases.map((phrase) => (
        <button
          key={phrase}
          type="button"
          disabled={disabled}
          onClick={() => onSend(phrase)}
          className="relative h-11 shrink-0 touch-manipulation rounded-full bg-mw-surface-2 px-4 text-[15px] font-bold whitespace-nowrap text-mw-text-1 transition-[background-color,transform] duration-(--mw-dur-fast) ease-(--mw-ease-out) outline-none before:absolute before:inset-x-0 before:-inset-y-1 before:content-[''] focus-visible:ring-2 focus-visible:ring-white/30 active:scale-[0.97] active:bg-mw-surface-3 disabled:opacity-40"
        >
          {phrase}
        </button>
      ))}
    </ScrollRow>
  )
}

function ScrollRow({
  label,
  gap = "gap-1",
  children,
}: {
  label: string
  gap?: string
  children: ReactNode
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className={cn(
        // Bleed to the sheet edge so chips scroll under the gutter, then pad
        // the first and last item back in.
        "-mx-4 flex overflow-x-auto overscroll-x-contain px-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
        "[mask-image:linear-gradient(90deg,transparent,#000_16px,#000_calc(100%-16px),transparent)]",
        gap
      )}
    >
      {children}
    </div>
  )
}

/** Public / Squad switch. Only shown when you are in a squad. */
export function ChatChannelSwitch({
  channel,
  publicMention,
  squadMention,
  onChange,
}: {
  channel: "public" | "squad"
  publicMention: boolean
  squadMention: boolean
  onChange: (channel: "public" | "squad") => void
}) {
  return (
    <div
      role="tablist"
      aria-label="Chat channel"
      className="flex shrink-0 gap-1 self-start rounded-full bg-mw-surface-2 p-1"
    >
      {(["public", "squad"] as const).map((option) => {
        const selected = option === channel
        const mentioned = option === "public" ? publicMention : squadMention
        return (
          <button
            key={option}
            type="button"
            role="tab"
            aria-selected={selected}
            onClick={() => onChange(option)}
            className={cn(
              "relative flex h-9 items-center gap-1.5 rounded-full px-4 text-[13px] font-semibold transition-[background-color,color] duration-(--mw-dur-base) outline-none focus-visible:ring-2 focus-visible:ring-white/30",
              selected ? "bg-mw-surface-3 text-mw-text-1" : "text-mw-text-3"
            )}
          >
            {option === "public" ? "Table" : "Squad"}
            {mentioned && (
              <span
                aria-label="Mentioned"
                className="size-2 rounded-full bg-mw-red"
              />
            )}
          </button>
        )
      })}
    </div>
  )
}

/** Shown in the Chat tab before anyone has said anything. */
export function ChatEmptyState() {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 py-10 text-center">
      <span className="grid size-14 place-items-center rounded-full bg-mw-surface-2 text-mw-text-2">
        <MessageCircle className="size-6" strokeWidth={1.9} />
      </span>
      <div>
        <p className="text-[16px] leading-6 font-semibold text-mw-text-1">
          The table is quiet
        </p>
        <p className="mt-0.5 text-[14px] leading-5 text-mw-text-3">
          Say hi, or tap an emoji below.
        </p>
      </div>
    </div>
  )
}
