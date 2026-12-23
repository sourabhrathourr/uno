import { useNavigate } from "@tanstack/react-router"
import { ArrowRight, Plus, Shuffle } from "lucide-react"
import { useEffect, useId, useRef, useState } from "react"

import { isRoomCode, normalizeRoomCode } from "@workspace/game"
import { cn } from "@workspace/ui/lib/utils"

import {
  getSavedAvatarGender,
  getSavedAvatarId,
  pickRandomAvatar,
  saveAvatarGender,
  saveAvatarId,
} from "../avatars"
import { Wordmark } from "../brand/wordmark"
import { GenderChoice, NamePill } from "../identity"
import { AvatarCloud } from "../intro/avatar-cloud"
import {
  DesktopFormError,
  DesktopIconButton,
  DesktopPill,
  DesktopSoundButton,
  DividerLabel,
} from "./desktop-ui"
import type { MwebAvatarGender } from "../avatars"

import { createRoom, getRoomPreview } from "@/lib/realtime"
import {
  getPlayerSessionId,
  getSavedPlayerName,
  saveActiveRoomCode,
  savePlayerName,
} from "@/lib/session"

type FieldError = {
  field: "name" | "gender" | "code" | "server"
  message: string
}

/**
 * Desktop landing (>680px), in the mobile design language. One screen:
 * wordmark and pitch on the left with your name, Male / Female and the two
 * ways in (host, or join a friend by code); on the right the cloud of 3D
 * faces with yours in the middle and a shuffle button on it. Same server
 * calls as the mobile landing, so desktop players get a synced face too.
 */
