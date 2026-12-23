import { Volume2, VolumeX } from "lucide-react"
import { useEffect, useState } from "react"
import { useWebHaptics } from "web-haptics/react"

import { IconButton } from "./icon-button"

import { isSfxEnabled, playFx, setSfxEnabled } from "@/lib/sound"

/**
 * Round sound-effects toggle for mobile top bars. Same stored setting as the
 * desktop SoundToggle, but it does not start (preload) the sound system on
 * mount, so it is cheap to show on the landing and invite screens.
 */
export function SoundIconButton({ size = "md" }: { size?: "md" | "sm" }) {
  const [enabled, setEnabled] = useState(true)
  const haptic = useWebHaptics()

  // Read the stored value after hydration so server and client HTML match.
  useEffect(() => setEnabled(isSfxEnabled()), [])

  return (
    <IconButton
      size={size}
      aria-label={enabled ? "Mute sound effects" : "Unmute sound effects"}
      title={enabled ? "Mute sound effects" : "Unmute sound effects"}
      onClick={() => {
        const next = !enabled
        setSfxEnabled(next)
        setEnabled(next)
        haptic.trigger("light")
        if (next) playFx("buttonSoft", { volume: 0.5 })
      }}
      className={enabled ? undefined : "text-mw-text-3"}
    >
      {enabled ? <Volume2 strokeWidth={2} /> : <VolumeX strokeWidth={2} />}
    </IconButton>
  )
}
