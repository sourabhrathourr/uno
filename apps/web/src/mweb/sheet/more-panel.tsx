import { useEffect, useState } from "react"
import { ChevronRight, Lightbulb, Orbit, Volume2, VolumeX } from "lucide-react"
import { useWebHaptics } from "web-haptics/react"

import { SheetRow, SheetSection } from "./sheet-section"
import type { ReactNode } from "react"
import { playFx } from "@/lib/sound"
import { useSoundSystem } from "@/lib/use-sound-system"
import { lounge, supportsWebGL } from "@/lounge/lounge-store"

/**
 * More tab: the room extras that used to crowd the header (sound effects,
 * the how-to-play tour, the 3D lounge). `children` adds screen-specific rows
 * on top (the table adds turn order; the lobby can add its invite link).
 */
export function TableMorePanel({
  onClose,
  onHowToPlay,
  children,
}: {
  /** Closes the sheet before something full-screen opens. */
  onClose: () => void
  onHowToPlay?: () => void
  children?: ReactNode
}) {
  const { enabled, setEnabled } = useSoundSystem()
  const haptic = useWebHaptics()
  const [webgl, setWebgl] = useState(false)
  useEffect(() => setWebgl(supportsWebGL()), [])
  const chevron = <ChevronRight className="size-5 shrink-0 text-mw-text-4" />

  return (
    <div className="flex flex-col gap-6 pt-1">
      {children}
      <SheetSection title="Room">
        <div className="-mx-3 flex flex-col">
          <SheetRow
            icon={enabled ? <Volume2 /> : <VolumeX />}
            label="Sound effects"
            detail="Cards, turns and wins"
            pressed={enabled}
            onClick={() => {
              const next = !enabled
              setEnabled(next)
              haptic.trigger("light")
              if (next) playFx("buttonSoft", { volume: 0.5 })
            }}
          />
          {onHowToPlay && (
            <SheetRow
              icon={<Lightbulb />}
              label="How to play"
              detail="A one-minute tour of the table"
              trailing={chevron}
              onClick={() => {
                onClose()
                onHowToPlay()
              }}
            />
          )}
          {webgl && (
            <SheetRow
              icon={<Orbit />}
              label="3D lounge"
              detail="Walk around, sit at the table, DJ"
              trailing={chevron}
              onClick={() => {
                onClose()
                lounge.open()
              }}
            />
          )}
        </div>
      </SheetSection>
    </div>
  )
}
