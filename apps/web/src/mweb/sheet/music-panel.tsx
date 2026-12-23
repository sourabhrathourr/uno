import { useEffect, useState } from "react"
import { ChevronRight, Disc3, Headphones, Music2 } from "lucide-react"

import { SheetRow, SheetSection } from "./sheet-section"
import { useDjBooth } from "@/lib/dj/dj-room"
import { useMusicController } from "@/lib/room-music"
import { MusicLibrary, useMusicLoadError } from "@/components/music-player"
import { lounge, supportsWebGL } from "@/lounge/lounge-store"

/**
 * Music tab: a live DJ set when someone is on the decks, the room's shared
 * music (now playing, search, queue, history, liked) and the way into the
 * 3D lounge's DJ booth.
 */
export function MusicSheetPanel({
  onOpenLounge,
}: {
  /** Called before the lounge opens, so the sheet can close first. */
  onOpenLounge?: () => void
}) {
  const controller = useMusicController()
  const loadError = useMusicLoadError()
  const booth = useDjBooth()
  const [webgl, setWebgl] = useState(false)
  useEffect(() => setWebgl(supportsWebGL()), [])

  return (
    <div className="flex flex-col gap-6 pt-1">
      {booth && (
        <div className="flex items-center gap-3 rounded-mw-lg bg-mw-surface-2 p-4">
          <span className="grid size-12 shrink-0 place-items-center rounded-full bg-mw-blue-tint text-mw-blue">
            <Headphones className="size-5" strokeWidth={2.1} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[16px] leading-6 font-semibold text-mw-text-1">
              {booth.djName} is on the decks
            </p>
            <p className="truncate text-[13px] leading-5 text-mw-text-3">
              {booth.live
                ? booth.nowPlaying
                  ? `Live: ${booth.nowPlaying.title}`
                  : "Live set. Room music steps aside."
                : "Getting the next track ready"}
            </p>
          </div>
          {booth.live && (
            <span className="shrink-0 rounded-full bg-mw-red px-2 py-0.5 text-[11px] font-bold tracking-wide text-white uppercase">
              Live
            </span>
          )}
        </div>
      )}

      {controller ? (
        // The library pads itself for a side panel; pull it back to the
        // sheet's gutter.
        <div className="-mx-4 flex flex-col [&_nav_button]:h-10 [&_nav_button]:text-[14px] [&_nav>div]:bg-mw-surface-2">
          <MusicLibrary controller={controller} loadError={loadError} />
        </div>
      ) : (
        <div className="flex items-center gap-3 rounded-mw-lg bg-mw-surface-2 p-4">
          <Music2 className="size-5 text-mw-text-3" />
          <p className="text-[14px] text-mw-text-2">Music is loading…</p>
        </div>
      )}

      {webgl && (
        <SheetSection title="DJ booth">
          <SheetRow
            icon={<Disc3 />}
            label="Mix live in the 3D lounge"
            detail="Two decks, a mixer and fog. Everyone hears your set."
            trailing={
              <ChevronRight className="size-5 shrink-0 text-mw-text-4" />
            }
            onClick={() => {
              onOpenLounge?.()
              lounge.open()
            }}
          />
        </SheetSection>
      )}
    </div>
  )
}
