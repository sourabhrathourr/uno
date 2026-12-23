import { AudioLines, Check, Mic, MicOff, Square } from "lucide-react"

import { cn } from "@workspace/ui/lib/utils"
import { PlayerFace } from "../avatars"
import { PillButton } from "../ui"
import { SheetSection } from "./sheet-section"
import type { Player } from "@workspace/game"
import type { RoomVoiceController } from "@/lib/use-room-voice"
import { FILTER_ICONS } from "@/components/voice-filter-picker"
import { VOICE_FILTERS, getVoiceFilter } from "@/lib/voice-filter-presets"
import { useVoiceFilterPreview } from "@/lib/use-voice-filter-preview"

/**
 * Voice tab: your mic, who is talking, and the voice filters (with the
 * private test clip) that used to live behind a separate header button.
 */
export function VoicePanel({
  voice,
  players,
  selfPlayerId,
  fallbackAvatarFor,
}: {
  voice: RoomVoiceController
  players: Array<Player>
  selfPlayerId: string
  fallbackAvatarFor?: (playerId: string) => string | undefined
}) {
  const micOn = Boolean(voice.enabled && !voice.muted)
  const active = getVoiceFilter(voice.filter)
  const preview = useVoiceFilterPreview(voice.filter, micOn)
  const previewBusy =
    preview.status === "permission" || preview.status === "recording"
  const hasSample = preview.status === "ready" || preview.status === "playing"

  const micLabel = voice.connecting
    ? "Connecting…"
    : micOn
      ? "Mute mic"
      : !voice.enabled
        ? active.id === "normal"
          ? "Join voice"
          : `Join as ${active.name}`
        : "Unmute mic"

  return (
    <div className="flex flex-col gap-6 pt-1">
      <div className="flex items-center gap-4 rounded-mw-lg bg-mw-surface-2 p-4">
        <span
          className={cn(
            "grid size-12 shrink-0 place-items-center rounded-full",
            micOn
              ? "bg-mw-selected text-mw-on-selected"
              : "bg-mw-surface-3 text-mw-text-2"
          )}
        >
          {micOn ? (
            <Mic className="size-5" strokeWidth={2.2} />
          ) : (
            <MicOff className="size-5" strokeWidth={2.2} />
          )}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[16px] leading-6 font-semibold text-mw-text-1">
            {micOn
              ? voice.speaking
                ? "You're talking"
                : "Your mic is on"
              : voice.enabled
                ? "You're muted"
                : "You're not in voice"}
          </p>
          <p className="text-[13px] leading-5 text-mw-text-3">
            {active.id === "normal"
              ? "Your own voice"
              : `Sounding like ${active.name}`}
          </p>
        </div>
        <PillButton
          size="md"
          variant={micOn ? "secondary" : "primary"}
          loading={voice.connecting}
          onClick={() => {
            preview.cancel()
            voice.toggle()
          }}
          className="px-4"
        >
          {micLabel}
        </PillButton>
      </div>
      {voice.error && (
        <p role="alert" className="-mt-3 text-[13px] leading-5 text-mw-danger">
          {voice.error}
        </p>
      )}

      <SheetSection title="At the table">
        <ul className="flex flex-col">
          {players.map((player) => {
            const isSelf = player.id === selfPlayerId
            const state = isSelf
              ? {
                  enabled: voice.enabled,
                  muted: voice.muted,
                  speaking: voice.speaking,
                }
              : voice.voiceStates[player.id]
            const inVoice = Boolean(state?.enabled)
            const live = inVoice && !state?.muted
            const speaking = live && Boolean(state?.speaking)
            return (
              <li
                key={player.id}
                className="flex min-h-14 items-center gap-3 border-b border-mw-hairline py-2 last:border-b-0"
              >
                <span
                  className={cn(
                    "rounded-full p-0.5 transition-[box-shadow] duration-(--mw-dur-base)",
                    speaking
                      ? "shadow-[0_0_0_2px_var(--mw-green)]"
                      : "shadow-[0_0_0_2px_transparent]"
                  )}
                >
                  <PlayerFace
                    player={player}
                    size={40}
                    alt=""
                    fallbackSrc={fallbackAvatarFor?.(player.id)}
                  />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] leading-5 font-medium text-mw-text-1">
                    {player.name}
                    {isSelf && <span className="text-mw-text-3"> · You</span>}
                  </span>
                  <span
                    className={cn(
                      "block text-[13px] leading-5",
                      speaking ? "text-mw-green" : "text-mw-text-3"
                    )}
                  >
                    {speaking
                      ? "Speaking"
                      : live
                        ? "Mic on"
                        : inVoice
                          ? "Muted"
                          : "Not in voice"}
                  </span>
                </span>
                <span
                  aria-hidden
                  className={cn(
                    "grid size-8 place-items-center rounded-full",
                    live ? "text-mw-text-1" : "text-mw-text-4"
                  )}
                >
                  {live ? (
                    <Mic className="size-4" strokeWidth={2.2} />
                  ) : (
                    <MicOff className="size-4" strokeWidth={2.2} />
                  )}
                </span>
              </li>
            )
          })}
        </ul>
      </SheetSection>

      <SheetSection
        title="Voice filter"
        hint={
          micOn
            ? "Live now. The table hears this voice."
            : "Ready for when your mic is on."
        }
      >
        <div
          role="group"
          aria-label="Choose a voice"
          className="grid grid-cols-4 gap-2 min-[400px]:grid-cols-5"
        >
          {VOICE_FILTERS.map((preset) => {
            const Icon = FILTER_ICONS[preset.id]
            const selected = voice.filter === preset.id
            return (
              <button
                key={preset.id}
                type="button"
                aria-pressed={selected}
                aria-label={`${preset.name}: ${preset.detail}`}
                disabled={Boolean(voice.filterError) && preset.id !== "normal"}
                onClick={() => voice.setFilter(preset.id)}
                className={cn(
                  "relative flex min-h-[72px] min-w-0 touch-manipulation flex-col items-center justify-center gap-1.5 rounded-mw-md px-1 transition-[background-color,color,transform] duration-(--mw-dur-fast) ease-(--mw-ease-out) outline-none focus-visible:ring-2 focus-visible:ring-white/30 active:scale-[0.96] disabled:opacity-40",
                  selected
                    ? "bg-mw-selected text-mw-on-selected"
                    : "bg-mw-surface-2 text-mw-text-2"
                )}
              >
                {selected && (
                  <Check
                    aria-hidden
                    className="absolute top-1.5 right-1.5 size-3"
                    strokeWidth={3}
                  />
                )}
                <Icon className="size-5" strokeWidth={1.9} />
                <span className="max-w-full truncate text-[12px] font-semibold">
                  {preset.name}
                </span>
              </button>
            )
          })}
        </div>
        <div className="mt-3 flex items-center gap-3 rounded-mw-md bg-mw-surface-2 p-3">
          <div className="min-w-0 flex-1">
            <p className="text-[14px] leading-5 font-medium text-mw-text-1">
              Private test
            </p>
            <p className="text-[12px] leading-4 text-mw-text-3">
              {micOn
                ? "Mute your mic to test without the table hearing."
                : previewBusy
                  ? preview.status === "permission"
                    ? "Allow your mic. The clip stays on this phone."
                    : "Say something for 3 seconds."
                  : hasSample
                    ? "Same clip, new voice. Pick a filter and play."
                    : "Record 3 seconds. Only you hear it."}
            </p>
          </div>
          <PillButton
            size="md"
            variant="secondary"
            disabled={micOn || voice.connecting}
            onClick={() => {
              if (previewBusy || preview.status === "playing") preview.cancel()
              else if (hasSample) void preview.play()
              else void preview.record()
            }}
            leading={
              previewBusy || preview.status === "playing" ? (
                <Square className="size-3.5" />
              ) : (
                <AudioLines />
              )
            }
            className="px-4"
          >
            {previewBusy
              ? "Stop"
              : preview.status === "playing"
                ? "Stop"
                : hasSample
                  ? "Play"
                  : "Record"}
          </PillButton>
        </div>
        {hasSample && !micOn && (
          <PillButton
            size="md"
            variant="secondary"
            onClick={() => void preview.record()}
            leading={<Mic />}
            className="mt-3 self-start px-4"
          >
            Record again
          </PillButton>
        )}
        <p role="status" aria-live="polite" className="sr-only">
          {preview.status === "recording"
            ? "Recording"
            : preview.status === "playing"
              ? "Playing your test"
              : ""}
        </p>
        {preview.error && (
          <p role="alert" className="mt-2 text-[13px] text-mw-danger">
            {preview.error}
          </p>
        )}
        {voice.filterError && (
          <p role="alert" className="mt-2 text-[13px] text-mw-yellow">
            {voice.filterError}
          </p>
        )}
      </SheetSection>
    </div>
  )
}
