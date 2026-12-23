import { useEffect, useState } from "react"
import { useWebHaptics } from "web-haptics/react"

import { TableMorePanel } from "../sheet"
import { PillButton, Toast } from "../ui"
import { LobbyCode } from "./lobby-code"
import { LobbySeatGrid } from "./lobby-seat-grid"
import { lobbyHelperText, summarizeLobby } from "./lobby-state"
import { LobbyTopBar } from "./lobby-top-bar"
import type { ReactNode } from "react"
import type { Player, RoomSnapshot } from "@workspace/game"
import type { TableSheetTab } from "../sheet"
import type { ChatSheetControl } from "../table"
import type { RoomVoiceController } from "@/lib/use-room-voice"
import { HowToPlayGuide } from "@/components/how-to-play-dialog"
import { useMusicPanel } from "@/lib/room-music"
import { saveActiveRoomCode } from "@/lib/session"

export type MobileLobbyProps = {
  room: RoomSnapshot | null
  player: Player
  roomCode: string
  connected: boolean
  error: string | null
  isHost: boolean
  currentPlayerReady: boolean
  onReady: (ready: boolean) => void
  onStart: () => void
  onCopyInvite: () => Promise<void>
  voice: RoomVoiceController
  /**
   * The shared room sheet (Chat · Voice · Music · More), the same one the
   * table uses. The room renders it because the chat state lives there.
   */
  renderChatSheet: (control: ChatSheetControl) => ReactNode
  /** Desktop's per-room animal image, for players without a synced avatar. */
  fallbackAvatarFor?: (playerId: string) => string | undefined
}

/**
 * The waiting room on phones (≤680px): top bar, table code, seats, one main
 * action, a helper line and a red Leave pill. State, sockets and rules are the
 * room page's; this only lays them out.
 */
export function MobileLobby({
  room,
  player,
  roomCode,
  connected,
  error,
  isHost,
  currentPlayerReady,
  onReady,
  onStart,
  onCopyInvite,
  voice,
  renderChatSheet,
  fallbackAvatarFor,
}: MobileLobbyProps) {
  const haptic = useWebHaptics()
  const [sheetOpen, setSheetOpen] = useState(false)
  const [sheetTab, setSheetTab] = useState<TableSheetTab>("chat")
  const [unread, setUnread] = useState(0)
  const [howToOpen, setHowToOpen] = useState(false)

  function openSheet(tab: TableSheetTab) {
    setSheetTab(tab)
    setSheetOpen(true)
  }

  // Anything else that opens the old music panel (the lounge HUD, a DJ
  // shortcut) lands in the sheet's Music tab, as on the table.
  const musicPanel = useMusicPanel()
  useEffect(() => {
    if (!musicPanel.open) return
    musicPanel.setOpen(false)
    openSheet("music")
  }, [musicPanel.open])

  const summary = summarizeLobby(room, player.id, isHost)
  const helper = lobbyHelperText(summary, { isHost })
  const visibleError = error ?? voice.error

  function leave() {
    // There is no server-side "leave": like closing the tab, the seat shows
    // as Away and the invite link brings you back to it.
    haptic.trigger("light")
    saveActiveRoomCode("")
    window.location.assign("/")
  }

  return (
    <main className="relative flex h-dvh flex-col overflow-hidden bg-mw-bg text-mw-text-1 antialiased">
      <LobbyTopBar voice={voice} unread={unread} onOpenSheet={openSheet} />

      {/* One column: code, seats, the main pill, then Leave. The extra
          bottom padding centres it on the whole screen, not just the space
          under the top bar. Short screens tighten and scroll, never squeeze. */}
      <div className="flex min-h-0 flex-1 flex-col overflow-x-hidden overflow-y-auto overscroll-contain pr-[calc(var(--mw-safe-right)+var(--mw-gutter))] pl-[calc(var(--mw-safe-left)+var(--mw-gutter))]">
        <div className="my-auto flex flex-col items-center pt-2 pb-[calc(var(--mw-safe-bottom)+56px)] [@media(max-height:720px)]:pb-[calc(var(--mw-safe-bottom)+16px)]">
          <LobbyCode
            roomCode={roomCode}
            connected={connected}
            onCopyInvite={onCopyInvite}
          />

          {/* The grid runs a little wider than the page gutter, so four
              64px seats get even, roomy columns at 360 and 390. */}
          <div className="mt-7 w-[calc(100%+16px)] max-w-[368px] [@media(max-height:720px)]:mt-6">
            <LobbySeatGrid
              players={summary.players}
              maxPlayers={summary.maxPlayers}
              hostPlayerId={room?.hostPlayerId ?? null}
              selfPlayerId={player.id}
              voteKickedIds={summary.voteKickedIds}
              voiceStates={voice.voiceStates}
              fallbackAvatarFor={fallbackAvatarFor}
            />
          </div>

          <div
            data-mw-motion=""
            className="mt-8 flex animate-[mw-rise-in_var(--mw-dur-slow)_var(--mw-ease-out)_both] flex-col items-center [animation-delay:120ms] [@media(max-height:720px)]:mt-8"
          >
            {isHost ? (
              <PillButton
                // Not startable yet: a quiet dark pill, not a greyed light one.
                variant={summary.canStart ? "primary" : "secondary"}
                disabled={!summary.canStart}
                onClick={onStart}
                className="w-[210px] border-transparent disabled:text-mw-text-3 disabled:opacity-100"
              >
                Start game
              </PillButton>
            ) : summary.selfVoteKicked ? null : currentPlayerReady ? (
              <PillButton
                variant="secondary"
                onClick={() => onReady(false)}
                className="w-[210px] border-transparent"
              >
                Not ready
              </PillButton>
            ) : (
              <PillButton onClick={() => onReady(true)} className="w-[210px]">
                I'm ready
              </PillButton>
            )}

            {/* Fixed-height gap above Leave; the rare helper line sits in it,
                so Leave never jumps. */}
            <div className="flex h-16 w-full max-w-[296px] justify-center pt-3 [@media(max-height:720px)]:h-12">
              {helper && (
                <p
                  aria-live="polite"
                  className="text-center text-[13px] leading-[18px] text-pretty text-mw-text-3"
                >
                  {helper}
                </p>
              )}
            </div>

            <PillButton
              variant="destructive"
              size="md"
              onClick={leave}
              className="w-[128px]"
            >
              Leave
            </PillButton>
          </div>
        </div>
      </div>

      {renderChatSheet({
        open: sheetOpen,
        onOpenChange: setSheetOpen,
        tab: sheetTab,
        onTabChange: setSheetTab,
        onUnreadChange: setUnread,
        more: (
          <TableMorePanel
            onClose={() => setSheetOpen(false)}
            onHowToPlay={() => setHowToOpen(true)}
          />
        ),
      })}
      <HowToPlayGuide open={howToOpen} onOpenChange={setHowToOpen} />
      <Toast message={visibleError} />
    </main>
  )
}
