import { Link } from "@tanstack/react-router"
import { ArrowRight, ChevronLeft, Shuffle, UserRound } from "lucide-react"
import { useEffect, useId, useRef, useState } from "react"

import { cn } from "@workspace/ui/lib/utils"

import {
  Avatar,
  getSavedAvatarGender,
  getSavedAvatarId,
  pickRandomAvatar,
  saveAvatarGender,
  saveAvatarId,
} from "../avatars"
import { GenderChoice, NamePill } from "../identity"
import { useHydrated } from "../mobile-web-switch"
import {
  CopyInviteChip,
  DesktopFormError,
  DesktopIconButton,
  DesktopPill,
  DesktopSoundButton,
} from "./desktop-ui"
import { EmptySeat, FaceSeat, RimSlot, rimPosition } from "./desktop-seats"
import type { MwebAvatarGender } from "../avatars"
import type { RoomSnapshot } from "@workspace/game"

const SEAT_FACE = 64
const YOUR_FACE = 96
const RIM = { rx: 38, ry: 38 }

/**
 * Desktop invite screen (/room/$code before you have a seat), in the mobile
 * design language. Left: the table code, copy link, then your name,
 * Male / Female and Join. Right: the round table with everyone already
 * seated and your face waiting in the open seat at the bottom (shuffle on
 * it). Same props and callbacks as the old InviteJoinScreen; your face is
 * saved before `onJoin`, so the join carries it.
 */
