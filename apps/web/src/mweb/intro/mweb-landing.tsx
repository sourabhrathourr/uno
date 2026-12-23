import { useNavigate } from "@tanstack/react-router"
import { ArrowRight, ChevronLeft, Plus } from "lucide-react"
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
import { AvatarShuffle, FormError, GenderChoice, NamePill } from "../identity"
import { IconButton, PillButton, SoundIconButton, TopBar } from "../ui"
import { AvatarCloud } from "./avatar-cloud"
import type { MwebAvatarGender } from "../avatars"

import { createRoom, getRoomPreview } from "@/lib/realtime"
import {
  getPlayerSessionId,
  getSavedPlayerName,
  saveActiveRoomCode,
  savePlayerName,
} from "@/lib/session"

type Step = "intro" | "start"
type FieldError = {
  field: "name" | "gender" | "code" | "server"
  message: string
}

/**
 * Mobile landing.
 * - Intro: wordmark, a cloud of 3D faces, your name, Play.
 * - Start options: your face (Male / Female + shuffle), Host a game, or join a
 *   friend by code.
 * Same server calls as the desktop landing; joining goes through the normal
 * /room/$code page, which seats a returning name automatically.
 */
export function MwebLanding() {
  const navigate = useNavigate()
  const [step, setStep] = useState<Step>("intro")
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

  function play() {
    const cleanName = name.trim()
    if (!cleanName) {
      setError({ field: "name", message: "Tell the table who you are first." })
      nameRef.current?.focus()
      return
    }
    setError(null)
    setName(cleanName)
    savePlayerName(cleanName)
    setStep("start")
  }

  /** Saves name, set and face; false (with a message) when no set is picked. */
  function rememberIdentity(): boolean {
    if (!gender || !avatarId) {
      setError({
        field: "gender",
        message: "Pick Male or Female to get your face.",
      })
      return false
    }
    savePlayerName(name.trim())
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
    <main className="flex min-h-dvh flex-col overflow-x-hidden bg-mw-bg font-mw text-mw-text-1 antialiased">
      <TopBar
        left={
          step === "start" ? (
            <IconButton
              aria-label="Back"
              onClick={() => {
                setError(null)
                setStep("intro")
              }}
            >
              <ChevronLeft strokeWidth={2.5} className="-translate-x-px" />
            </IconButton>
          ) : null
        }
        right={<SoundIconButton />}
      />

      {step === "intro" ? (
        <div
          key="intro"
          data-mw-motion
          className="flex flex-1 animate-[mw-rise-in_var(--mw-dur-slow)_var(--mw-ease-out)_both] flex-col items-center justify-center pb-[calc(var(--mw-safe-bottom)+8px)]"
        >
          <div className="flex flex-col items-center px-5 text-center">
            <Wordmark className="text-[66px] leading-[0.8]" />
            <p className="mt-4 text-[16px] leading-5 font-bold text-mw-text-3">
              No Mercy, with friends
            </p>
          </div>

          <AvatarCloud
            heroId={avatarId}
            lattice="hex"
            draggable
            className="mt-8 h-[clamp(220px,39dvh,330px)] w-full"
          />

          <form
            noValidate
            className="mt-8 flex w-(--mw-pill-width-hero) flex-col gap-[18px]"
            onSubmit={(event) => {
              event.preventDefault()
              play()
            }}
          >
            <label htmlFor="mw-intro-name" className="sr-only">
              Your name
            </label>
            <NamePill
              id="mw-intro-name"
              ref={nameRef}
              value={name}
              placeholder="Your name"
              invalid={error?.field === "name"}
              aria-describedby={error ? errorId : undefined}
              onChange={(event) => {
                setName(event.target.value)
                if (error?.field === "name") setError(null)
              }}
            />
            <PillButton type="submit" block>
              Play
            </PillButton>
          </form>
          <FormError
            id={errorId}
            message={error?.message ?? null}
            className="mt-3 px-5"
          />
        </div>
      ) : (
        <div
          key="start"
          data-mw-motion
          className="flex flex-1 animate-[mw-rise-in_var(--mw-dur-slow)_var(--mw-ease-out)_both] flex-col items-center justify-center px-(--mw-gutter-wide) pb-[calc(var(--mw-safe-bottom)+56px)]"
        >
          <AvatarShuffle
            avatarId={avatarId}
            name={name}
            size={120}
            onShuffle={shuffle}
          />
          <p className="-mt-1 max-w-full truncate text-[24px] leading-[30px] font-[900] tracking-[-0.01em]">
            {name}
          </p>
          <GenderChoice
            value={gender}
            onChange={chooseGender}
            invalid={error?.field === "gender"}
            className="mt-4 w-[208px]"
          />

          <PillButton
            block
            className="mt-9"
            variant={codeComplete ? "secondary" : "primary"}
            loading={busy === "host"}
            disabled={busy === "join"}
            leading={<Plus />}
            onClick={() => void host()}
          >
            Host a game
          </PillButton>

          {/* Hosting above, joining below: hairline · or · hairline. */}
          <div
            role="separator"
            aria-label="or join a friend"
            className="my-6 flex w-full items-center gap-3"
          >
            <span className="h-px flex-1 bg-mw-hairline" />
            <span
              aria-hidden
              className="text-[13px] leading-4 font-semibold text-mw-text-3"
            >
              or
            </span>
            <span className="h-px flex-1 bg-mw-hairline" />
          </div>

          <form
            noValidate
            className="flex w-full gap-2.5"
            onSubmit={(event) => {
              event.preventDefault()
              void join()
            }}
          >
            <label htmlFor="mw-join-code" className="sr-only">
              Table code
            </label>
            <input
              id="mw-join-code"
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
              inputMode="text"
              autoCapitalize="characters"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="go"
              maxLength={6}
              aria-invalid={error?.field === "code" || undefined}
              aria-describedby={error ? errorId : undefined}
              className={cn(
                "h-(--mw-pill-height-sm) w-full min-w-0 flex-1 rounded-full border-[1.5px] bg-mw-surface-1 px-4 text-center text-[16px] font-bold tracking-[0.16em] text-mw-text-1 uppercase tabular-nums caret-mw-text-1 transition-[border-color,background-color] duration-(--mw-dur-base) outline-none placeholder:text-[15px] placeholder:font-semibold placeholder:tracking-normal placeholder:text-mw-text-3 placeholder:normal-case",
                error?.field === "code"
                  ? "border-mw-danger/70"
                  : "border-mw-hairline-strong/70 focus:border-mw-hairline-strong"
              )}
            />
            {/* Secondary until the code is complete; then it takes over as the
                one primary and Host a game steps down to secondary. */}
            <PillButton
              type="submit"
              size="md"
              variant={codeComplete ? "primary" : "secondary"}
              loading={busy === "join"}
              disabled={busy === "host"}
              trailing={<ArrowRight />}
              className="w-[96px] px-0 text-[15px] [&_svg]:size-4"
            >
              Join
            </PillButton>
          </form>
          <FormError
            id={errorId}
            message={error?.message ?? null}
            className="mt-3"
          />
        </div>
      )}
    </main>
  )
}