export function DesktopLanding() {
  const navigate = useNavigate()
  const [name, setName] = useState("")
  const [gender, setGender] = useState<MwebAvatarGender | null>(null)
  const [avatarId, setAvatarId] = useState<string | null>(null)
  const [code, setCode] = useState("")
  const [busy, setBusy] = useState<"host" | "join" | null>(null)
  const [error, setError] = useState<FieldError | null>(null)
  const nameRef = useRef<HTMLInputElement>(null)
  const errorId = useId()

  // localStorage is read after hydration so server and client HTML match.
  useEffect(() => {
    setName(getSavedPlayerName())
    const savedGender = getSavedAvatarGender()
    if (savedGender) {
      setGender(savedGender)
      setAvatarId(pickRandomAvatar(savedGender, [getSavedAvatarId()]))
    }
  }, [])

  function chooseGender(next: MwebAvatarGender) {
    setGender(next)
    if (error?.field === "gender") setError(null)
    if (next !== gender) setAvatarId(pickRandomAvatar(next, [avatarId]))
  }

  function shuffle() {
    if (!gender) return
    setAvatarId(pickRandomAvatar(gender, [avatarId]))
  }

  /** Name, set and face are all needed; saves them, or says what's missing. */
  function rememberIdentity(): boolean {
    const cleanName = name.trim()
    if (!cleanName) {
      setError({ field: "name", message: "Tell the table who you are first." })
      nameRef.current?.focus()
      return false
    }
    if (!gender || !avatarId) {
      setError({
        field: "gender",
        message: "Pick Male or Female to get your face.",
      })
      return false
    }
    setName(cleanName)
    savePlayerName(cleanName)
    saveAvatarGender(gender)
    saveAvatarId(avatarId)
    return true
  }

  async function host() {
    if (busy || !rememberIdentity()) return
    setBusy("host")
    setError(null)
    try {
      const result = await createRoom({
        playerName: name.trim(),
        sessionId: getPlayerSessionId(),
        ...(avatarId ? { avatarId } : {}),
      })
      if (!result.ok) {
        setError({ field: "server", message: result.error.message })
        return
      }
      saveActiveRoomCode(result.data.room.code)
      await navigate({
        to: "/room/$roomCode",
        params: { roomCode: result.data.room.code },
      })
    } catch (cause) {
      setError({
        field: "server",
        message:
          cause instanceof Error
            ? cause.message
            : "Could not reach the game server.",
      })
    } finally {
      setBusy(null)
    }
  }

  async function join() {
    if (busy) return
    const roomCode = normalizeRoomCode(code)
    if (!isRoomCode(roomCode)) {
      setError({
        field: "code",
        message: "Table codes are 6 letters or numbers.",
      })
      return
    }
    if (!rememberIdentity()) return
    setBusy("join")
    setError(null)
    try {
      const preview = await getRoomPreview(roomCode)
      if (!preview.ok) {
        setError({ field: "code", message: preview.error.message })
        return
      }
      // The room page seats a saved name for its active code on load.
      saveActiveRoomCode(roomCode)
      await navigate({ to: "/room/$roomCode", params: { roomCode } })
    } catch (cause) {
      setError({
        field: "server",
        message:
          cause instanceof Error
            ? cause.message
            : "Could not reach the game server.",
      })
    } finally {
      setBusy(null)
    }
  }

  const codeComplete = isRoomCode(code)

  return (
    <main className="flex min-h-dvh flex-col overflow-hidden bg-mw-bg font-mw text-mw-text-1 antialiased">
      <header className="flex h-[76px] shrink-0 items-center justify-end px-8">
        <DesktopSoundButton />
      </header>

      <div className="mx-auto grid w-full max-w-[1200px] flex-1 grid-cols-[minmax(0,440px)_minmax(0,1fr)] items-center gap-x-12 px-12 pb-[76px] max-[1023px]:grid-cols-[minmax(0,400px)_minmax(0,1fr)] max-[1023px]:gap-x-6 max-[1023px]:px-8">
        <section
          data-mw-motion
          className="min-w-0 animate-[mw-rise-in_var(--mw-dur-slow)_var(--mw-ease-out)_both]"
        >
          <Wordmark className="-ml-[0.04em] text-[96px] leading-[0.8]" />
          <p className="mt-6 text-[22px] leading-7 font-bold text-mw-text-1">
            No Mercy, with friends
          </p>
          <p className="mt-2 max-w-[400px] text-[16px] leading-6 font-medium text-pretty text-mw-text-3">
            Send the code, pull everyone into one live room, and let the
            stack-offs, color calls and UNO catches unfold in real time.
          </p>

          <form
            noValidate
            className="mt-10 flex flex-col"
            onSubmit={(event) => {
              event.preventDefault()
              void host()
            }}
          >
            <label htmlFor="player-name" className="sr-only">
              Your name
            </label>
            <div className="flex gap-2.5">
              <NamePill
                id="player-name"
                ref={nameRef}
                value={name}
                placeholder="Your name"
                invalid={error?.field === "name"}
                aria-describedby={error ? errorId : undefined}
                onChange={(event) => {
                  setName(event.target.value)
                  if (error?.field === "name") setError(null)
                }}
                className="flex-1 px-5 text-left placeholder:text-mw-text-3"
              />
              <GenderChoice
                value={gender}
                onChange={chooseGender}
                invalid={error?.field === "gender"}
                className="h-(--mw-pill-height) w-[196px] shrink-0 cursor-pointer p-[5px] [&>button]:cursor-pointer [&>button[aria-checked=false]]:hover:text-mw-text-1"
              />
            </div>

            <DesktopPill
              type="submit"
              block
              className="mt-4"
              variant={codeComplete ? "secondary" : "primary"}
              loading={busy === "host"}
              disabled={busy === "join"}
              leading={<Plus />}
            >
              Host a game
            </DesktopPill>
          </form>

          <div className="mt-7 mb-4">
            <DividerLabel>or join a friend</DividerLabel>
          </div>

          <form
            noValidate
            className="flex gap-2.5"
            onSubmit={(event) => {
              event.preventDefault()
              void join()
            }}
          >
            <label htmlFor="desktop-join-code" className="sr-only">
              Table code
            </label>
            <input
              id="desktop-join-code"
              value={code}
              onChange={(event) => {
                setCode(
                  event.target.value
                    .toUpperCase()
                    .replace(/[^A-Z0-9]/g, "")
                    .slice(0, 6)
                )
                if (error?.field === "code") setError(null)
              }}
              placeholder="Table code"
              autoCapitalize="characters"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              maxLength={6}
              aria-invalid={error?.field === "code" || undefined}
              aria-describedby={error ? errorId : undefined}
              className={cn(
                "h-(--mw-pill-height) w-full min-w-0 flex-1 rounded-full border-[1.5px] bg-mw-surface-1 px-6 text-[18px] font-[800] tracking-[0.24em] text-mw-text-1 uppercase tabular-nums caret-mw-text-1 transition-[border-color,background-color] duration-(--mw-dur-base) outline-none placeholder:text-[17px] placeholder:font-bold placeholder:tracking-normal placeholder:text-mw-text-3 placeholder:normal-case",
                error?.field === "code"
                  ? "border-mw-danger/70"
                  : "border-mw-hairline-strong/70 hover:border-mw-hairline-strong focus:border-mw-hairline-strong"
              )}
            />
            <DesktopPill
              type="submit"
              variant={codeComplete ? "primary" : "secondary"}
              loading={busy === "join"}
              disabled={busy === "host"}
              trailing={<ArrowRight />}
              className={cn(
                "w-[124px] px-0",
                !codeComplete && "text-mw-text-2"
              )}
            >
              Join
            </DesktopPill>
          </form>
          <DesktopFormError
            id={errorId}
            message={error?.message ?? null}
            className="mt-3 pl-6"
          />
        </section>

        <FaceStage
          avatarId={avatarId}
          canShuffle={Boolean(gender)}
          onShuffle={shuffle}
        />
      </div>
    </main>
  )
}

/**
 * The face cloud with yours in the middle. The cloud sizes everything in
 * container-height units, so the shuffle button is placed the same way.
 */
function FaceStage({
  avatarId,
  canShuffle,
  onShuffle,
}: {
  avatarId: string | null
  canShuffle: boolean
  onShuffle: () => void
}) {
  return (
    <div className="relative flex min-w-0 flex-col items-center">
      <div className="[container-type:size] relative h-[clamp(440px,66dvh,620px)] w-full">
        <AvatarCloud
          heroId={avatarId}
          lattice="hex"
          draggable
          className="size-full"
        />
        {canShuffle && avatarId && (
          <DesktopIconButton
            aria-label="Shuffle avatar"
            title="Shuffle avatar"
            onClick={onShuffle}
            className="absolute -translate-x-1/2 -translate-y-1/2 shadow-[0_0_0_4px_var(--mw-bg)]"
            style={{ left: "calc(50% + 8.6cqh)", top: "calc(50% + 8.2cqh)" }}
          >
            <Shuffle strokeWidth={2.25} />
          </DesktopIconButton>
        )}
      </div>
      <p
        aria-live="polite"
        className="-mt-2 text-[15px] leading-5 font-bold text-mw-text-3"
      >
        {avatarId ? "That's you. Shuffle for another face." : "Pick Male or Female to get your face."}
      </p>
    </div>
  )
}
