import { Check, Home, RotateCw, SportShoe } from "lucide-react"
import { useEffect, useState } from "react"
import { Button } from "@workspace/ui/components/button"
import type {
  Player,
  RoomSnapshot,
  VoteKickChoice,
  VoteKickPoll,
} from "@workspace/game"

export type VoteKickTarget = {
  player: Player
  cooldownExpiresAt: string | null
  isVoteKicked: boolean
}

function useSecondTick(active: boolean) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!active) {
      setNow(Date.now())
      return
    }
    const intervalId = window.setInterval(() => setNow(Date.now()), 250)
    return () => window.clearInterval(intervalId)
  }, [active])
  return now
}

export function canPlayerStartVoteKick(
  room: RoomSnapshot | null,
  playerId: string
): boolean {
  if (!room || room.voteKick.activeVoteKickId) return false
  if (room.status !== "lobby" && room.status !== "playing") return false
  if (room.status === "lobby") {
    return !room.voteKick.lobbyVoteKickedPlayerIds.includes(playerId)
  }
  const state = room.game?.players.find(
    (candidate) => candidate.playerId === playerId
  )
  return Boolean(state && !state.voteKicked)
}

export function voteKickTargetsForRoom(
  room: RoomSnapshot | null,
  selfPlayerId: string
): Array<VoteKickTarget> {
  if (!room) return []
  const cooldownsByTarget = new Map(
    room.voteKick.cooldowns.map((cooldown) => [
      cooldown.targetPlayerId,
      cooldown.expiresAt,
    ])
  )

  const regularTargets: Array<VoteKickTarget> = []
  const voteKickedTargets: Array<VoteKickTarget> = []

  for (const player of room.players) {
    if (player.id === selfPlayerId) continue
    const cooldownExpiresAt = cooldownsByTarget.get(player.id) ?? null

    if (room.status === "lobby") {
      const isVoteKicked = room.voteKick.lobbyVoteKickedPlayerIds.includes(
        player.id
      )
      ;(isVoteKicked ? voteKickedTargets : regularTargets).push({
        player,
        cooldownExpiresAt,
        isVoteKicked,
      })
      continue
    }

    if (room.status !== "playing") continue
    const state = room.game?.players.find(
      (candidate) => candidate.playerId === player.id
    )
    if (!state) continue
    if (state.voteKicked) {
      voteKickedTargets.push({
        player,
        cooldownExpiresAt,
        isVoteKicked: true,
      })
      continue
    }
    if (state.eliminated || state.waiting || state.winnerPlacement) continue
    regularTargets.push({
      player,
      cooldownExpiresAt,
      isVoteKicked: false,
    })
  }

  return [...regularTargets, ...voteKickedTargets]
}

