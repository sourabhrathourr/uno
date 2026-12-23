import { Link } from "@tanstack/react-router"
import { ArrowRight, Check, ChevronLeft } from "lucide-react"
import { useEffect, useId, useRef, useState } from "react"
import { useWebHaptics } from "web-haptics/react"

import {
  PlayerFace,
  getSavedAvatarGender,
  getSavedAvatarId,
  pickRandomAvatar,
  saveAvatarGender,
  saveAvatarId,
} from "../avatars"
import { AvatarShuffle, FormError, GenderChoice, NamePill } from "../identity"
import { PillButton, SoundIconButton, TopBar } from "../ui"
import type { MwebAvatarGender } from "../avatars"
import type { RoomSnapshot } from "@workspace/game"

const MAX_FACES = 5

/**
 * Mobile version of the invite screen at /room/$code before you have a seat.
 * Same props and callbacks as the desktop InviteJoinScreen; adds your face
 * (Male / Female + shuffle), saved before `onJoin` so the join carries it.
 */
export function MwebInviteJoin({
  roomCode,
  room,
  playerName,
  loadingPreview,
  joining,
  error,
  onPlayerName,
  onJoin,
  onCopyInvite,
}: {
  roomCode: string
  room: RoomSnapshot | null
  playerName: string
  loadingPreview: boolean
  joining: boolean
  error: string | null
  onPlayerName: (name: string) => void
  onJoin: () => void
  onCopyInvite: () => Promise<void>
  /** Unused since round 2 (players without an avatar get a 3D face from their id). */
  avatarFallbacks?: Map<string, string>
}) {
  const [gender, setGender] = useState<MwebAvatarGender | null>(null)
  const [avatarId, setAvatarId] = useState<string | null>(null)
  const [localError, setLocalError] = useState<{
    field: "name" | "gender"
    message: string
  } | null>(null)
  const nameRef = useRef<HTMLInputElement>(null)
  const errorId = useId()

  useEffect(() => {
    const savedGender = getSavedAvatarGender()
    if (!savedGender) return
    setGender(savedGender)
    setAvatarId(pickRandomAvatar(savedGender, [getSavedAvatarId()]))
  }, [])

  // Avoid the faces already at the table when picking yours.
  const takenIds = room?.players.map((player) => player.avatarId) ?? []

  function chooseGender(next: MwebAvatarGender) {
    setGender(next)
    if (localError?.field === "gender") setLocalError(null)
    if (next !== gender)
      setAvatarId(pickRandomAvatar(next, [avatarId, ...takenIds]))
  }

  function join() {
    if (!playerName.trim()) {
      setLocalError({
        field: "name",
        message: "Enter a name to join this room.",
      })
      nameRef.current?.focus()
      return
    }
    if (!gender) {
      setLocalError({
        field: "gender",
        message: "Pick Male or Female for your face.",
      })
      return
    }
    setLocalError(null)
    saveAvatarGender(gender)
    const finalId = avatarId ?? pickRandomAvatar(gender, takenIds)
    saveAvatarId(finalId)
    onJoin()
  }

  const players = room?.players ?? []
  const host = players.find((player) => player.id === room?.hostPlayerId)
  const shownFaces = players.slice(0, MAX_FACES)
  const extraFaces = players.length - shownFaces.length
  const closed = !loadingPreview && !room
  const tableLine = loadingPreview
    ? "Checking the table…"
    : !room
      ? null
      : room.status === "lobby"
        ? host
          ? `${host.name} is hosting`
          : "Seats are open"
        : "A match is in progress"
  const seatsLine = room
    ? `${players.length} of ${room.houseRules.maxPlayers} seats taken`
    : null
  const message = localError?.message ?? error

  return (
    <main className="flex min-h-dvh flex-col overflow-x-hidden bg-mw-bg font-mw text-mw-text-1 antialiased">
      <TopBar
        left={
          <Link
            to="/"
            aria-label="Back to start"
            className="relative inline-grid size-(--mw-icon-button) shrink-0 touch-manipulation place-items-center rounded-full bg-mw-surface-2 text-mw-text-1 transition-[background-color,transform] duration-(--mw-dur-fast) outline-none focus-visible:ring-[3px] focus-visible:ring-white/30 active:scale-[0.94] active:bg-mw-surface-3"
          >
            <ChevronLeft className="size-5 -translate-x-px" strokeWidth={2.5} />
          </Link>
        }
        right={<SoundIconButton />}
      />

      <div
        data-mw-motion
        className="flex flex-1 animate-[mw-rise-in_var(--mw-dur-slow)_var(--mw-ease-out)_both] flex-col items-center justify-center px-(--mw-gutter-wide) pb-[calc(var(--mw-safe-bottom)+40px)]"
      >
        {/* The table you're invited to */}
        <section
          aria-label="Table"
          className="flex w-full flex-col items-center text-center"
        >
          <p className="text-[16px] leading-5 font-bold text-mw-text-3">
            {closed ? "No open table at" : "Table code"}
          </p>
          <p
            className={
              "mt-2 pl-[0.12em] text-[clamp(48px,15vw,60px)] leading-none font-[900] tracking-[0.12em] tabular-nums " +
              (closed ? "text-mw-text-4" : "text-mw-text-1")
            }
          >
            {roomCode}
          </p>
          {!closed && <CopyInviteChip onCopy={onCopyInvite} />}

          {!closed && (
            <div className="mt-6 flex min-h-10 max-w-full items-center gap-3">
              {loadingPreview ? (
                <div className="flex -space-x-2" aria-hidden>
                  {[0, 1, 2].map((index) => (
                    <span
                      key={index}
                      className="size-9 animate-pulse rounded-full bg-mw-surface-2 motion-reduce:animate-none"
                    />
                  ))}
                </div>
              ) : (
                shownFaces.length > 0 && (
                  <div className="flex shrink-0 -space-x-2">
                    {shownFaces.map((player) => (
                      <PlayerFace
                        key={player.id}
                        player={player}
                        size={40}
                        alt={player.name}
                      />
                    ))}
                    {extraFaces > 0 && (
                      <span className="relative ml-1 grid size-9 place-items-center self-center rounded-full bg-mw-surface-2 text-[13px] font-bold text-mw-text-2">
                        +{extraFaces}
                      </span>
                    )}
                  </div>
                )
              )}
              <div className="min-w-0 text-left">
                <p className="truncate text-[16px] leading-5 font-bold text-mw-text-1">
                  {tableLine}
                </p>
                {seatsLine && (
                  <p className="mt-0.5 text-[14px] leading-[18px] font-medium text-mw-text-3">
                    {seatsLine}
                  </p>
                )}
              </div>
            </div>
          )}
        </section>

        {closed ? (
          <div className="mt-8 flex w-full flex-col items-center gap-5">
            <p
              role="alert"
              className="max-w-[320px] text-center text-[16px] leading-6 font-medium text-pretty text-mw-text-2"
            >
              {error ?? "This table isn’t open."} Check the code with your
              friend, or start your own table.
            </p>
            <Link
              to="/"
              className="inline-flex h-(--mw-pill-height) w-full touch-manipulation items-center justify-center rounded-full bg-mw-primary text-[17px] font-[800] text-mw-on-primary transition-[background-color,transform] duration-(--mw-dur-fast) outline-none focus-visible:ring-[3px] focus-visible:ring-white/30 active:scale-[0.97] active:bg-mw-primary-press"
            >
              Start a new table
            </Link>
          </div>
        ) : (
          <>
            <div className="mt-9">
              <AvatarShuffle
                avatarId={avatarId}
                name={playerName}
                size={112}
                onShuffle={() =>
                  gender &&
                  setAvatarId(pickRandomAvatar(gender, [avatarId, ...takenIds]))
                }
              />
            </div>
            <GenderChoice
              value={gender}
              onChange={chooseGender}
              invalid={localError?.field === "gender"}
              className="mt-3 w-[208px]"
            />

            <form
              noValidate
              className="mt-7 flex w-full flex-col gap-3"
              onSubmit={(event) => {
                event.preventDefault()
                join()
              }}
            >
              <label htmlFor="mw-invite-name" className="sr-only">
                Your name
              </label>
              <NamePill
                id="mw-invite-name"
                ref={nameRef}
                value={playerName}
                placeholder="Your name"
                invalid={localError?.field === "name"}
                aria-describedby={message ? errorId : undefined}
                onChange={(event) => {
                  onPlayerName(event.target.value)
                  if (localError?.field === "name") setLocalError(null)
                }}
              />
              <PillButton
                type="submit"
                block
                loading={joining}
                disabled={loadingPreview}
                trailing={<ArrowRight />}
              >
                Join table
              </PillButton>
              <FormError id={errorId} message={message} />
            </form>
          </>
        )}
      </div>
    </main>
  )
}

