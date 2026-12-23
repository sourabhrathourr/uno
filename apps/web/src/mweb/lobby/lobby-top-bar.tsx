import { MessageCircle, Mic, MicOff, MoreHorizontal, Music2 } from "lucide-react"

import { cn } from "@workspace/ui/lib/utils"

import { IconButton, IconButtonGroup, SoundIconButton, TopBar } from "../ui"
import type { TableSheetTab } from "../sheet"
import type { RoomVoiceController } from "@/lib/use-room-voice"
import { unlockRoomMusic, useMusicNeedsTap } from "@/components/music-player"
import { useMusicController } from "@/lib/room-music"

/**
 * Lobby top bar: chat and mic as two round buttons on the left; sound,
 * music and the More menu share one pill on the right. Chat, Music and More
 * open the shared room sheet on that tab (the same sheet as the table).
 */
export function LobbyTopBar({
  voice,
  unread,
  onOpenSheet,
}: {
  voice: RoomVoiceController
  unread: number
  onOpenSheet: (tab: TableSheetTab) => void
}) {
  const micOn = Boolean(voice.enabled && !voice.muted)
  // Same wording as the desktop header's VoiceToggleButton.
  const micLabel = voice.error
    ? voice.error
    : !voice.enabled
      ? "Join voice"
      : voice.muted
        ? "Unmute mic"
        : "Mute mic"

  return (
    <TopBar
      left={
        <>
          <span className="relative">
            <IconButton
              aria-label={
                unread > 0
                  ? `Open chat, ${unread} unread message${unread === 1 ? "" : "s"}`
                  : "Open chat"
              }
              onClick={() => onOpenSheet("chat")}
            >
              <MessageCircle strokeWidth={2.1} />
            </IconButton>
            {unread > 0 && (
              <span
                aria-hidden
                className="pointer-events-none absolute -top-0.5 -right-0.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-mw-red px-1 text-[11px] leading-none font-bold text-white tabular-nums shadow-[0_0_0_2px_var(--mw-bg)]"
              >
                {Math.min(unread, 99)}
              </span>
            )}
          </span>
          <IconButton
            aria-label={micLabel}
            title={micLabel}
            active={micOn}
            disabled={voice.connecting}
            onClick={voice.toggle}
            className={cn(voice.error && !micOn && "text-mw-danger")}
          >
            {micOn ? <Mic strokeWidth={2.1} /> : <MicOff strokeWidth={2.1} />}
          </IconButton>
        </>
      }
      right={
        <IconButtonGroup label="Sound, music and more">
          <SoundIconButton />
          <MusicIconButton onOpen={() => onOpenSheet("music")} />
          <IconButton
            aria-label="More: how to play, 3D lounge"
            onClick={() => onOpenSheet("more")}
          >
            <MoreHorizontal strokeWidth={2.1} />
          </IconButton>
        </IconButtonGroup>
      }
    />
  )
}

/**
 * Same look and behaviour as the table's music button: equaliser bars while a
 * song plays, a dot while the browser still needs a tap to allow sound.
 */
function MusicIconButton({ onOpen }: { onOpen: () => void }) {
  const controller = useMusicController()
  const needsTap = useMusicNeedsTap()
  const playing = controller?.snapshot?.status === "playing"

  return (
    <IconButton
      aria-label={
        needsTap
          ? "Music: tap to hear the room's music"
          : playing
            ? `Music: ${controller.snapshot?.nowPlaying?.title ?? "playing"}`
            : "Music"
      }
      badge={needsTap}
      onClick={() => {
        if (needsTap) unlockRoomMusic()
        onOpen()
      }}
    >
      {playing && !needsTap ? (
        <span aria-hidden className="flex h-4 items-end gap-[3px]">
          {[0, 180, 360].map((delay) => (
            <span
              key={delay}
              data-mw-motion
              className="h-full w-[3px] origin-bottom rounded-full bg-current motion-safe:animate-[mw-eq_900ms_ease-in-out_infinite_alternate]"
              style={{ animationDelay: `${delay}ms` }}
            />
          ))}
          <style>{`@keyframes mw-eq{0%{transform:scaleY(.3)}100%{transform:scaleY(1)}}`}</style>
        </span>
      ) : (
        <Music2 strokeWidth={2.1} />
      )}
    </IconButton>
  )
}