export function DesktopInviteJoin({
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

  function shuffle() {
    if (!gender) return
    setAvatarId(pickRandomAvatar(gender, [avatarId, ...takenIds]))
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
    saveAvatarId(avatarId ?? pickRandomAvatar(gender, takenIds))
    onJoin()
  }

  const players = room?.players ?? []
  const host = players.find((player) => player.id === room?.hostPlayerId)
  const closed = !loadingPreview && !room
  const message = localError?.message ?? error

  return (
    <main className="flex min-h-dvh flex-col overflow-hidden bg-mw-bg font-mw text-mw-text-1 antialiased">
      <header className="flex h-[76px] shrink-0 items-center justify-between px-8">
        <Link
          to="/"
          aria-label="Back to start"
          title="Back to start"
          className="relative inline-grid size-(--mw-icon-button) shrink-0 place-items-center rounded-full bg-mw-surface-2 text-mw-text-1 transition-[background-color,transform] duration-(--mw-dur-fast) outline-none focus-visible:ring-[3px] focus-visible:ring-white/30 active:scale-[0.94] [@media(hover:hover)]:hover:bg-mw-surface-3"
        >
          <ChevronLeft className="size-5 -translate-x-px" strokeWidth={2.5} />
        </Link>
        <DesktopSoundButton />
      </header>

      <div className="mx-auto grid w-full max-w-[1200px] flex-1 grid-cols-[minmax(0,440px)_minmax(0,1fr)] items-center gap-x-12 px-12 pb-[76px] max-[1023px]:grid-cols-[minmax(0,380px)_minmax(0,1fr)] max-[1023px]:gap-x-6 max-[1023px]:px-8">
        <section
          aria-label="Table"
          data-mw-motion
          className="min-w-0 animate-[mw-rise-in_var(--mw-dur-slow)_var(--mw-ease-out)_both]"
        >
          <p className="text-[18px] leading-6 font-bold text-mw-text-3">
            {closed ? "No open table at" : "You're invited to"}
          </p>
          <p
            aria-label={roomCode.split("").join(" ")}
            className={cn(
              "mt-3 -ml-[0.04em] text-[80px] leading-[0.9] font-[900] tracking-[0.1em] whitespace-nowrap tabular-nums select-all max-[1023px]:text-[64px]",
              closed ? "text-mw-text-4" : "text-mw-text-1"
            )}
          >
            {roomCode}
          </p>

          {closed ? (
            <div className="mt-8 flex flex-col items-start gap-6">
              <p
                role="alert"
                className="max-w-[380px] text-[17px] leading-[26px] font-medium text-pretty text-mw-text-2"
              >
                {error ?? "This table isn’t open."} Check the code with your
                friend, or start your own table.
              </p>
              <Link
                to="/"
                className="inline-flex h-(--mw-pill-height) w-[240px] items-center justify-center rounded-full bg-mw-primary text-[17px] font-[800] text-mw-on-primary transition-[background-color,transform] duration-(--mw-dur-fast) outline-none focus-visible:ring-[3px] focus-visible:ring-white/30 active:scale-[0.97] [@media(hover:hover)]:hover:bg-mw-primary-press"
              >
                Start a new table
              </Link>
            </div>
          ) : (
            <>
              <CopyInviteChip onCopy={onCopyInvite} className="mt-6" />

              <form
                noValidate
                className="mt-12 flex flex-col"
                onSubmit={(event) => {
                  event.preventDefault()
                  join()
                }}
              >
                <label htmlFor="invite-name" className="sr-only">
                  Your name
                </label>
                <div className="flex gap-2.5">
                  <NamePill
                    id="invite-name"
                    ref={nameRef}
                    value={playerName}
                    placeholder="Your name"
                    autoFocus
                    invalid={localError?.field === "name"}
                    aria-describedby={message ? errorId : undefined}
                    onChange={(event) => {
                      onPlayerName(event.target.value)
                      if (localError?.field === "name") setLocalError(null)
                    }}
                    className="flex-1 px-5 text-left placeholder:text-mw-text-3"
                  />
                  <GenderChoice
                    value={gender}
                    onChange={chooseGender}
                    invalid={localError?.field === "gender"}
                    className="h-(--mw-pill-height) w-[196px] shrink-0 p-[5px] [&>button]:cursor-pointer [&>button[aria-checked=false]]:hover:text-mw-text-1"
                  />
                </div>
                <DesktopPill
                  type="submit"
                  block
                  className="mt-4"
                  loading={joining}
                  disabled={loadingPreview}
                  trailing={<ArrowRight />}
                >
                  Join table
                </DesktopPill>
                <DesktopFormError
                  id={errorId}
                  message={message}
                  className="mt-3 pl-6"
                />
              </form>
            </>
          )}
        </section>

        <InviteTable
          room={room}
          loading={loadingPreview}
          closed={closed}
          hostName={host?.name ?? null}
          playerName={playerName}
          avatarId={avatarId}
          onShuffle={gender ? shuffle : undefined}
        />
      </div>
    </main>
  )
}

/**
 * The round table: seated players on the rim, your face in the open seat at
 * the bottom, empty seats as thin rings, and who's hosting in the middle.
 */
function InviteTable({
  room,
  loading,
  closed,
  hostName,
  playerName,
  avatarId,
  onShuffle,
}: {
  room: RoomSnapshot | null
  loading: boolean
  closed: boolean
  hostName: string | null
  playerName: string
  avatarId: string | null
  onShuffle?: () => void
}) {
  const players = [...(room?.players ?? [])].sort((a, b) => a.seat - b.seat)
  const maxPlayers = room?.houseRules.maxPlayers ?? 8
  // You take the seat at the bottom; everyone else keeps their order.
  const total = Math.max(maxPlayers, players.length + 1)
  const inProgress = room && room.status !== "lobby"
  const title = loading
    ? "Checking the table…"
    : closed
      ? "Table closed"
      : inProgress
        ? "A match is in progress"
        : hostName
          ? `${hostName} is hosting`
          : "Seats are open"
  const subtitle = room
    ? `${players.length} of ${maxPlayers} seats taken`
    : null

  return (
    <div
      className="relative mx-auto aspect-square w-full max-w-[min(600px,calc(100dvh-180px))] min-w-[420px]"
      style={{ ["--seat-offset" as string]: "var(--mw-bg)" }}
    >
      {/* The table top: the old Uno wood, round. */}
      <div
        aria-hidden="true"
        className={cn(
          "uno-wood-table absolute inset-[21%] rounded-full transition-opacity duration-(--mw-dur-slow)",
          closed && "opacity-50"
        )}
      />
      <div className="absolute inset-[21%] flex flex-col items-center justify-center px-8 text-center">
        <p
          aria-live="polite"
          className="text-[18px] leading-6 font-[800] tracking-[-0.01em] text-balance text-white [text-shadow:0_1px_3px_rgb(0_0_0/0.5)]"
        >
          {title}
        </p>
        {subtitle && (
          <p className="mt-1 text-[14px] leading-5 font-medium text-white/72 [text-shadow:0_1px_2px_rgb(0_0_0/0.45)]">
            {subtitle}
          </p>
        )}
      </div>

      <div role="list" aria-label="Seats at the table">
        {Array.from({ length: total }, (_, index) => {
          const position = rimPosition(index, total, RIM)
          if (index === 0 && !closed) {
            return (
              <RimSlot key="you" {...position} face={YOUR_FACE}>
                <YourSeat
                  avatarId={avatarId}
                  name={playerName}
                  onShuffle={onShuffle}
                />
              </RimSlot>
            )
          }
          const player = players[index - 1]
          const above = position.top < 49
          if (index - 1 >= players.length) {
            return (
              <RimSlot key={`empty-${index}`} {...position} face={SEAT_FACE}>
                <EmptySeat size={SEAT_FACE} pulse={loading} />
              </RimSlot>
            )
          }
          const isHost = player.id === room?.hostPlayerId
          return (
            <RimSlot
              key={player.id}
              {...position}
              face={SEAT_FACE}
              above={above}
            >
              <FaceSeat
                player={player}
                size={SEAT_FACE}
                index={index}
                labelsAbove={above}
                dimmed={!player.connected}
                line={
                  !player.connected
                    ? "Away"
                    : isHost
                      ? "Host"
                      : player.ready
                        ? "Ready"
                        : "Waiting"
                }
              />
            </RimSlot>
          )
        })}
      </div>
    </div>
  )
}

/** Your open seat: your face (or an empty ring) with a shuffle button. */
function YourSeat({
  avatarId,
  name,
  onShuffle,
}: {
  avatarId: string | null
  name: string
  onShuffle?: () => void
}) {
  // The saved name is only known in the browser; render it after hydration
  // so the server and client HTML match.
  const hydrated = useHydrated()
  const shownName = hydrated ? name.trim() : ""
  return (
    <div role="listitem" aria-label="Your seat" className="flex flex-col items-center">
      <div className="relative" style={{ width: YOUR_FACE, height: YOUR_FACE }}>
        {avatarId ? (
          <div
            key={avatarId}
            data-mw-motion
            className="animate-[mw-pop-in_var(--mw-dur-slow)_var(--mw-ease-spring)_both]"
          >
            <Avatar
              id={avatarId}
              size={YOUR_FACE}
              name={name}
              alt={shownName ? `${shownName}'s avatar` : "Your avatar"}
            />
          </div>
        ) : (
          <span
            role="img"
            aria-label="No face yet"
            className="absolute inset-[6%] grid place-items-center rounded-full border-[1.5px] border-dashed border-mw-hairline-strong text-mw-text-4"
          >
            <UserRound className="size-8" strokeWidth={1.75} />
          </span>
        )}
        {onShuffle && avatarId && (
          <DesktopIconButton
            aria-label="Shuffle avatar"
            title="Shuffle avatar"
            size="sm"
            onClick={onShuffle}
            className="absolute -right-2 bottom-0 shadow-[0_0_0_3px_var(--mw-bg)]"
          >
            <Shuffle strokeWidth={2.25} />
          </DesktopIconButton>
        )}
      </div>
      <span className="mt-1.5 block max-w-[132px] truncate text-[16px] leading-5 font-bold tracking-[-0.01em] text-mw-text-1">
        {shownName || "You"}
      </span>
      <span className="mt-0.5 text-[13px] leading-[18px] font-medium text-mw-text-3">
        {shownName ? "You" : "Your seat"}
      </span>
    </div>
  )
}
