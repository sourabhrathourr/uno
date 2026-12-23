import { useEffect, useState } from "react"
import { useWebHaptics } from "web-haptics/react"

import { cn } from "@workspace/ui/lib/utils"

import { PillButton } from "../ui"

/**
 * "Table code" label, the big letter-spaced code and the "Copy invite link"
 * chip under it. Copying uses the room's own invite copy (same link as
 * desktop). While the socket is down the label says so instead.
 */
export function LobbyCode({
  roomCode,
  connected,
  onCopyInvite,
}: {
  roomCode: string
  connected: boolean
  onCopyInvite: () => Promise<void>
}) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle")
  const haptic = useWebHaptics()

  useEffect(() => {
    if (state === "idle") return
    const timer = window.setTimeout(
      () => setState("idle"),
      state === "copied" ? 1600 : 2200
    )
    return () => window.clearTimeout(timer)
  }, [state])

  async function copy() {
    try {
      await onCopyInvite()
      setState("copied")
      haptic.trigger("success")
    } catch (error) {
      setState("failed")
      haptic.trigger("error")
      console.error("Failed to copy invite link", error)
    }
  }

  return (
    <section
      aria-labelledby="mw-lobby-code-label"
      data-mw-motion=""
      className="flex animate-[mw-rise-in_var(--mw-dur-slow)_var(--mw-ease-out)_both] flex-col items-center"
    >
      <p
        id="mw-lobby-code-label"
        role="status"
        className="text-[15px] leading-5 font-semibold text-mw-text-3"
      >
        {connected ? "Table code" : "Reconnecting…"}
      </p>
      <p
        aria-label={roomCode.split("").join(" ")}
        className="mt-2 pl-[0.1em] text-[clamp(40px,13.4vw,56px)] leading-none font-extrabold tracking-[0.1em] whitespace-nowrap text-mw-text-1 tabular-nums select-all"
      >
        {roomCode}
      </p>
      <PillButton
        variant="secondary"
        size="md"
        onClick={copy}
        aria-live="polite"
        className={cn(
          "mt-4 h-10 min-w-[148px] border-transparent px-[18px] text-[15px] font-bold before:absolute before:inset-x-0 before:-inset-y-0.5 before:content-['']",
          state === "copied" && "text-mw-green",
          state === "failed" && "text-mw-danger"
        )}
      >
        {state === "copied"
          ? "Link copied"
          : state === "failed"
            ? "Couldn't copy, try again"
            : "Copy invite link"}
      </PillButton>
    </section>
  )
}
