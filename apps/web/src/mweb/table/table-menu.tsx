import { useEffect, useState } from "react"
import { ChevronRight, Lightbulb, Mic, Orbit } from "lucide-react"
import { useWebHaptics } from "web-haptics/react"

import { cn } from "@workspace/ui/lib/utils"
import { PillButton } from "../ui"
import { playFx } from "@/lib/sound"
import { useSoundSystem } from "@/lib/use-sound-system"
import { useMusicVolume } from "@/lib/room-music"
import { saveActiveRoomCode } from "@/lib/session"
import { lounge, supportsWebGL } from "@/lounge/lounge-store"

/**
 * The menu under the top-right controls: Leave game, the room toggles, and
 * the extras that used to crowd the header. Closes on outside tap / Escape.
 */
export function TableMenu({
  open,
  onClose,
  onHowToPlay,
  onVoiceSettings,
}: {
  open: boolean
  onClose: () => void
  onHowToPlay: () => void
  onVoiceSettings: () => void
}) {
  const sound = useSoundSystem()
  const music = useMusicVolume()
  const haptic = useWebHaptics()
  const [confirmLeave, setConfirmLeave] = useState(false)
  const [webgl, setWebgl] = useState(false)
  useEffect(() => setWebgl(supportsWebGL()), [])

  useEffect(() => {
    if (!open) {
      setConfirmLeave(false)
      return
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [open, onClose])

  if (!open) return null

  function leave() {
    // No server-side leave (same as the lobby): the seat shows as Away and
    // the invite link brings you back to it.
    haptic.trigger("light")
    saveActiveRoomCode("")
    window.location.assign("/")
  }

  const musicOn = !music.muted && music.volume > 0

  return (
    <>
      <button
        type="button"
        aria-label="Close menu"
        tabIndex={-1}
        onClick={onClose}
        className="fixed inset-0 z-[60] cursor-default bg-transparent"
      />
      <div
        role="dialog"
        aria-label="Menu"
        data-mw-motion
        className="absolute top-[calc(var(--mw-safe-top)+62px)] right-[calc(var(--mw-safe-right)+16px)] z-[61] w-[min(272px,calc(100vw-32px))] origin-top-right animate-[mw-pop-in_var(--mw-dur-base)_var(--mw-ease-out)] rounded-mw-xl bg-mw-surface-1 p-2 shadow-mw-pop ring-1 ring-mw-hairline"
      >
        <p className="px-3 pt-2 pb-2 text-[13px] leading-5 font-bold text-mw-text-3">
          {confirmLeave ? "Leave this game?" : "Menu"}
        </p>
        {confirmLeave ? (
          <div className="flex flex-col gap-2 px-1 pb-1">
            <p className="px-2 pb-1 text-[14px] leading-5 text-mw-text-2">
              Your seat shows as away. The invite link brings you back.
            </p>
            <PillButton block size="md" variant="destructive" onClick={leave}>
              Leave game
            </PillButton>
            <PillButton
              block
              size="md"
              variant="secondary"
              onClick={() => setConfirmLeave(false)}
            >
              Stay
            </PillButton>
          </div>
        ) : (
          <>
            <div className="px-1">
              <PillButton
                block
                size="md"
                variant="destructive"
                onClick={() => setConfirmLeave(true)}
              >
                Leave game
              </PillButton>
            </div>
            <div className="mx-3 my-2 h-px bg-mw-hairline" />
            <MenuToggle
              label="Sound effects"
              on={sound.enabled}
              onChange={(next) => {
                sound.setEnabled(next)
                haptic.trigger("light")
                if (next) playFx("buttonSoft", { volume: 0.5 })
              }}
            />
            <MenuToggle
              label="Music"
              on={musicOn}
              onChange={(next) =>
                music.update(
                  next
                    ? { muted: false, volume: music.volume || 20 }
                    : { muted: true }
                )
              }
            />
            <div className="mx-3 my-2 h-px bg-mw-hairline" />
            <MenuLink
              icon={<Mic />}
              label="Voice and filters"
              onClick={() => {
                onClose()
                onVoiceSettings()
              }}
            />
            <MenuLink
              icon={<Lightbulb />}
              label="How to play"
              onClick={() => {
                onClose()
                onHowToPlay()
              }}
            />
            {webgl && (
              <MenuLink
                icon={<Orbit />}
                label="3D lounge"
                onClick={() => {
                  onClose()
                  lounge.open()
                }}
              />
            )}
          </>
        )}
      </div>
    </>
  )
}

function MenuToggle({
  label,
  on,
  onChange,
}: {
  label: string
  on: boolean
  onChange: (next: boolean) => void
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={() => onChange(!on)}
      className="flex h-12 w-full touch-manipulation items-center justify-between gap-3 rounded-mw-md px-3 text-left text-[16px] font-bold text-mw-text-1 outline-none focus-visible:ring-2 focus-visible:ring-white/30 active:bg-mw-surface-2"
    >
      {label}
      <span
        aria-hidden
        className={cn(
          "relative h-7 w-12 shrink-0 rounded-full transition-[background-color] duration-(--mw-dur-base)",
          on ? "bg-mw-selected" : "bg-mw-surface-3"
        )}
      >
        <span
          className={cn(
            "absolute top-1 left-1 size-5 rounded-full transition-[transform,background-color] duration-(--mw-dur-base) ease-(--mw-ease-out)",
            on ? "translate-x-5 bg-mw-on-selected" : "bg-mw-text-2"
          )}
        />
      </span>
    </button>
  )
}

function MenuLink({
  icon,
  label,
  onClick,
}: {
  icon: React.ReactNode
  label: string
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex h-12 w-full touch-manipulation items-center gap-3 rounded-mw-md px-3 text-left text-[16px] font-bold text-mw-text-1 outline-none focus-visible:ring-2 focus-visible:ring-white/30 active:bg-mw-surface-2 [&_svg]:size-[18px] [&_svg]:text-mw-text-2"
    >
      {icon}
      <span className="min-w-0 flex-1 truncate">{label}</span>
      <ChevronRight className="size-4 text-mw-text-4" />
    </button>
  )
}
