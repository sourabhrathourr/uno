import { useEffect, useState } from "react"

import { cn } from "@workspace/ui/lib/utils"

/**
 * Small floating notice under the top bar for errors that should not push
 * the layout around ("Voice is active in another tab…"). Shows each new
 * message for a few seconds; a tap hides it early.
 */
export function Toast({
  message,
  tone = "danger",
  durationMs = 4500,
  className,
}: {
  message: string | null | undefined
  tone?: "danger" | "neutral"
  durationMs?: number
  className?: string
}) {
  const [visible, setVisible] = useState<string | null>(null)

  useEffect(() => {
    if (!message) {
      setVisible(null)
      return
    }
    setVisible(message)
    const timer = window.setTimeout(() => setVisible(null), durationMs)
    return () => window.clearTimeout(timer)
  }, [message, durationMs])

  if (!visible) return null

  return (
    <div
      className={cn(
        "pointer-events-none fixed inset-x-0 top-[calc(var(--mw-safe-top)+64px)] z-[60] flex justify-center px-[calc(var(--mw-safe-left)+var(--mw-gutter))]",
        className
      )}
    >
      <button
        type="button"
        role={tone === "danger" ? "alert" : "status"}
        onClick={() => setVisible(null)}
        data-mw-motion=""
        className="pointer-events-auto flex max-w-[360px] animate-[mw-rise-in_var(--mw-dur-base)_var(--mw-ease-out)_both] items-start gap-2.5 rounded-mw-lg border border-mw-hairline bg-mw-surface-2 px-4 py-2.5 text-left text-[14px] leading-5 font-medium text-pretty text-mw-text-1 shadow-mw-pop"
      >
        <span
          aria-hidden="true"
          className={cn(
            "mt-[7px] size-1.5 shrink-0 rounded-full",
            tone === "danger" ? "bg-mw-danger" : "bg-mw-text-3"
          )}
        />
        {visible}
      </button>
    </div>
  )
}