export function VoteKickTargetTray({
  targets,
  avatarUrls,
  fallbackAvatarUrl,
  onSelect,
}: {
  targets: Array<VoteKickTarget>
  avatarUrls: Map<string, string>
  fallbackAvatarUrl: string
  onSelect: (targetPlayerId: string) => void
}) {
  const now = useSecondTick(
    targets.some((target) => Boolean(target.cooldownExpiresAt))
  )

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-start gap-2 px-0.5">
        <span className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-md border border-white/10 bg-white/[0.06] text-white/70">
          <SportShoe
            aria-hidden="true"
            className="size-3"
            strokeWidth={1.9}
          />
        </span>
        <div className="min-w-0">
          <p className="text-xs font-semibold text-white/84">Kick from room</p>
          <p className="mt-0.5 text-[11px] leading-snug text-white/45">
            Soft-kick active players, or full-kick vote-kicked players out of the
            room.
          </p>
        </div>
      </div>

      {targets.length === 0 ? (
        <div className="rounded-lg border border-white/8 bg-white/[0.035] px-3 py-4 text-center text-xs text-white/48">
          No kick targets available.
        </div>
      ) : (
        <div className="uno-scrollbar flex max-h-36 flex-col gap-1 overflow-y-auto pr-1">
          {targets.map((target) => {
            const cooldownMs = target.cooldownExpiresAt
              ? Date.parse(target.cooldownExpiresAt) - now
              : 0
            const cooldownSeconds = Math.max(0, Math.ceil(cooldownMs / 1000))
            const disabled = cooldownSeconds > 0
            return (
              <button
                key={target.player.id}
                type="button"
                disabled={disabled}
                onClick={() => onSelect(target.player.id)}
                className={
                  "flex min-h-10 items-center gap-2.5 rounded-lg border px-2 py-1.5 text-left transition-[background-color,border-color,color,scale] duration-200 ease-[cubic-bezier(0.2,0,0,1)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-55 " +
                  (target.isVoteKicked
                    ? "border-red-400/25 bg-red-500/[0.08] hover:border-red-300/40 hover:bg-red-500/[0.14]"
                    : "border-white/10 bg-white/[0.055] hover:border-white/18 hover:bg-white/[0.085]")
                }
              >
                <img
                  src={avatarUrls.get(target.player.id) ?? fallbackAvatarUrl}
                  alt=""
                  className={
                    "size-7 shrink-0 rounded-full border object-cover " +
                    (target.isVoteKicked
                      ? "border-red-400/40"
                      : "border-white/12")
                  }
                  draggable={false}
                />
                <span
                  className={
                    "min-w-0 flex-1 truncate text-sm font-medium " +
                    (target.isVoteKicked ? "text-red-300" : "text-white/82")
                  }
                >
                  {target.player.name}
                </span>
                {disabled ? (
                  <span className="shrink-0 rounded-full border border-red-200/20 bg-red-400/12 px-2 py-0.5 text-[10px] font-semibold text-red-100 tabular-nums">
                    {cooldownSeconds}s
                  </span>
                ) : target.isVoteKicked ? (
                  <span className="shrink-0 rounded-full border border-red-300/28 bg-red-500/18 px-2 py-0.5 text-[10px] font-semibold text-red-200">
                    Full kick
                  </span>
                ) : null}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}

function pollResultLabel(result: VoteKickPoll["result"]): string {
  if (result === "full-kicked") return "Full kicked"
  if (result === "kicked") return "Kicked"
  return "Not kicked"
}

export function VoteKickPollBubble({
  poll,
  players,
  avatarUrls,
  fallbackAvatarUrl,
  selfPlayerId,
  onVote,
}: {
  poll: VoteKickPoll
  players: Array<Player>
  avatarUrls: Map<string, string>
  fallbackAvatarUrl: string
  selfPlayerId: string
  onVote?: (voteKickId: string, choice: VoteKickChoice) => void
}) {
  const now = useSecondTick(poll.status === "open")
  const remainingSeconds = Math.max(
    0,
    Math.ceil((Date.parse(poll.closesAt) - now) / 1000)
  )
  const selectedChoice =
    poll.votes.find((vote) => vote.playerId === selfPlayerId)?.choice ?? null
  const canVote =
    poll.status === "open" &&
    remainingSeconds > 0 &&
    poll.eligibleVoterIds.includes(selfPlayerId)
  const isFullKick = poll.kind === "full"

  return (
    <div
      className={
        "overflow-hidden rounded-2xl rounded-bl-md px-3 py-2.5 text-white " +
        (isFullKick
          ? "bg-red-500/[0.11] shadow-[inset_0_0_0_1px_rgba(248,113,113,0.32),0_10px_24px_rgba(0,0,0,0.28)]"
          : "bg-white/[0.1] shadow-[inset_0_0_0_1px_rgba(255,255,255,0.14),0_10px_24px_rgba(0,0,0,0.28)]")
      }
    >
      <div className="flex items-start justify-between gap-2.5">
        <div className="min-w-0">
          <p
            className={
              "truncate text-sm font-semibold " +
              (isFullKick ? "text-red-100" : "text-white/92")
            }
          >
            {isFullKick
              ? `Full kick ${poll.targetPlayerName}?`
              : `Kick ${poll.targetPlayerName}?`}
          </p>
          <p className="mt-0.5 text-[11px] font-medium text-white/48">
            {poll.status === "open"
              ? `${remainingSeconds}s left`
              : pollResultLabel(poll.result)}
          </p>
        </div>
        <span
          className={
            "shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold tracking-wide uppercase " +
            (poll.status === "passed"
              ? "border-red-200/25 bg-red-400/14 text-red-100"
              : poll.status === "failed"
                ? "border-white/12 bg-white/[0.05] text-white/55"
                : isFullKick
                  ? "border-red-300/30 bg-red-500/16 text-red-100"
                  : "border-white/16 bg-white/[0.06] text-white/68")
          }
        >
          {poll.status === "open" ? "Open" : pollResultLabel(poll.result)}
        </span>
      </div>

      <div className="mt-2.5 space-y-1.5">
        <VoteKickOptionRow
          label="Yes"
          choice="yes"
          poll={poll}
          selected={selectedChoice === "yes"}
          disabled={!canVote}
          players={players}
          avatarUrls={avatarUrls}
          fallbackAvatarUrl={fallbackAvatarUrl}
          onVote={onVote}
        />
        <VoteKickOptionRow
          label="No"
          choice="no"
          poll={poll}
          selected={selectedChoice === "no"}
          disabled={!canVote}
          players={players}
          avatarUrls={avatarUrls}
          fallbackAvatarUrl={fallbackAvatarUrl}
          onVote={onVote}
        />
      </div>
    </div>
  )
}

function VoteKickOptionRow({
  label,
  choice,
  poll,
  selected,
  disabled,
  players,
  avatarUrls,
  fallbackAvatarUrl,
  onVote,
}: {
  label: string
  choice: VoteKickChoice
  poll: VoteKickPoll
  selected: boolean
  disabled: boolean
  players: Array<Player>
  avatarUrls: Map<string, string>
  fallbackAvatarUrl: string
  onVote?: (voteKickId: string, choice: VoteKickChoice) => void
}) {
  const votes = poll.votes.filter((vote) => vote.choice === choice)
  const count = choice === "yes" ? poll.yesCount : poll.noCount
  const progress =
    poll.eligibleVoterIds.length > 0
      ? Math.min(100, (count / poll.eligibleVoterIds.length) * 100)
      : 0
  const visibleVotes = votes.slice(0, 6)
  const overflowCount = Math.max(0, votes.length - visibleVotes.length)

  return (
    <button
      type="button"
      aria-pressed={selected}
      disabled={disabled}
      onClick={() => onVote?.(poll.id, choice)}
      className="group w-full rounded-lg px-0.5 py-1 text-left transition-[background-color] duration-200 ease-[cubic-bezier(0.2,0,0,1)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70 group-enabled:hover:bg-white/[0.04] disabled:cursor-default"
    >
      <div className="flex items-start gap-2">
        <span
          className={
            "mt-0.5 grid size-[1.125rem] shrink-0 place-items-center rounded-full border transition-[border-color,background-color,color] duration-200 " +
            (selected
              ? "border-white bg-white text-neutral-950"
              : "border-white/28 text-transparent group-enabled:group-hover:border-white/48")
          }
        >
          {selected && (
            <Check
              aria-hidden="true"
              className="size-2.5"
              strokeWidth={3.25}
            />
          )}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-white/84">
              {label}
            </span>
            <span className="text-[13px] font-semibold text-white/72 tabular-nums">
              {count}
            </span>
          </div>
          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/14">
            <div
              className={
                "h-full rounded-full transition-[width] duration-300 " +
                (choice === "yes" ? "bg-white/72" : "bg-white/42")
              }
              style={{ width: `${progress}%` }}
            />
          </div>
          {votes.length > 0 && (
            <div className="mt-1.5 flex items-center gap-1">
              <div className="flex -space-x-1">
                {visibleVotes.map((vote) => {
                  const voter = players.find(
                    (candidate) => candidate.id === vote.playerId
                  )
                  return (
                    <img
                      key={vote.playerId}
                      src={avatarUrls.get(vote.playerId) ?? fallbackAvatarUrl}
                      alt={voter ? `${voter.name} avatar` : "Voter avatar"}
                      className="size-4 rounded-full border border-white/20 object-cover"
                      draggable={false}
                    />
                  )
                })}
              </div>
              {overflowCount > 0 && (
                <span className="text-[10px] font-medium text-white/52">
                  +{overflowCount}
                </span>
              )}
            </div>
          )}
        </div>
      </div>
    </button>
  )
}

export function EvictedFromRoomScreen({
  roomCode,
  message,
  rejoining = false,
  onTryRejoin,
}: {
  roomCode: string
  message: string
  rejoining?: boolean
  onTryRejoin: () => void
}) {
  return (
    <main className="grid min-h-dvh place-items-center bg-[#0A0A0A] px-4 py-8 text-white antialiased">
      <section className="w-full max-w-md rounded-2xl border border-red-400/20 bg-white/[0.035] p-6 shadow-[0_24px_64px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(255,255,255,0.05)]">
        <div className="flex items-center gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl border border-red-400/25 bg-red-500/12 text-red-200">
            <SportShoe
              aria-hidden="true"
              className="size-5"
              strokeWidth={1.8}
            />
          </span>
          <div>
            <p className="text-[11px] font-medium tracking-[0.18em] text-red-200/75 uppercase">
              Room {roomCode}
            </p>
            <h1 className="text-xl font-semibold tracking-tight text-white">
              Removed from room
            </h1>
          </div>
        </div>

        <p role="alert" className="mt-4 text-sm leading-6 text-white/68">
          {message}
        </p>

        <div className="mt-6 flex flex-wrap items-center gap-2.5">
          <a
            href="/"
            className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-white px-4 text-sm font-medium text-neutral-950 shadow-[0_10px_22px_rgba(0,0,0,0.22)] transition-[background-color,opacity,scale] hover:bg-white/86 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70 active:scale-[0.96]"
          >
            <Home aria-hidden="true" className="size-4" />
            Back to Home
          </a>
          <Button
            type="button"
            variant="outline"
            disabled={rejoining}
            onClick={onTryRejoin}
            className="h-10 rounded-lg border-white/14 bg-white/[0.05] px-4 text-sm text-white/86 hover:bg-white/[0.09]"
          >
            <RotateCw
              aria-hidden="true"
              className={
                rejoining ? "size-4 animate-spin motion-reduce:animate-none" : "size-4"
              }
            />
            {rejoining ? "Checking..." : "Try rejoining"}
          </Button>
        </div>
      </section>
    </main>
  )
}