function CopyInviteChip({ onCopy }: { onCopy: () => Promise<void> }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle")
  const haptic = useWebHaptics()

  useEffect(() => {
    if (state === "idle") return
    const timer = window.setTimeout(() => setState("idle"), 1600)
    return () => window.clearTimeout(timer)
  }, [state])

  return (
    <button
      type="button"
      aria-live="polite"
      onClick={async () => {
        try {
          await onCopy()
          setState("copied")
          haptic.trigger("success")
        } catch {
          setState("failed")
          haptic.trigger("error")
        }
      }}
      className="relative mt-4 inline-flex h-10 touch-manipulation items-center gap-1.5 rounded-full bg-mw-surface-2 px-5 text-[16px] font-[800] text-mw-text-1 transition-[background-color,transform] duration-(--mw-dur-fast) ease-(--mw-ease-out) outline-none before:absolute before:inset-x-0 before:-inset-y-1 before:content-[''] focus-visible:ring-[3px] focus-visible:ring-white/30 active:scale-[0.97] active:bg-mw-surface-3"
    >
      {state === "copied" && (
        <Check className="size-4 text-mw-green" strokeWidth={3} />
      )}
      {state === "copied"
        ? "Link copied"
        : state === "failed"
          ? "Couldn’t copy. Try again"
          : "Copy invite link"}
    </button>
  )
}
