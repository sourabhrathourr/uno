import { useId } from "react"
import {
  MessageCircle,
  Mic,
  Music2,
  PanelRightClose,
  PanelRightOpen,
} from "lucide-react"

import { cn } from "@workspace/ui/lib/utils"
import { VoicePanel } from "../sheet/voice-panel"
import { MusicSheetPanel } from "../sheet/music-panel"
import type { TableSheetTab } from "../sheet/table-sheet"
import type { Player } from "@workspace/game"
import type { ReactNode } from "react"
import type { RoomVoiceController } from "@/lib/use-room-voice"

export type TableSidePanelProps = {
  tab: TableSheetTab
  onTabChange: (tab: TableSheetTab) => void
  /** Folded to a slim rail of round buttons. */
  collapsed: boolean
  onCollapsedChange: (collapsed: boolean) => void
  /** Narrow windows: the open panel floats over the table instead. */
  floating?: boolean
  chatUnread?: number
  chatMentioned?: boolean
  /** Chat tab body: the message list. Scrolls itself. */
  chat: ReactNode
  /** Chat tab footer: quick emoji, quick phrases and the composer. */
  chatFooter?: ReactNode
  /** Without it there is no Voice tab (a room before voice is wired). */
  voice?: RoomVoiceController
  players: Array<Player>
  selfPlayerId: string
  fallbackAvatarFor?: (playerId: string) => string | undefined
  className?: string
}

const TITLES: Record<TableSheetTab, string> = {
  chat: "Chat",
  voice: "Voice",
  music: "Music",
  more: "More",
}

/**
 * The desktop twin of the phone's table sheet: Chat · Voice · Music in the
 * side column, always there instead of rising from the bottom. Folds to a
 * rail of round buttons when you want the table wider.
 */
