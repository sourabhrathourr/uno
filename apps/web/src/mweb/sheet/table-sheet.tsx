import { BottomSheet } from "../ui"
import { VoicePanel } from "./voice-panel"
import { MusicSheetPanel } from "./music-panel"
import type { BottomSheetTab } from "../ui"
import type { Player } from "@workspace/game"
import type { ReactNode } from "react"
import type { RoomVoiceController } from "@/lib/use-room-voice"

export type TableSheetTab = "chat" | "voice" | "music" | "more"

export type TableSheetProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  tab: TableSheetTab
  onTabChange: (tab: TableSheetTab) => void
  /** Unread chat messages, shown on the Chat tab while another tab is open. */
  chatUnread?: number
  /** True when someone @-mentioned you (dot on the Chat tab). */
  chatMentioned?: boolean
  /** Chat tab body: the message list. Scrolls itself. */
  chat: ReactNode
  /** Chat tab footer: quick emoji, quick phrases and the composer. */
  chatFooter?: ReactNode
  voice: RoomVoiceController
  players: Array<Player>
  selfPlayerId: string
  /** The room's per-player fallback image (desktop animal avatar). */
  fallbackAvatarFor?: (playerId: string) => string | undefined
  /** Rows for the More tab (sound, guide, lounge...). Omit to hide the tab. */
  more?: ReactNode
}

const TITLES: Record<TableSheetTab, string> = {
  chat: "Chat",
  voice: "Voice",
  music: "Music",
  more: "More",
}

/**
 * The one sheet for everything social and extra at a mobile table:
 * Chat · Voice · Music (· More). Keeps the play screen clean.
 *
 * The chat body and composer are passed in because they live with the room's
 * chat state; voice and music read their own shared controllers.
 */
export function TableSheet({
  open,
  onOpenChange,
  tab,
  onTabChange,
  chatUnread = 0,
  chatMentioned = false,
  chat,
  chatFooter,
  voice,
  players,
  selfPlayerId,
  fallbackAvatarFor,
  more,
}: TableSheetProps) {
  const anyoneSpeaking = players.some((player) => {
    if (player.id === selfPlayerId) return false
    const state = voice.voiceStates[player.id]
    return Boolean(state?.speaking && state.enabled && !state.muted)
  })

  const tabs: Array<BottomSheetTab> = [
    {
      id: "chat",
      label: "Chat",
      badge:
        tab !== "chat" && chatUnread > 0
          ? Math.min(chatUnread, 99)
          : chatMentioned
            ? true
            : undefined,
    },
    { id: "voice", label: "Voice", badge: anyoneSpeaking || undefined },
    { id: "music", label: "Music" },
    ...(more ? [{ id: "more", label: "More" }] : []),
  ]

  return (
    <BottomSheet
      open={open}
      onOpenChange={onOpenChange}
      title={
        <span className="text-[28px] leading-9 font-extrabold tracking-[-0.02em]">
          {TITLES[tab]}
        </span>
      }
      description="Chat, voice and music for this table"
      tabs={tabs}
      activeTab={tab}
      onTabChange={(id) => onTabChange(id as TableSheetTab)}
      height="tall"
      footer={tab === "chat" ? chatFooter : undefined}
      bodyClassName={
        tab === "chat" ? "flex flex-col overflow-hidden pb-0" : undefined
      }
    >
      {tab === "chat" && chat}
      {tab === "voice" && (
        <VoicePanel
          voice={voice}
          players={players}
          selfPlayerId={selfPlayerId}
          fallbackAvatarFor={fallbackAvatarFor}
        />
      )}
      {tab === "music" && (
        <MusicSheetPanel onOpenLounge={() => onOpenChange(false)} />
      )}
      {tab === "more" && more}
    </BottomSheet>
  )
}