export function TableSidePanel({
  tab,
  onTabChange,
  collapsed,
  onCollapsedChange,
  floating = false,
  chatUnread = 0,
  chatMentioned = false,
  chat,
  chatFooter,
  voice,
  players,
  selfPlayerId,
  fallbackAvatarFor,
  className,
}: TableSidePanelProps) {
  const baseId = useId()
  const tabId = (id: string) => `${baseId}-tab-${id}`
  const anyoneSpeaking = Boolean(
    voice &&
    players.some((player) => {
      if (player.id === selfPlayerId) return false
      const state = voice.voiceStates[player.id]
      return Boolean(state?.speaking && state.enabled && !state.muted)
    })
  )
  const chatBadge: number | boolean | undefined =
    tab !== "chat" && chatUnread > 0
      ? Math.min(chatUnread, 99)
      : chatMentioned
        ? true
        : undefined

  const tabs: Array<{
    id: TableSheetTab
    label: string
    icon: ReactNode
    badge?: number | boolean
  }> = [
    { id: "chat", label: "Chat", icon: <MessageCircle />, badge: chatBadge },
    ...(voice
      ? [
          {
            id: "voice" as const,
            label: "Voice",
            icon: <Mic />,
            badge: anyoneSpeaking || undefined,
          },
        ]
      : []),
    { id: "music", label: "Music", icon: <Music2 /> },
  ]
  const activeTab = tabs.some((item) => item.id === tab) ? tab : "chat"

  if (collapsed) {
    return (
      <aside
        aria-label="Chat, voice and music"
        className={cn(
          "flex w-[60px] shrink-0 flex-col items-center gap-2 rounded-mw-xl bg-mw-surface-1 py-2.5 font-mw ring-1 ring-mw-hairline",
          className
        )}
      >
        {tabs.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => {
              onTabChange(item.id)
              onCollapsedChange(false)
            }}
            aria-label={
              item.id === "chat" && chatUnread > 0
                ? `Open chat, ${chatUnread} unread message${chatUnread === 1 ? "" : "s"}`
                : `Open ${item.label.toLowerCase()}`
            }
            title={item.label}
            className="relative grid size-11 place-items-center rounded-full bg-mw-surface-2 text-mw-text-1 transition-[background-color,transform] duration-(--mw-dur-fast) outline-none hover:bg-mw-surface-3 focus-visible:ring-2 focus-visible:ring-white/30 active:scale-[0.96] [&_svg]:size-5"
          >
            {item.icon}
            <Badge value={item.badge} floating />
          </button>
        ))}
        <span aria-hidden className="mt-auto" />
        <button
          type="button"
          onClick={() => onCollapsedChange(false)}
          aria-label="Show the side panel"
          title="Show the side panel"
          className="grid size-11 place-items-center rounded-full text-mw-text-3 transition-colors outline-none hover:bg-mw-surface-2 hover:text-mw-text-1 focus-visible:ring-2 focus-visible:ring-white/30 [&_svg]:size-5"
        >
          <PanelRightOpen strokeWidth={2} />
        </button>
      </aside>
    )
  }

  return (
    <aside
      data-music-anchor
      aria-label="Chat, voice and music"
      className={cn(
        "flex min-h-0 flex-col overflow-hidden rounded-mw-xl bg-mw-surface-1 font-mw text-mw-text-1 ring-1 ring-mw-hairline",
        floating && "shadow-mw-pop",
        className
      )}
    >
      <div className="flex shrink-0 items-center justify-between gap-3 pt-4 pr-3 pb-3 pl-5">
        <h2 className="min-w-0 truncate text-[24px] leading-8 font-extrabold tracking-[-0.02em]">
          {TITLES[activeTab]}
        </h2>
        <button
          type="button"
          onClick={() => onCollapsedChange(true)}
          aria-label="Hide the side panel"
          title="Hide the side panel"
          className="grid size-9 shrink-0 place-items-center rounded-full text-mw-text-3 transition-colors outline-none hover:bg-mw-surface-2 hover:text-mw-text-1 focus-visible:ring-2 focus-visible:ring-white/30 [&_svg]:size-[18px]"
        >
          <PanelRightClose strokeWidth={2} />
        </button>
      </div>

      {tabs.length > 1 && (
        <div
          role="tablist"
          aria-orientation="horizontal"
          className="mx-4 mb-3 flex shrink-0 gap-1 rounded-full bg-mw-surface-2 p-1"
        >
          {tabs.map((item) => {
            const selected = item.id === activeTab
            return (
              <button
                key={item.id}
                id={tabId(item.id)}
                type="button"
                role="tab"
                aria-selected={selected}
                aria-controls={`${baseId}-panel`}
                tabIndex={selected ? 0 : -1}
                onClick={() => onTabChange(item.id)}
                onKeyDown={(event) => {
                  if (event.key !== "ArrowRight" && event.key !== "ArrowLeft")
                    return
                  const index = tabs.findIndex(
                    (candidate) => candidate.id === item.id
                  )
                  const step = event.key === "ArrowRight" ? 1 : -1
                  const next = tabs[(index + step + tabs.length) % tabs.length]
                  onTabChange(next.id)
                  document.getElementById(tabId(next.id))?.focus()
                }}
                className={cn(
                  "relative flex h-9 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-full px-3 text-[14px] font-bold transition-[background-color,color] duration-(--mw-dur-base) ease-(--mw-ease-out) outline-none focus-visible:ring-2 focus-visible:ring-white/30",
                  selected
                    ? "bg-mw-surface-3 text-mw-text-1 shadow-[0_1px_0_rgb(255_255_255/0.06)_inset]"
                    : "text-mw-text-3 hover:text-mw-text-2"
                )}
              >
                <span className="truncate">{item.label}</span>
                <Badge value={item.badge} />
              </button>
            )
          })}
        </div>
      )}

      <div
        id={`${baseId}-panel`}
        role={tabs.length > 1 ? "tabpanel" : undefined}
        aria-labelledby={tabs.length > 1 ? tabId(activeTab) : undefined}
        className={cn(
          "uno-scrollbar min-h-0 flex-1 overscroll-contain px-4",
          activeTab === "chat"
            ? "flex flex-col overflow-hidden"
            : "overflow-y-auto pb-5"
        )}
      >
        {activeTab === "chat" && chat}
        {activeTab === "voice" && voice && (
          <VoicePanel
            voice={voice}
            players={players}
            selfPlayerId={selfPlayerId}
            fallbackAvatarFor={fallbackAvatarFor}
          />
        )}
        {activeTab === "music" && <MusicSheetPanel />}
      </div>

      {activeTab === "chat" && chatFooter && (
        <div className="shrink-0 border-t border-mw-hairline px-4 pt-3 pb-4">
          {chatFooter}
        </div>
      )}
    </aside>
  )
}

function Badge({
  value,
  floating = false,
}: {
  value?: number | boolean
  floating?: boolean
}) {
  if (value === undefined || value === false) return null
  const count = typeof value === "number"
  return (
    <span
      aria-hidden
      className={cn(
        count
          ? "grid h-[18px] min-w-[18px] place-items-center rounded-full bg-mw-red px-1 text-[11px] leading-none font-bold text-white tabular-nums"
          : "size-2 rounded-full bg-mw-red",
        floating &&
          (count
            ? "absolute -top-0.5 -right-0.5 shadow-[0_0_0_2px_var(--mw-surface-1)]"
            : "absolute top-1.5 right-1.5")
      )}
    >
      {count ? value : null}
    </span>
  )
}
