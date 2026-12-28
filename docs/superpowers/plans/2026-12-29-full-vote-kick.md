# Full Vote-Kick Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add two-stage Full Vote-Kick so already vote-kicked players stay listed at the bottom of the Kick target picker in red, and passing a second vote-kick permanently removes them from the room, desk UI, and active session until the current (or upcoming) match ends.

**Architecture:** Reuse the unified `VoteKickPoll` pipeline (`room:startVoteKick` / `room:castVoteKick`) with a server-derived `kind: "soft" | "full"`. When a `full` vote-kick passes, the game engine strips the player from active match structures (`removeFullKickedPlayer`), `RoomManager` removes them from `room.players`, transfers host/crown if needed, blocks their `sessionId` until `syncRoomStatus` transitions to `"finished"`, and triggers `onPlayerEvicted` so Socket.IO releases voice, emits `"room:evicted"`, and removes the player's sockets from the room. Web UI extracts the vote-kick target picker, poll bubble, and evicted screen into `apps/web/src/components/vote-kick.tsx`.

**Tech Stack:** TypeScript, Vitest (`pnpm test`), pnpm monorepo (`@workspace/game`, `@workspace/server`, `@workspace/web`, `@workspace/cli`, mobile Expo), Socket.IO, React 19, Tailwind CSS.

**Spec:** [docs/superpowers/specs/2026-12-29-full-vote-kick-design.md](../specs/2026-12-29-full-vote-kick-design.md)

## Global Constraints

- Server derives `VoteKickKind` (`"soft" | "full"`) strictly from whether the target is already vote-kicked; clients never choose the kind.
- Full kick is available in both `"lobby"` and `"playing"` room statuses; eliminated, winner-finished, and waiting players remain ineligible targets.
- Voting rules remain unchanged: 25s full window, >50% of snapshotted eligible voters (non-vote-kicked seated players excluding target), initiator auto-votes Yes, one open vote-kick per room, 60s same-target cooldown on failure (no cooldown on passed soft-kick).
- Rejoin block (`fullKickBlockedSessionIds`) persists from lobby into the upcoming match and clears when the match finishes (`room.status === "finished"`).
- Error code for blocked rejoin: `"full-kicked-player"` with message `"You were removed from this room for this match. You can rejoin after this match ends."`.
- Socket event for immediate eviction: `"room:evicted"` with `{ roomCode: string; reason: "full-kicked"; message: string }`.
- Kick target picker places active players first and all vote-kicked players **last** with **red** player names (`text-red-300`) and a `Full kick` badge (or cooldown badge when cooling down).

---

### File Structure

| File | Action | Responsibility |
| --- | --- | --- |
| `packages/game/src/chat.ts` | Modify | Add `VoteKickKind`, extend `VoteKickResult`, add `kind?: VoteKickKind` to `VoteKickPoll`. |
| `packages/game/src/game.ts` | Modify | Add `"player-full-kicked"` to `GameEventType`. |
| `packages/game/src/realtime.ts` | Modify | Add `RoomEvictedEvent` and `"room:evicted"` to `ServerToClientEvents`. |
| `packages/game/src/engine.ts` | Modify | Implement `removeFullKickedPlayer(game, context, targetPlayerId)`. |
| `packages/game/src/index.ts` | Modify | Export `VoteKickKind`, `RoomEvictedEvent`, and `removeFullKickedPlayer`. |
| `packages/game/src/full-kick.test.ts` | Create | Unit tests for `removeFullKickedPlayer`. |
| `apps/server/src/room-manager.ts` | Modify | Derive `kind` in `startVoteKick`, handle full eviction + host/crown transfer + stale-poll guard in `resolveVoteKick`, block/clear sessions in `joinRoom` & `syncRoomStatus`. |
| `apps/server/src/index.ts` | Modify | Wire `onPlayerEvicted` to release voice, emit `"room:evicted"`, leave room, clear `socket.data`, and broadcast `player-left`. |
| `apps/server/src/room-manager.test.ts` | Modify | Add unit tests for match & lobby full vote-kick, rejoin block lifecycle, failure cooldown, host/crown transfer, and match-end race. |
| `apps/web/src/components/vote-kick.tsx` | Create | Focused module for `VoteKickTarget`, `voteKickTargetsForRoom`, `VoteKickTargetTray`, `VoteKickPollBubble`, and `EvictedFromRoomScreen`. |
| `apps/web/src/routes/room.$roomCode.tsx` | Modify | Wire `vote-kick.tsx`, pass full room `avatarUrls` into tray/poll, handle `"room:evicted"` and `"full-kicked-player"` with `EvictedFromRoomScreen`. |
| `apps/web/src/components/vote-kick.test.tsx` | Create | Component & integration tests for red bottom-sorted target list, full-kick poll card, and eviction screen. |
| `apps/cli/src/client.ts` | Modify | Handle `"room:evicted"` cleanly by clearing joined room state and emitting eviction notice. |
| `apps/cli/src/test-fixture.ts` | Modify | Wire `onPlayerEvicted` in the local Socket.IO test fixture. |
| `apps/cli/src/vote-controls.test.ts` | Modify | Test `vote-read` / `vote-cast` on full-kick polls and `"room:evicted"` teardown. |
| `apps/mobile/src/app/room/[roomCode].tsx` | Modify | Handle `"room:evicted"` cleanly by clearing joined room state and showing the eviction message. |
| `CONTEXT.md` | Modify | Document **Full Vote-Kick** domain language. |
| `docs/vote-kick-spec.md` | Modify | Document two-stage soft & full vote-kick behavior, UI rules, eviction, and rejoin block. |

---

### Task 1: Shared Types & `removeFullKickedPlayer` Engine Function (`packages/game`)

**Files:**
- Modify: `packages/game/src/chat.ts:13-75`
- Modify: `packages/game/src/game.ts:9-40`
- Modify: `packages/game/src/realtime.ts:125-175,305-327`
- Modify: `packages/game/src/engine.ts:778-815`
- Modify: `packages/game/src/index.ts:8-26,55-82,130-165`
- Create: `packages/game/src/full-kick.test.ts`

**Interfaces:**
- Produces:
  - `VoteKickKind = "soft" | "full"`
  - `VoteKickResult = "kicked" | "full-kicked" | "not-kicked"`
  - `VoteKickPoll.kind?: VoteKickKind`
  - `GameEventType` includes `"player-full-kicked"`
  - `RoomEvictedEvent = { roomCode: string; reason: "full-kicked"; message: string }`
  - `ServerToClientEvents["room:evicted"]: (event: RoomEvictedEvent) => void`
  - `removeFullKickedPlayer(game: GameState, context: GameContext, targetPlayerId: string): CommandResult<GameState>`

- [ ] **Step 1: Write the failing test in `packages/game/src/full-kick.test.ts`**

```ts
import { describe, expect, it } from "vitest"
import {
  createDefaultHouseRules,
  createGame,
  kickSupporter,
  projectPublicGame,
  removeFullKickedPlayer,
  requestSupport,
  sendAvatarEmojiReaction,
  supportPlayer,
  voteKickPlayer,
  type GameContext,
  type Player,
} from "./index"

function createPlayers(names: string[]): Player[] {
  const now = "2026-12-29T00:00:00.000Z"
  return names.map((name, index) => ({
    id: name.toLowerCase(),
    name,
    seat: index + 1,
    ready: true,
    connected: true,
    joinedAt: now,
    lastSeenAt: now,
  }))
}

function makeContext(names = ["Alice", "Bob", "Cara", "Dan"]): GameContext {
  return {
    players: createPlayers(names),
    houseRules: createDefaultHouseRules(),
  }
}

describe("removeFullKickedPlayer", () => {
  it("removes a vote-kicked player from match order, stats, support, and reactions", () => {
    const context = makeContext()
    const game = createGame(context)
    game.turnPlayerId = "alice"

    expect(voteKickPlayer(game, context, "cara").ok).toBe(true)
    expect(supportPlayer(game, context, "cara", "bob").ok).toBe(true)
    expect(kickSupporter(game, context, "bob", "cara").ok).toBe(true)
    expect(requestSupport(game, context, "cara", "bob").ok).toBe(true)
    expect(supportPlayer(game, context, "cara", "dan").ok).toBe(true)
    expect(
      sendAvatarEmojiReaction(game, context, "cara", { body: "👀" }).ok
    ).toBe(true)
    game.partyReceiptsByPlayerId.cara = {
      id: "receipt-1",
      kind: "gift",
      card: { id: "c1", color: "red", face: { kind: "number", value: 1 } },
      fromPlayerId: "bob",
      createdAt: 1,
    }

    const result = removeFullKickedPlayer(game, context, "cara")
    expect(result.ok).toBe(true)
    expect(game.playerOrder).toEqual(["alice", "bob", "dan"])
    expect(game.voteKickedPlayerIds).toEqual([])
    expect(game.handsByPlayerId.cara).toBeUndefined()
    expect(game.statsByPlayerId.cara).toBeUndefined()
    expect(game.partyReceiptsByPlayerId.cara).toBeUndefined()
    expect(game.supportLinks).toEqual([])
    expect(game.supportHistory).toEqual([])
    expect(game.supportRequests).toEqual([])
    expect(game.supportBlocks).toEqual([])
    expect(game.avatarEmojiReactions).toEqual([])
    expect(game.turnPlayerId).toBe("alice")
    expect(game.events.at(-1)).toMatchObject({
      type: "player-full-kicked",
      playerId: "cara",
      message: "Cara was removed from the room.",
    })

    const remainingContext: GameContext = {
      ...context,
      players: context.players.filter((player) => player.id !== "cara"),
    }
    const publicSnapshot = projectPublicGame(game, remainingContext)
    expect(publicSnapshot.players.map((p) => p.playerId)).toEqual([
      "alice",
      "bob",
      "dan",
    ])
  })

  it("clears pending outgoing support requests when a vote-kicked player is full-kicked", () => {
    const context = makeContext()
    const game = createGame(context)
    expect(voteKickPlayer(game, context, "cara").ok).toBe(true)
    expect(supportPlayer(game, context, "cara", "bob").ok).toBe(true)
    expect(kickSupporter(game, context, "bob", "cara").ok).toBe(true)
    expect(requestSupport(game, context, "cara", "bob").ok).toBe(true)
    expect(game.supportRequests).toHaveLength(1)

    expect(removeFullKickedPlayer(game, context, "cara").ok).toBe(true)
    expect(game.supportRequests).toEqual([])
    expect(game.supportBlocks).toEqual([])
  })

  it("rejects active players, unknown players, and finished matches", () => {
    const context = makeContext(["Alice", "Bob", "Cara"])
    const game = createGame(context)

    expect(removeFullKickedPlayer(game, context, "bob")).toMatchObject({
      ok: false,
      error: { code: "player-not-vote-kicked" },
    })
    expect(removeFullKickedPlayer(game, context, "missing")).toMatchObject({
      ok: false,
      error: { code: "player-not-found" },
    })

    expect(voteKickPlayer(game, context, "cara").ok).toBe(true)
    game.turnPlayerId = null
    expect(removeFullKickedPlayer(game, context, "cara")).toMatchObject({
      ok: false,
      error: { code: "game-finished" },
    })
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm vitest run packages/game/src/full-kick.test.ts`
Expected: FAIL because `removeFullKickedPlayer` is not exported from `./index`.

- [ ] **Step 3: Update shared types and implement `removeFullKickedPlayer`**

In `packages/game/src/chat.ts`:
```ts
export type VoteKickKind = "soft" | "full"
export type VoteKickChoice = "yes" | "no"
export type VoteKickStatus = "open" | "passed" | "failed"
export type VoteKickResult = "kicked" | "full-kicked" | "not-kicked"
```
And inside `VoteKickPoll`:
```ts
export type VoteKickPoll = {
  id: string
  kind?: VoteKickKind
  initiatorPlayerId: string
  initiatorPlayerName: string
  targetPlayerId: string
  targetPlayerName: string
  status: VoteKickStatus
  result: VoteKickResult | null
  eligibleVoterIds: string[]
  votes: VoteKickVote[]
  yesCount: number
  noCount: number
  createdAt: string
  closesAt: string
  resolvedAt: string | null
}
```

In `packages/game/src/game.ts`, add `"player-full-kicked"` right after `"player-vote-kicked"` in `GameEventType`.

In `packages/game/src/realtime.ts`, add `RoomEvictedEvent` and register `"room:evicted"` on `ServerToClientEvents`:
```ts
export type RoomEvictedEvent = {
  roomCode: string
  reason: "full-kicked"
  message: string
}
```
and inside `ServerToClientEvents`:
```ts
  "room:evicted": (event: RoomEvictedEvent) => void
```

In `packages/game/src/engine.ts`, right after `voteKickPlayer`, add:
```ts
export function removeFullKickedPlayer(
  game: GameState,
  context: GameContext,
  targetPlayerId: string
): CommandResult<GameState> {
  if (isGameFinished(game)) {
    return fail("game-finished", "This match is finished.")
  }
  if (!game.playerOrder.includes(targetPlayerId)) {
    return fail("player-not-found", "That player is not part of this match.")
  }
  if (!game.voteKickedPlayerIds.includes(targetPlayerId)) {
    return fail(
      "player-not-vote-kicked",
      "Only a vote-kicked player can be full-kicked."
    )
  }

  const targetName = playerName(context, targetPlayerId)
  removePlayerFromActivePlay(game, targetPlayerId)

  game.playerOrder = game.playerOrder.filter((id) => id !== targetPlayerId)
  game.voteKickedPlayerIds = game.voteKickedPlayerIds.filter(
    (id) => id !== targetPlayerId
  )
  game.eliminatedPlayerIds = game.eliminatedPlayerIds.filter(
    (id) => id !== targetPlayerId
  )
  game.waitingPlayerIds = (game.waitingPlayerIds ?? []).filter(
    (id) => id !== targetPlayerId
  )
  game.tradeUsedPlayerIds = game.tradeUsedPlayerIds.filter(
    (id) => id !== targetPlayerId
  )
  game.supportLinks = game.supportLinks.filter(
    (link) =>
      link.supporterPlayerId !== targetPlayerId &&
      link.supportedPlayerId !== targetPlayerId
  )
  game.supportHistory = game.supportHistory.filter(
    (entry) =>
      entry.supporterPlayerId !== targetPlayerId &&
      entry.supportedPlayerId !== targetPlayerId
  )
  game.supportRequests = game.supportRequests.filter(
    (request) =>
      request.supporterPlayerId !== targetPlayerId &&
      request.supportedPlayerId !== targetPlayerId
  )
  game.supportBlocks = game.supportBlocks.filter(
    (block) =>
      block.supporterPlayerId !== targetPlayerId &&
      block.supportedPlayerId !== targetPlayerId
  )
  game.avatarEmojiReactions = game.avatarEmojiReactions.filter(
    (reaction) => reaction.playerId !== targetPlayerId
  )

  delete game.handsByPlayerId[targetPlayerId]
  delete game.statsByPlayerId[targetPlayerId]
  delete game.partyReceiptsByPlayerId[targetPlayerId]

  pushEvent(game, {
    type: "player-full-kicked",
    playerId: targetPlayerId,
    message: `${targetName} was removed from the room.`,
  })
  return ok(game)
}
```

In `packages/game/src/index.ts`, export `VoteKickKind` from `./chat`, `removeFullKickedPlayer` from `./engine`, and `RoomEvictedEvent` from `./realtime`.

- [ ] **Step 4: Run game tests to verify they pass**

Run: `pnpm vitest run packages/game/src/full-kick.test.ts packages/game/src/party.test.ts packages/game/src/support.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add packages/game/src/chat.ts packages/game/src/game.ts packages/game/src/realtime.ts packages/game/src/engine.ts packages/game/src/index.ts packages/game/src/full-kick.test.ts
git commit -m "feat(game): add full vote-kick types and removeFullKickedPlayer engine op"
```

---

### Task 2: Server Full Vote-Kick Lifecycle, Eviction, Host/Crown Transfer & Rejoin Block (`apps/server`)

**Files:**
- Modify: `apps/server/src/room-manager.ts:1-135,165-205,270-345,810-915,1375-1435,1625-1715,1820-1865`
- Modify: `apps/server/src/index.ts:45-65,715-745`
- Modify: `apps/server/src/room-manager.test.ts:375-385` (add new `describe("RoomManager full vote-kick", ...)` block)

**Interfaces:**
- Consumes: `VoteKickKind`, `VoteKickResult`, `RoomEvictedEvent`, `removeFullKickedPlayer` from `@workspace/game`.
- Produces:
  - `RoomManagerOptions.onPlayerEvicted?: (event: PlayerEvictionEvent) => void`
  - `PlayerEvictionEvent = { code: string; playerId: string; playerName: string; socketIds: string[]; reason: "full-kicked"; message: string }`
  - `RoomManager.startVoteKick` creates `kind: "soft"` for active targets (`Kick ${name}?`) and `kind: "full"` for already vote-kicked targets (`Full kick ${name}?`).
  - `RoomManager.resolveVoteKick` resolves passed `full` polls with `result: "full-kicked"`, removes player from `room.players` & `gameState`, blocks their `sessionId`, transfers host/crown if needed, and invokes `onPlayerEvicted`.
  - `RoomManager.joinRoom` rejects blocked sessions with `code: "full-kicked-player"` until `syncRoomStatus` sets `room.status = "finished"`.
  - `apps/server/src/index.ts` releases voice, emits `"room:evicted"`, calls `socket.leave(code)`, clears `socket.data`, and emits `"room:event"` `{ type: "player-left", playerId }`.

- [ ] **Step 1: Write the failing server tests in `apps/server/src/room-manager.test.ts`**

Add a `describe("RoomManager full vote-kick", ...)` suite in `apps/server/src/room-manager.test.ts` (reusing `lobbyRoom` / `startedRoom` helpers and creating rooms with `onPlayerEvicted` spy):

```ts
describe("RoomManager full vote-kick", () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date("2026-12-29T00:00:00.000Z"))
  })

  function startedFourPlayerRoom(options?: {
    onPlayerEvicted?: (event: {
      code: string
      playerId: string
      playerName: string
      socketIds: string[]
      reason: "full-kicked"
      message: string
    }) => void
  }) {
    const manager = new RoomManager(options)
    const created = manager.createRoom({
      playerName: "Host",
      sessionId: "session-host",
      houseRules: { startingHandSize: 5, mercyHandLimit: 5 },
    })
    if (!created.ok) throw new Error("Failed to create room")
    const code = created.data.room.code
    const hostId = created.data.player.id
    const b = manager.joinRoom({ code, playerName: "B", sessionId: "session-b" })
    const c = manager.joinRoom({ code, playerName: "C", sessionId: "session-c" })
    const d = manager.joinRoom({ code, playerName: "D", sessionId: "session-d" })
    if (!b.ok || !c.ok || !d.ok) throw new Error("Failed to join players")
    manager.setReady(code, b.data.player.id, true)
    manager.setReady(code, c.data.player.id, true)
    manager.setReady(code, d.data.player.id, true)
    manager.registerConnection(code, hostId, "sock-host")
    manager.registerConnection(code, b.data.player.id, "sock-b")
    manager.registerConnection(code, c.data.player.id, "sock-c-1")
    manager.registerConnection(code, c.data.player.id, "sock-c-2")
    manager.registerConnection(code, d.data.player.id, "sock-d")
    const started = manager.startRoom(code, hostId)
    if (!started.ok) throw new Error("Failed to start room")
    return {
      manager,
      code,
      hostId,
      playerBId: b.data.player.id,
      playerCId: c.data.player.id,
      playerDId: d.data.player.id,
    }
  }

  it("full-kicks an already vote-kicked player during a match, evicts sockets, and blocks rejoin until match end", () => {
    const evicted: Array<{
      code: string
      playerId: string
      playerName: string
      socketIds: string[]
      reason: "full-kicked"
      message: string
    }> = []
    const { manager, code, hostId, playerBId, playerCId, playerDId } =
      startedFourPlayerRoom({
        onPlayerEvicted: (event) => evicted.push(event),
      })

    // Stage 1: soft vote-kick C
    const soft = manager.startVoteKick(code, hostId, playerCId)
    expect(soft.ok).toBe(true)
    if (!soft.ok) return
    const softId = soft.data.voteKick.activeVoteKickId!
    const softMsg = soft.data.chatMessages.find((m) => m.id === softId)
    expect(softMsg?.body).toBe("Kick C?")
    expect(softMsg?.voteKick?.kind).toBe("soft")
    expect(manager.castVoteKick(code, playerBId, softId, "yes").ok).toBe(true)
    vi.advanceTimersByTime(25_000)

    // C is still in room, marked voteKicked, and can support someone
    expect(manager.supportPlayer(code, playerCId, playerBId).ok).toBe(true)

    // Stage 2: full vote-kick C immediately (no cooldown after passed soft-kick)
    const full = manager.startVoteKick(code, hostId, playerCId)
    expect(full.ok).toBe(true)
    if (!full.ok) return
    const fullId = full.data.voteKick.activeVoteKickId!
    const fullMsg = full.data.chatMessages.find((m) => m.id === fullId)
    expect(fullMsg?.body).toBe("Full kick C?")
    expect(fullMsg?.voteKick?.kind).toBe("full")
    expect(fullMsg?.voteKick?.eligibleVoterIds).toEqual([
      hostId,
      playerBId,
      playerDId,
    ])
    expect(manager.castVoteKick(code, playerBId, fullId, "yes").ok).toBe(true)
    vi.advanceTimersByTime(25_000)

    // C is completely removed from room and match state
    const after = manager.getRoom(code)
    expect(after.ok).toBe(true)
    if (!after.ok) return
    expect(after.data.players.map((p) => p.id)).toEqual([
      hostId,
      playerBId,
      playerDId,
    ])
    expect(after.data.game?.players.map((p) => p.playerId)).toEqual([
      hostId,
      playerBId,
      playerDId,
    ])
    expect(after.data.game?.supportLinks).toEqual([])
    const resolvedFull = after.data.chatMessages.find(
      (m) => m.id === fullId
    )?.voteKick
    expect(resolvedFull).toMatchObject({
      kind: "full",
      status: "passed",
      result: "full-kicked",
    })
    expect(evicted).toHaveLength(1)
    expect(evicted[0]).toMatchObject({
      code,
      playerId: playerCId,
      playerName: "C",
      reason: "full-kicked",
    })
    expect(evicted[0]?.socketIds.sort()).toEqual(["sock-c-1", "sock-c-2"])
    expect(manager.hasPlayerSession(code, "session-c")).toBe(false)

    // Rejoin blocked while match is still running
    expect(
      manager.joinRoom({ code, playerName: "C", sessionId: "session-c" })
    ).toMatchObject({
      ok: false,
      error: { code: "full-kicked-player" },
    })

    // Finish the match by soft-kicking B and D (leaving only Host)
    const kickB = manager.startVoteKick(code, hostId, playerBId)
    if (!kickB.ok) throw new Error("kickB failed")
    expect(
      manager.castVoteKick(
        code,
        playerDId,
        kickB.data.voteKick.activeVoteKickId!,
        "yes"
      ).ok
    ).toBe(true)
    vi.advanceTimersByTime(25_000)

    const kickD = manager.startVoteKick(code, hostId, playerDId)
    if (!kickD.ok) throw new Error("kickD failed")
    vi.advanceTimersByTime(25_000)

    const finished = manager.getRoom(code)
    expect(finished.ok && finished.data.status).toBe("finished")

    // Rejoin is now allowed as a fresh player
    const rejoined = manager.joinRoom({
      code,
      playerName: "C",
      sessionId: "session-c",
    })
    expect(rejoined.ok).toBe(true)
    if (!rejoined.ok) return
    expect(rejoined.data.isNewPlayer).toBe(true)
    expect(rejoined.data.player.id).not.toBe(playerCId)
  })

  it("full-kicks a vote-kicked player in the lobby and keeps them blocked through the upcoming match", () => {
    const evicted: string[] = []
    const manager = new RoomManager({
      onPlayerEvicted: (event) => evicted.push(event.playerId),
    })
    const created = manager.createRoom({
      playerName: "Host",
      sessionId: "session-host",
      houseRules: { startingHandSize: 5, mercyHandLimit: 5 },
    })
    if (!created.ok) throw new Error("create failed")
    const code = created.data.room.code
    const hostId = created.data.player.id
    const b = manager.joinRoom({ code, playerName: "B", sessionId: "session-b" })
    const c = manager.joinRoom({ code, playerName: "C", sessionId: "session-c" })
    if (!b.ok || !c.ok) throw new Error("join failed")
    const playerBId = b.data.player.id
    const playerCId = c.data.player.id
    manager.setReady(code, playerBId, true)
    manager.setReady(code, playerCId, true)

    // Soft-kick C in lobby
    const soft = manager.startVoteKick(code, hostId, playerCId)
    if (!soft.ok) throw new Error("soft failed")
    manager.castVoteKick(
      code,
      playerBId,
      soft.data.voteKick.activeVoteKickId!,
      "yes"
    )
    vi.advanceTimersByTime(25_000)

    // Full-kick C in lobby
    const full = manager.startVoteKick(code, hostId, playerCId)
    expect(full.ok).toBe(true)
    if (!full.ok) return
    expect(
      full.data.chatMessages.find(
        (m) => m.id === full.data.voteKick.activeVoteKickId
      )?.voteKick?.kind
    ).toBe("full")
    manager.castVoteKick(
      code,
      playerBId,
      full.data.voteKick.activeVoteKickId!,
      "yes"
    )
    vi.advanceTimersByTime(25_000)

    expect(evicted).toEqual([playerCId])
    const afterLobby = manager.getRoom(code)
    expect(afterLobby.ok && afterLobby.data.players.map((p) => p.id)).toEqual([
      hostId,
      playerBId,
    ])
    expect(
      afterLobby.ok && afterLobby.data.voteKick.lobbyVoteKickedPlayerIds
    ).toEqual([])

    // Blocked in lobby
    expect(
      manager.joinRoom({ code, playerName: "C", sessionId: "session-c" })
    ).toMatchObject({ ok: false, error: { code: "full-kicked-player" } })

    // Start the upcoming match — C must stay blocked while it runs
    expect(manager.startRoom(code, hostId).ok).toBe(true)
    expect(
      manager.joinRoom({ code, playerName: "C", sessionId: "session-c" })
    ).toMatchObject({ ok: false, error: { code: "full-kicked-player" } })

    // End the upcoming match (host draws past mercyHandLimit of 5)
    expect(manager.drawOne(code, hostId).ok).toBe(true)
    expect(manager.getRoom(code)).toMatchObject({
      ok: true,
      data: { status: "finished" },
    })

    // Now C can rejoin for the next match
    expect(
      manager.joinRoom({ code, playerName: "C", sessionId: "session-c" }).ok
    ).toBe(true)
  })

  it("keeps player vote-kicked and applies cooldown when a full kick fails", () => {
    const { manager, code, hostId, playerBId, playerCId, playerDId } =
      startedFourPlayerRoom()

    const soft = manager.startVoteKick(code, hostId, playerCId)
    if (!soft.ok) throw new Error("soft failed")
    manager.castVoteKick(
      code,
      playerBId,
      soft.data.voteKick.activeVoteKickId!,
      "yes"
    )
    vi.advanceTimersByTime(25_000)

    const full = manager.startVoteKick(code, hostId, playerCId)
    if (!full.ok) throw new Error("full failed")
    const fullId = full.data.voteKick.activeVoteKickId!
    manager.castVoteKick(code, playerBId, fullId, "no")
    manager.castVoteKick(code, playerDId, fullId, "no")
    vi.advanceTimersByTime(25_000)

    const room = manager.getRoom(code)
    expect(room.ok).toBe(true)
    if (!room.ok) return
    expect(room.data.players.some((p) => p.id === playerCId)).toBe(true)
    expect(
      room.data.game?.players.find((p) => p.playerId === playerCId)?.voteKicked
    ).toBe(true)
    expect(
      room.data.chatMessages.find((m) => m.id === fullId)?.voteKick
    ).toMatchObject({ kind: "full", status: "failed", result: "not-kicked" })
    expect(manager.startVoteKick(code, hostId, playerCId)).toMatchObject({
      ok: false,
      error: { code: "vote-kick-cooldown" },
    })
  })

  it("transfers host and clears crown when the host/crown holder is full-kicked", () => {
    const { manager, code, hostId, playerBId, playerCId, playerDId } =
      startedFourPlayerRoom()

    // Finish first match so a winner takes the crown, then restart
    for (let step = 0; step < 4; step += 1) {
      const current = manager.getRoom(code)
      if (!current.ok || current.data.status === "finished") break
      const turnId = current.data.game?.turnPlayerId
      if (!turnId) break
      manager.drawOne(code, turnId)
    }
    const finished = manager.getRoom(code)
    expect(finished.ok && finished.data.status).toBe("finished")
    const crownId = finished.ok ? finished.data.crownPlayerId : null
    expect(crownId).toBeTruthy()
    const starterId = crownId ?? hostId
    expect(manager.restartRoom(code, starterId).ok).toBe(true)

    const voters = [hostId, playerBId, playerCId, playerDId].filter(
      (id) => id !== crownId
    )
    const soft = manager.startVoteKick(code, voters[0]!, crownId!)
    if (!soft.ok) throw new Error("soft failed")
    manager.castVoteKick(
      code,
      voters[1]!,
      soft.data.voteKick.activeVoteKickId!,
      "yes"
    )
    vi.advanceTimersByTime(25_000)

    const full = manager.startVoteKick(code, voters[0]!, crownId!)
    if (!full.ok) throw new Error("full failed")
    manager.castVoteKick(
      code,
      voters[1]!,
      full.data.voteKick.activeVoteKickId!,
      "yes"
    )
    vi.advanceTimersByTime(25_000)

    const afterCrown = manager.getRoom(code)
    expect(afterCrown.ok).toBe(true)
    if (!afterCrown.ok) return
    expect(afterCrown.data.crownPlayerId).toBeNull()
    expect(afterCrown.data.players.some((p) => p.id === crownId)).toBe(false)

    // Also verify host reassignment if host wasn't already the crown holder
    if (afterCrown.data.hostPlayerId === hostId) {
      const remaining = afterCrown.data.players
        .map((p) => p.id)
        .filter((id) => id !== hostId)
      const softHost = manager.startVoteKick(code, remaining[0]!, hostId)
      if (!softHost.ok) throw new Error("softHost failed")
      manager.castVoteKick(
        code,
        remaining[1]!,
        softHost.data.voteKick.activeVoteKickId!,
        "yes"
      )
      vi.advanceTimersByTime(25_000)

      const fullHost = manager.startVoteKick(code, remaining[0]!, hostId)
      if (!fullHost.ok) throw new Error("fullHost failed")
      manager.castVoteKick(
        code,
        remaining[1]!,
        fullHost.data.voteKick.activeVoteKickId!,
        "yes"
      )
      vi.advanceTimersByTime(25_000)

      const afterHost = manager.getRoom(code)
      expect(afterHost.ok).toBe(true)
      if (!afterHost.ok) return
      expect(afterHost.data.hostPlayerId).toBe(remaining[0])
      expect(afterHost.data.players.some((p) => p.id === hostId)).toBe(false)
    } else {
      expect(afterCrown.data.hostPlayerId).not.toBe(crownId)
    }
  })

  it("closes an open full-kick cleanly if the match finishes before the timer expires", () => {
    const evicted: string[] = []
    const { manager, code, hostId, playerBId, playerCId, playerDId } =
      startedFourPlayerRoom({
        onPlayerEvicted: (event) => evicted.push(event.playerId),
      })

    // Soft-kick C
    const soft = manager.startVoteKick(code, hostId, playerCId)
    if (!soft.ok) throw new Error("soft failed")
    manager.castVoteKick(
      code,
      playerBId,
      soft.data.voteKick.activeVoteKickId!,
      "yes"
    )
    vi.advanceTimersByTime(25_000)

    // Start full-kick on C (yes votes already have majority: host + B)
    const full = manager.startVoteKick(code, hostId, playerCId)
    if (!full.ok) throw new Error("full failed")
    const fullId = full.data.voteKick.activeVoteKickId!
    manager.castVoteKick(code, playerBId, fullId, "yes")

    // Eliminate remaining players to finish the match before full-kick resolves
    // (each drawOne hits mercyHandLimit 5 since startingHandSize is 5)
    for (let step = 0; step < 3; step += 1) {
      const current = manager.getRoom(code)
      if (!current.ok || current.data.status === "finished") break
      const turnId = current.data.game?.turnPlayerId
      if (!turnId) break
      manager.drawOne(code, turnId)
    }
    expect(manager.getRoom(code)).toMatchObject({
      ok: true,
      data: { status: "finished" },
    })

    // Timer expires after match finished — should close cleanly without evicting C
    vi.advanceTimersByTime(25_000)
    const after = manager.getRoom(code)
    expect(after.ok).toBe(true)
    if (!after.ok) return
    expect(evicted).toEqual([])
    expect(after.data.voteKick.activeVoteKickId).toBeNull()
    expect(after.data.players.some((p) => p.id === playerCId)).toBe(true)
    expect(
      after.data.chatMessages.find((m) => m.id === fullId)?.voteKick
    ).toMatchObject({ status: "failed", result: "not-kicked" })
    expect(after.data.voteKick.cooldowns).toEqual([])
    expect(playerDId).toBeTruthy()
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm vitest run apps/server/src/room-manager.test.ts`
Expected: FAIL because `RoomManager` rejects already vote-kicked targets and lacks `fullKickBlockedSessionIds` / `onPlayerEvicted`.

- [ ] **Step 3: Implement server full vote-kick in `apps/server/src/room-manager.ts` and `apps/server/src/index.ts`**

In `apps/server/src/room-manager.ts`:
1. Import `removeFullKickedPlayer` and `type VoteKickKind` from `@workspace/game`.
2. Add constant:
```ts
const FULL_KICK_EVICTION_MESSAGE =
  "You were removed from this room for this match. You can rejoin after this match ends."
```
3. Add `fullKickBlockedSessionIds: Set<string>` to `ManagedRoom` (initialized as `new Set()` in `createRoom`).
4. Add `PlayerEvictionEvent` type and `onPlayerEvicted?: (event: PlayerEvictionEvent) => void` to `RoomManagerOptions` and `RoomManager` class field/constructor:
```ts
export type PlayerEvictionEvent = {
  code: string
  playerId: string
  playerName: string
  socketIds: string[]
  reason: "full-kicked"
  message: string
}
```
5. In `joinRoom`: right after validating `sessionId`, add:
```ts
    if (room.fullKickBlockedSessionIds.has(sessionId)) {
      return fail("full-kicked-player", FULL_KICK_EVICTION_MESSAGE)
    }
```
6. Update `validateVoteKickTarget` to return `CommandResult<VoteKickKind>`:
```ts
function validateVoteKickTarget(
  room: ManagedRoom,
  targetPlayerId: string
): CommandResult<VoteKickKind> {
  if (room.status === "lobby") {
    return ok(
      room.lobbyVoteKickedPlayerIds.has(targetPlayerId) ? "full" : "soft"
    )
  }

  if (!room.gameState?.playerOrder.includes(targetPlayerId)) {
    return fail("player-not-found", "That player is not part of this match.")
  }
  const publicTarget = projectPublicGame(
    room.gameState,
    gameContext(room)
  ).players.find((playerState) => playerState.playerId === targetPlayerId)
  if (!publicTarget)
    return fail("player-not-found", "That player is not part of this match.")
  if (publicTarget.voteKicked) {
    return ok("full")
  }
  if (
    publicTarget.eliminated ||
    publicTarget.winnerPlacement ||
    publicTarget.waiting
  ) {
    return fail(
      "vote-kick-target-ineligible",
      "Choose an active or vote-kicked player to vote-kick."
    )
  }
  return ok("soft")
}
```
7. In `startVoteKick`: use `const kickKind = targetValidation.data`, set `kind: kickKind` on `poll`, and set message body:
```ts
      body:
        kickKind === "full"
          ? `Full kick ${target.name}?`
          : `Kick ${target.name}?`,
```
8. Update `resolveVoteKick`:
```ts
  private resolveVoteKick(
    code: string,
    voteKickId: string
  ): CommandResult<RoomSnapshot> {
    const room = this.getManagedRoom(code)
    if (!room) return fail("room-not-found", "That room code does not exist.")

    const message = voteKickMessage(room, voteKickId)
    const poll = message?.voteKick
    if (!message || !poll || poll.status !== "open") return ok(snapshot(room))

    const kind: VoteKickKind = poll.kind ?? "soft"
    const yesCount = poll.votes.filter((vote) => vote.choice === "yes").length
    const passed = yesCount > poll.eligibleVoterIds.length / 2
    const resolvedAtMs = Date.now()
    const resolvedAt = new Date(resolvedAtMs).toISOString()

    const closePoll = (
      status: "passed" | "failed",
      result: "kicked" | "full-kicked" | "not-kicked"
    ) => {
      message.voteKick = projectVoteKickPoll({
        ...poll,
        kind,
        status,
        result,
        resolvedAt,
      })
      room.activeVoteKickId =
        room.activeVoteKickId === voteKickId ? null : room.activeVoteKickId
      const timer = room.voteKickTimersById.get(voteKickId)
      if (timer) clearTimeout(timer)
      room.voteKickTimersById.delete(voteKickId)
      touch(room, resolvedAt)
    }

    const target = findPlayer(room, poll.targetPlayerId)
    const matchFinished =
      room.status === "finished" ||
      (room.status === "playing" &&
        (!room.gameState || room.gameState.turnPlayerId === null))
    const staleFullTarget =
      kind === "full" && !isVoteKicked(room, poll.targetPlayerId)
    if (!target || matchFinished || staleFullTarget) {
      closePoll("failed", "not-kicked")
      return ok(snapshot(room))
    }

    let eviction: PlayerEvictionEvent | null = null

    if (passed) {
      if (kind === "full") {
        if (room.status === "playing" && room.gameState) {
          const removed = removeFullKickedPlayer(
            room.gameState,
            gameContext(room),
            poll.targetPlayerId
          )
          if (!removed.ok) {
            closePoll("failed", "not-kicked")
            return ok(snapshot(room))
          }
          settlePartyChoices(room.gameState, gameContext(room))
          syncRoomStatus(room)
          this.schedulePartyChoices(room)
        }
        eviction = this.evictPlayerFromRoom(room, target)
      } else if (room.status === "lobby") {
        room.lobbyVoteKickedPlayerIds.add(poll.targetPlayerId)
        target.ready = false
      } else if (room.gameState) {
        const result = applyVoteKickPlayer(
          room.gameState,
          gameContext(room),
          poll.targetPlayerId
        )
        if (!result.ok) {
          closePoll("failed", "not-kicked")
          return ok(snapshot(room))
        }
        settlePartyChoices(room.gameState, gameContext(room))
        syncRoomStatus(room)
        this.schedulePartyChoices(room)
      }
    } else {
      room.voteKickCooldownExpiresAtByTargetId.set(
        poll.targetPlayerId,
        resolvedAtMs + VOTE_KICK_COOLDOWN_MS
      )
    }

    closePoll(
      passed ? "passed" : "failed",
      passed ? (kind === "full" ? "full-kicked" : "kicked") : "not-kicked"
    )
    if (eviction) this.onPlayerEvicted?.(eviction)
    return ok(snapshot(room))
  }
```
9. Add `evictPlayerFromRoom` method on `RoomManager` and `pickNextHostPlayerId` helper:
```ts
  private evictPlayerFromRoom(
    room: ManagedRoom,
    target: Player
  ): PlayerEvictionEvent {
    const socketIds = Array.from(
      room.connectionIdsByPlayerId.get(target.id) ?? []
    )
    room.connectionIdsByPlayerId.delete(target.id)

    for (const [sessionId, mappedPlayerId] of room.sessionToPlayerId) {
      if (mappedPlayerId !== target.id) continue
      room.sessionToPlayerId.delete(sessionId)
      room.fullKickBlockedSessionIds.add(sessionId)
    }

    this.clearChatTyping(room, target.id)
    room.players = room.players.filter((player) => player.id !== target.id)
    room.lobbyVoteKickedPlayerIds.delete(target.id)
    room.voteKickCooldownExpiresAtByTargetId.delete(target.id)
    room.lastChatAtByPlayerId.delete(target.id)
    room.lastReactionAt.delete(target.id)
    room.lastTypingAt.delete(target.id)
    room.lastAvatarEmojiReactionAtByPlayerId.delete(target.id)

    if (room.hostPlayerId === target.id) {
      room.hostPlayerId = pickNextHostPlayerId(room)
    }
    if (room.crownPlayerId === target.id) {
      room.crownPlayerId = null
    }

    return {
      code: room.code,
      playerId: target.id,
      playerName: target.name,
      socketIds,
      reason: "full-kicked",
      message: FULL_KICK_EVICTION_MESSAGE,
    }
  }
```
And helper:
```ts
function pickNextHostPlayerId(room: ManagedRoom): string | null {
  const bySeat = room.players.slice().sort((a, b) => a.seat - b.seat)
  const preferred =
    bySeat.find((p) => p.connected && !isVoteKicked(room, p.id)) ??
    bySeat.find((p) => p.connected) ??
    bySeat[0]
  return preferred?.id ?? null
}
```
10. In `syncRoomStatus`: when `room.gameState?.turnPlayerId === null`, clear `room.fullKickBlockedSessionIds.clear()` right after setting `room.status = "finished"`.

11. In `apps/server/src/index.ts`, wire `onPlayerEvicted` into `new RoomManager({ ... })`:
```ts
  onPlayerEvicted: ({ code, playerId, socketIds, reason, message }) => {
    for (const socketId of socketIds) {
      const targetSocket = io.sockets.sockets.get(socketId)
      if (!targetSocket) continue
      voice.release(targetSocket)
      targetSocket.emit("room:evicted", {
        roomCode: code,
        reason,
        message,
      })
      targetSocket.leave(code)
      targetSocket.data.roomCode = undefined
      targetSocket.data.playerId = undefined
    }
    io.to(code).emit("room:event", {
      type: "player-left",
      playerId,
    })
  },
```
(Note: `io` and `voice` are initialized in module scope before any vote-kick timer fires, matching how `onChatTypingUpdated` already references `io` and `clearExpiredRoomRuntimeState` references `voice` and `io`.)

- [ ] **Step 4: Run server tests to verify they pass**

Run: `pnpm vitest run apps/server/src/room-manager.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add apps/server/src/room-manager.ts apps/server/src/index.ts apps/server/src/room-manager.test.ts
git commit -m "feat(server): support full vote-kick eviction, host transfer, and match rejoin block"
```

---

### Task 3: Web Vote-Kick UI, Red Bottom-Sorted Targets, Full-Kick Poll & Evicted Screen (`apps/web`)

**Files:**
- Create: `apps/web/src/components/vote-kick.tsx`
- Modify: `apps/web/src/routes/room.$roomCode.tsx:1-75,130-165,260-445,660-705,1010-1040,4065-4095,4315-4345,4995-5075,5380-5465,5560-5595,5850-6015,6765-6825`
- Create: `apps/web/src/components/vote-kick.test.tsx`

**Interfaces:**
- Consumes: `Player`, `RoomEvictedEvent`, `RoomSnapshot`, `VoteKickChoice`, `VoteKickPoll` from `@workspace/game`; `Button` from `@workspace/ui/components/button`.
- Produces (exported from `apps/web/src/components/vote-kick.tsx`):
  - `export type VoteKickTarget = { player: Player; cooldownExpiresAt: string | null; isVoteKicked: boolean }`
  - `export function canPlayerStartVoteKick(room: RoomSnapshot | null, playerId: string): boolean`
  - `export function voteKickTargetsForRoom(room: RoomSnapshot | null, selfPlayerId: string): Array<VoteKickTarget>`
  - `export function VoteKickTargetTray(props: { targets: Array<VoteKickTarget>; avatarUrls: Map<string, string>; fallbackAvatarUrl: string; onSelect: (targetPlayerId: string) => void })`
  - `export function VoteKickPollBubble(props: { poll: VoteKickPoll; players: Array<Player>; avatarUrls: Map<string, string>; fallbackAvatarUrl: string; selfPlayerId: string; onVote?: (voteKickId: string, choice: VoteKickChoice) => void })`
  - `export function EvictedFromRoomScreen(props: { roomCode: string; message: string; rejoining?: boolean; onTryRejoin: () => void })`

- [ ] **Step 1: Write the failing web tests in `apps/web/src/components/vote-kick.test.tsx`**

```tsx
import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import {
  createDefaultHouseRules,
  createGame,
  projectPlayerGame,
  projectPublicGame,
  voteKickPlayer,
  type Player,
  type RoomSnapshot,
  type VoteKickPoll,
} from "@workspace/game"
import {
  EvictedFromRoomScreen,
  VoteKickPollBubble,
  VoteKickTargetTray,
  voteKickTargetsForRoom,
} from "./vote-kick"
import { Route } from "../routes/room.$roomCode"

const socketHandlers = vi.hoisted(
  () => new Map<string, Set<(...args: unknown[]) => void>>()
)
const fixture = vi.hoisted(() => ({
  join: {} as object,
  joinError: null as { code: string; message: string } | null,
}))

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: object) => ({
    ...options,
    useParams: () => ({ roomCode: "KICK01" }),
  }),
}))
vi.mock("@/lib/realtime", () => {
  const socket = {
    connected: true,
    id: "kick-socket",
    connect: vi.fn(),
    on: vi.fn((event: string, fn: (...args: unknown[]) => void) => {
      const set = socketHandlers.get(event) ?? new Set()
      set.add(fn)
      socketHandlers.set(event, set)
    }),
    off: vi.fn((event: string, fn: (...args: unknown[]) => void) => {
      socketHandlers.get(event)?.delete(fn)
    }),
    emit: vi.fn((event: string, ...args: unknown[]) => {
      const ack = args.at(-1)
      if (typeof ack !== "function") return
      if (event === "room:join") {
        if (fixture.joinError) {
          ack({ ok: false, error: fixture.joinError })
        } else {
          ack({ ok: true, data: fixture.join })
        }
      }
    }),
    timeout: () => ({ volatile: { emit: vi.fn() } }),
    volatile: { emit: vi.fn() },
  }
  return {
    getGameSocket: () => socket,
    getRoomPreview: () => new Promise(() => {}),
    searchGifs: vi.fn(),
  }
})
vi.mock("@/lib/use-room-voice", () => ({
  useRoomVoice: () => ({
    enabled: false,
    connecting: false,
    muted: false,
    error: null,
    voiceStates: {},
    remoteStreamsByPlayerId: {},
    connectionIssues: {},
  }),
  logRoomVoiceDebug: vi.fn(),
}))
vi.mock("@/lib/sound", () => ({
  playFx: vi.fn(),
  playCardSound: vi.fn(),
  playShuffleSound: vi.fn(),
  playTurnAlert: vi.fn(),
  playWinnerSound: vi.fn(),
  isSfxEnabled: () => false,
  setSfxEnabled: vi.fn(),
  startSoundSystem: vi.fn(),
}))
vi.mock("@/components/voice-filter-picker", () => ({
  VoiceFilterPicker: () => null,
}))

function makePlayers(names: string[]): Player[] {
  return names.map((name, index) => ({
    id: name.toLowerCase(),
    name,
    seat: index + 1,
    ready: true,
    connected: true,
    joinedAt: "2026-12-29T00:00:00.000Z",
    lastSeenAt: "2026-12-29T00:00:00.000Z",
  }))
}

function makeRoom(overrides?: Partial<RoomSnapshot>): RoomSnapshot {
  const players = overrides?.players ?? makePlayers(["Alice", "Bob", "Cara", "Dan"])
  return {
    code: "KICK01",
    status: "lobby",
    hostPlayerId: players[0]?.id ?? null,
    crownPlayerId: null,
    nextMatchDirection: 1,
    players,
    chatMessages: [],
    voteKick: {
      activeVoteKickId: null,
      lobbyVoteKickedPlayerIds: [],
      cooldowns: [],
    },
    houseRules: createDefaultHouseRules(),
    game: null,
    version: 1,
    createdAt: "2026-12-29T00:00:00.000Z",
    updatedAt: "2026-12-29T00:00:00.000Z",
    ...overrides,
  }
}

describe("voteKickTargetsForRoom", () => {
  it("puts vote-kicked players at the bottom in lobby", () => {
    const room = makeRoom({
      voteKick: {
        activeVoteKickId: null,
        lobbyVoteKickedPlayerIds: ["bob"],
        cooldowns: [],
      },
    })
    const targets = voteKickTargetsForRoom(room, "alice")
    expect(targets.map((t) => [t.player.id, t.isVoteKicked])).toEqual([
      ["cara", false],
      ["dan", false],
      ["bob", true],
    ])
  })

  it("includes vote-kicked players last during a match and hides eliminated/waiting/winner players", () => {
    const players = makePlayers(["Alice", "Bob", "Cara", "Dan", "Eve"])
    const context = { players, houseRules: createDefaultHouseRules() }
    const game = createGame(context)
    voteKickPlayer(game, context, "bob")
    game.eliminatedPlayerIds.push("cara")
    game.waitingPlayerIds.push("eve")
    const room = makeRoom({
      status: "playing",
      players,
      game: projectPublicGame(game, context),
    })

    const targets = voteKickTargetsForRoom(room, "alice")
    expect(targets.map((t) => [t.player.id, t.isVoteKicked])).toEqual([
      ["dan", false],
      ["bob", true],
    ])
  })
})

describe("vote-kick UI components", () => {
  let root: Root
  let container: HTMLDivElement

  beforeEach(() => {
    vi.useFakeTimers()
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
    socketHandlers.clear()
    fixture.joinError = null
    container = document.createElement("div")
    document.body.append(container)
    root = createRoot(container)
  })

  afterEach(async () => {
    await act(() => root.unmount())
    container.remove()
    localStorage.clear()
    vi.restoreAllMocks()
    vi.useRealTimers()
  })

  it("renders vote-kicked players last with red names and Full kick badge in VoteKickTargetTray", async () => {
    const room = makeRoom({
      voteKick: {
        activeVoteKickId: null,
        lobbyVoteKickedPlayerIds: ["bob"],
        cooldowns: [],
      },
    })
    const targets = voteKickTargetsForRoom(room, "alice")
    const onSelect = vi.fn()

    await act(() =>
      root.render(
        <VoteKickTargetTray
          targets={targets}
          avatarUrls={new Map()}
          fallbackAvatarUrl="/avatar.png"
          onSelect={onSelect}
        />
      )
    )

    const buttons = Array.from(container.querySelectorAll("button"))
    expect(buttons.map((b) => b.textContent)).toEqual([
      "Cara",
      "Dan",
      "BobFull kick",
    ])
    const bobName = buttons[2]?.querySelector("span")
    expect(bobName?.className).toContain("text-red-")

    await act(() => buttons[2]?.click())
    expect(onSelect).toHaveBeenCalledWith("bob")
  })

  it("renders Full kick title and Full kicked result in VoteKickPollBubble", async () => {
    const poll: VoteKickPoll = {
      id: "poll-1",
      kind: "full",
      initiatorPlayerId: "alice",
      initiatorPlayerName: "Alice",
      targetPlayerId: "bob",
      targetPlayerName: "Bob",
      status: "passed",
      result: "full-kicked",
      eligibleVoterIds: ["alice", "cara"],
      votes: [
        { playerId: "alice", choice: "yes", votedAt: "2026-12-29T00:00:00.000Z" },
        { playerId: "cara", choice: "yes", votedAt: "2026-12-29T00:00:01.000Z" },
      ],
      yesCount: 2,
      noCount: 0,
      createdAt: "2026-12-29T00:00:00.000Z",
      closesAt: "2026-12-29T00:00:25.000Z",
      resolvedAt: "2026-12-29T00:00:25.000Z",
    }

    await act(() =>
      root.render(
        <VoteKickPollBubble
          poll={poll}
          players={makePlayers(["Alice", "Cara"])}
          avatarUrls={new Map()}
          fallbackAvatarUrl="/avatar.png"
          selfPlayerId="alice"
        />
      )
    )

    expect(container.textContent).toContain("Full kick Bob?")
    expect(container.textContent).toContain("Full kicked")
  })

  it("renders EvictedFromRoomScreen with Back to Home link and Try rejoining action", async () => {
    const onTryRejoin = vi.fn()
    await act(() =>
      root.render(
        <EvictedFromRoomScreen
          roomCode="KICK01"
          message="You were removed from this room for this match. You can rejoin after this match ends."
          onTryRejoin={onTryRejoin}
        />
      )
    )

    expect(container.textContent).toContain("Removed from room")
    expect(container.querySelector('a[href="/"]')?.textContent).toContain(
      "Back to Home"
    )
    const rejoinBtn = Array.from(container.querySelectorAll("button")).find(
      (btn) => btn.textContent?.includes("Try rejoining")
    )
    expect(rejoinBtn).toBeTruthy()
    await act(() => rejoinBtn?.click())
    expect(onTryRejoin).toHaveBeenCalledTimes(1)
  })

  it("switches RoomPage to the Removed from room notice when room:evicted arrives", async () => {
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        disconnect() {}
      }
    )
    vi.stubGlobal("matchMedia", () => ({
      matches: false,
      addEventListener() {},
      removeEventListener() {},
    }))
    localStorage.setItem("uno-no-mercy:player-name", "Alice")
    localStorage.setItem("uno-no-mercy:active-room-code", "KICK01")

    const players = makePlayers(["Alice", "Bob", "Cara"])
    const context = { players, houseRules: createDefaultHouseRules() }
    const game = createGame(context)
    fixture.join = {
      player: players[0],
      playerGame: { ...projectPlayerGame(game, context, "alice"), roomVersion: 1 },
      playerSocial: null,
      room: makeRoom({
        status: "playing",
        players,
        game: projectPublicGame(game, context),
      }),
    }

    const Component = (Route as unknown as { component: () => React.ReactNode })
      .component
    await act(() => root.render(<Component />))

    const handlers = socketHandlers.get("room:evicted")
    expect(handlers?.size).toBeGreaterThan(0)
    await act(() => {
      for (const fn of handlers ?? []) {
        fn({
          roomCode: "KICK01",
          reason: "full-kicked",
          message:
            "You were removed from this room for this match. You can rejoin after this match ends.",
        })
      }
    })

    expect(container.textContent).toContain("Removed from room")
    expect(container.textContent).toContain(
      "You were removed from this room for this match."
    )
    expect(localStorage.getItem("uno-no-mercy:active-room-code")).toBe("")
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm vitest run apps/web/src/components/vote-kick.test.tsx`
Expected: FAIL because `./vote-kick` does not exist yet.

- [ ] **Step 3: Create `apps/web/src/components/vote-kick.tsx` and wire it in `apps/web/src/routes/room.$roomCode.tsx`**

Create `apps/web/src/components/vote-kick.tsx`:
```tsx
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
          <SportShoe className="size-3" strokeWidth={1.9} />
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
                  "flex min-h-10 items-center gap-2.5 rounded-lg border px-2 py-1.5 text-left transition-[background-color,border-color,color,scale] duration-200 ease-[cubic-bezier(0.2,0,0,1)] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-55 " +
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
      disabled={disabled}
      onClick={() => onVote?.(poll.id, choice)}
      className="group w-full rounded-lg px-0.5 py-1 text-left transition-[background-color] duration-200 ease-[cubic-bezier(0.2,0,0,1)] outline-none group-enabled:hover:bg-white/[0.04] disabled:cursor-default"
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
          {selected && <Check className="size-2.5" strokeWidth={3.25} />}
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
            <SportShoe className="size-5" strokeWidth={1.8} />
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

        <p className="mt-4 text-sm leading-6 text-white/68">{message}</p>

        <div className="mt-6 flex flex-wrap items-center gap-2.5">
          <a
            href="/"
            className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-white px-4 text-sm font-medium text-neutral-950 shadow-[0_10px_22px_rgba(0,0,0,0.22)] transition-[background-color,opacity,scale] hover:bg-white/86 active:scale-[0.96]"
          >
            <Home className="size-4" />
            Back to Home
          </a>
          <Button
            type="button"
            variant="outline"
            disabled={rejoining}
            onClick={onTryRejoin}
            className="h-10 rounded-lg border-white/14 bg-white/[0.05] px-4 text-sm text-white/86 hover:bg-white/[0.09]"
          >
            <RotateCw className={rejoining ? "size-4 animate-spin" : "size-4"} />
            {rejoining ? "Checking..." : "Try rejoining"}
          </Button>
        </div>
      </section>
    </main>
  )
}
```

In `apps/web/src/routes/room.$roomCode.tsx`:
1. Import `RoomEvictedEvent` from `@workspace/game`, and import `EvictedFromRoomScreen`, `VoteKickPollBubble`, `VoteKickTargetTray`, `canPlayerStartVoteKick`, `voteKickTargetsForRoom`, `type VoteKickTarget` from `@/components/vote-kick`.
2. Remove the old duplicate local `VoteKickTarget`, `VoteKickTargetTray`, `VoteKickPollBubble`, `VoteKickOptionRow`, `canPlayerStartVoteKick`, and `voteKickTargetsForRoom` definitions (keeping `useSecondTick` only if still used elsewhere in `room.$roomCode.tsx` — check with grep before deleting!).
3. Add `const [evictedNotice, setEvictedNotice] = useState<string | null>(null)` to `RoomPage`.
4. In `applyJoinSuccess`, clear `setEvictedNotice(null)`.
5. In `applyJoinFailure(nextError)`:
   ```ts
   if (nextError.code === "full-kicked-player") {
     clearJoinedRoom()
     setEvictedNotice(nextError.message)
     return
   }
   ```
6. In the socket `useEffect`: register `handleEvicted(event: RoomEvictedEvent)`:
   ```ts
   function handleEvicted(event: RoomEvictedEvent) {
     if (event.roomCode !== normalizedRoomCode) return
     clearJoinedRoom()
     setEvictedNotice(event.message)
   }
   ```
   Attach `activeSocket.on("room:evicted", handleEvicted)` and detach `activeSocket.off("room:evicted", handleEvicted)` in cleanup.
7. In `RoomPage` render right before `if (!player)`:
   ```tsx
   if (!player && evictedNotice) {
     return (
       <>
         {audioOutputs}
         <EvictedFromRoomScreen
           roomCode={normalizedRoomCode}
           message={evictedNotice}
           rejoining={joining}
           onTryRejoin={() => {
             const candidateName = (playerName || getSavedPlayerName()).trim()
             if (!candidateName) {
               setEvictedNotice(null)
               return
             }
             joinRoom(candidateName)
           }}
         />
       </>
     )
   }
   ```
8. In `ChatComposer` (line ~5064), pass `avatarUrls` (already computed from `players`) and `fallbackAvatarUrl={PLAYER_AVATARS[0]}` to `<VoteKickTargetTray />`.
9. In `ChatMessageBubble` (line ~5576), compute `avatarsByPlayerId(roomCode, players)` and pass `avatarUrls` and `fallbackAvatarUrl={PLAYER_AVATARS[0]}` to `<VoteKickPollBubble />`.

- [ ] **Step 4: Run web tests to verify they pass**

Run: `pnpm vitest run apps/web/src/components/vote-kick.test.tsx apps/web/src/components/room-shortcuts.test.tsx apps/web/src/components/chat-controls.test.tsx`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/components/vote-kick.tsx apps/web/src/components/vote-kick.test.tsx apps/web/src/routes/room.\$roomCode.tsx
git commit -m "feat(web): add red bottom-sorted full vote-kick targets, poll UI, and evicted screen"
```

---

### Task 4: CLI & Mobile Eviction Handling + Documentation (`apps/cli`, `apps/mobile`, `CONTEXT.md`, `docs/vote-kick-spec.md`)

**Files:**
- Modify: `apps/cli/src/client.ts:155-175`
- Modify: `apps/cli/src/test-fixture.ts:15-35`
- Modify: `apps/cli/src/vote-controls.test.ts:175-207`
- Modify: `apps/mobile/src/app/room/[roomCode].tsx:355-390`
- Modify: `CONTEXT.md:38-48`
- Modify: `docs/vote-kick-spec.md:1-58`

**Interfaces:**
- Consumes: `ServerToClientEvents["room:evicted"]` (`RoomEvictedEvent`), `VoteKickPoll.kind`, `VoteKickResult` (`"full-kicked"`).
- Produces:
  - CLI `UnoClient` clears `joinedSocketId`, `target`, `room`, `player`, `self`, `squad` and emits `notice` `{ type: "evicted", event }` on `"room:evicted"`.
  - Mobile `RoomScreen` clears `player`, `room`, `playerGame` and sets error message on `"room:evicted"`.
  - Updated `CONTEXT.md` and `docs/vote-kick-spec.md` reflecting two-stage Soft + Full Vote-Kick.

- [ ] **Step 1: Write the failing CLI test in `apps/cli/src/vote-controls.test.ts`**

Append to `apps/cli/src/vote-controls.test.ts`:
```ts
it("supports vote-read/vote-cast on full-kick polls and clears state when evicted", async () => {
  const a = f.client(200),
    b = f.client(200),
    c = f.client(200)
  await a.execute({ action: "create", name: "Initiator" })
  const code = a.status().room!.code
  await b.execute({ action: "join", code, name: "Voter" })
  await c.execute({ action: "join", code, name: "Target" })
  const targetId = c.status().playerId!

  // Stage 1: soft-kick Target in lobby
  const soft = f.manager.startVoteKick(code, a.status().playerId!, targetId)
  if (!soft.ok) throw new Error(soft.error.message)
  const softId = soft.data.voteKick.activeVoteKickId!
  f.publish(code, soft.data)
  await expect.poll(() => b.status().pending.voteKick?.actionable).toBe(true)
  await b.execute({ action: "vote-cast", voteKickId: softId, choice: "yes" })
  f.resolveVoteKick(code, softId)
  await expect
    .poll(() => b.status().room?.voteKick.lobbyVoteKickedPlayerIds)
    .toEqual([targetId])

  // Stage 2: full-kick Target in lobby
  const full = f.manager.startVoteKick(code, a.status().playerId!, targetId)
  if (!full.ok) throw new Error(full.error.message)
  const fullId = full.data.voteKick.activeVoteKickId!
  f.publish(code, full.data)
  await expect.poll(() => b.status().pending.voteKick?.actionable).toBe(true)
  await expect(b.execute({ action: "vote-read" })).resolves.toMatchObject({
    poll: { id: fullId, kind: "full", targetPlayerName: "Target" },
    actionable: true,
  })
  await b.execute({ action: "vote-cast", voteKickId: fullId, choice: "yes" })

  const notices: unknown[] = []
  c.on("notice", (notice) => notices.push(notice))
  f.resolveVoteKick(code, fullId)

  await expect.poll(() => c.status().room).toBeNull()
  expect(c.status().playerId).toBeNull()
  expect(notices).toContainEqual(
    expect.objectContaining({
      type: "evicted",
      event: expect.objectContaining({
        roomCode: code,
        reason: "full-kicked",
      }),
    })
  )
  await expect(
    b.execute({ action: "vote-read", voteKickId: fullId })
  ).resolves.toMatchObject({
    open: false,
    poll: { kind: "full", status: "passed", result: "full-kicked" },
  })
})
```

- [ ] **Step 2: Run CLI test to verify it fails**

Run: `pnpm vitest run apps/cli/src/vote-controls.test.ts`
Expected: FAIL because `f.resolveVoteKick` does not exist yet and `UnoClient` does not handle `"room:evicted"`.

- [ ] **Step 3: Implement CLI & Mobile `"room:evicted"` handling and update docs**

In `apps/cli/src/test-fixture.ts`:
1. Pass `onPlayerEvicted` to `new RoomManager({ ... })`:
```ts
    onPlayerEvicted: ({ code, playerId, socketIds, reason, message }) => {
      for (const socketId of socketIds) {
        const targetSocket = io.sockets.sockets.get(socketId)
        if (!targetSocket) continue
        targetSocket.emit("room:evicted", { roomCode: code, reason, message })
        targetSocket.leave(code)
        targetSocket.data.roomCode = undefined
        targetSocket.data.playerId = undefined
      }
      io.to(code).emit("room:event", { type: "player-left", playerId })
    },
```
2. Expose `resolveVoteKick(code: string, voteKickId: string)` on the returned fixture object (right alongside `bumpVersion`):
```ts
    resolveVoteKick(code: string, voteKickId: string) {
      const resolved = (
        manager as unknown as {
          resolveVoteKick(
            roomCode: string,
            id: string
          ): CommandResult<RoomSnapshot>
        }
      ).resolveVoteKick(code, voteKickId)
      if (!resolved.ok) throw new Error(resolved.error.message)
      publish(code, resolved.data)
      return resolved.data
    },
```

In `apps/cli/src/client.ts`, right after `this.socket.on("room:error", ...)`, add:
```ts
    this.socket.on("room:evicted", (event) => {
      if (this.target?.code && event.roomCode !== this.target.code) return
      this.joinedSocketId = null
      this.target = null
      this.room = null
      this.roomClock = null
      this.player = null
      this.self = null
      this.squad.clear()
      this.emit("notice", { type: "evicted", event })
      this.changed("state")
    })
```

In `apps/mobile/src/app/room/[roomCode].tsx`, import `RoomEvictedEvent` from `@workspace/game` and inside the socket `useEffect` add:
```ts
    function handleEvicted(event: RoomEvictedEvent) {
      if (event.roomCode !== roomCode) return;
      setPlayer(null);
      setRoom(null);
      setPlayerGame(null);
      setError(event.message);
    }
```
Attach `activeSocket.on('room:evicted', handleEvicted)` and detach `activeSocket.off('room:evicted', handleEvicted)` in cleanup.

In `CONTEXT.md`, update the **Vote-Kick** / **Vote-Kicked Player** entries and add **Full Vote-Kick**:
```markdown
**Vote-Kick**:
A public vote that seated participants use to make an active player inactive for the current match, or for the upcoming match when started from the lobby (soft kick). Vote-kicking an already Vote-Kicked Player starts a **Full Vote-Kick**.
_Avoid_: Ban, host kick

**Vote-Kicked Player**:
A seated player made inactive by a passed Vote-Kick. A Vote-Kicked Player remains socially present, cannot participate in gameplay or Vote-Kicks until the Vote-Kick effect clears, is visually marked as vote-kicked, and remains targetable for a Full Vote-Kick.
_Avoid_: Banned player, spectator

**Full Vote-Kick**:
A second-stage public vote targeting an already Vote-Kicked Player that removes them completely from the room and table UI, disconnects their room session, and blocks their session from rejoining until the current (or upcoming) match finishes.
_Avoid_: Permanent ban, soft kick
```

In `docs/vote-kick-spec.md`, update the target picker lines (`Inactive players and already vote-kicked players are hidden from the target picker.`) and append the Full Vote-Kick section:
```markdown
- Eliminated, winner-finished, and waiting players are hidden from the target picker.
- Already Vote-Kicked Players remain visible in the target picker, grouped at the bottom of the list with their names styled in red and labeled `Full kick`.

## Full Vote-Kick (second stage)

- Starting a Vote-Kick against an already Vote-Kicked Player (in the lobby or during a match) creates a Full Vote-Kick poll (`Full kick {playerName}?`).
- Full Vote-Kicks follow the same voting rules as soft Vote-Kicks: 25-second window, >50% of snapshotted eligible non-vote-kicked seated voters excluding the target, one open poll per room, and a 60-second same-target cooldown if the vote fails.
- Passing a soft Vote-Kick does not apply a cooldown, allowing the table to start a Full Vote-Kick immediately if needed.
- When a Full Vote-Kick passes:
  - The target is permanently removed from the room (`room.players`) and current match (`game.playerOrder`), disappearing completely from the desk/table UI, lobby list, mentions, and support squads.
  - All active sockets for that player are disconnected from voice and removed from the room with a `room:evicted` notice (`Removed from room`) offering `Back to Home` and `Try rejoining`.
  - If the removed player held host, host transfers to the next seated player (preferring connected, non-vote-kicked, lowest seat). If they held the crown, the crown clears and next-match control falls back to the host.
  - The removed player's session is blocked from rejoining (`full-kicked-player`) until the current match finishes (or, for a lobby Full Vote-Kick, until the upcoming match finishes), after which they may rejoin as a new player.
  - If a match finishes before an open Full Vote-Kick resolves, the poll closes cleanly as `Not kicked` without removing the player or setting a cooldown.
```

- [ ] **Step 4: Run CLI tests, full typecheck, and full test suite**

Run:
```bash
pnpm vitest run apps/cli/src/vote-controls.test.ts
pnpm typecheck
pnpm test
```
Expected: All unit, component, CLI, and server tests PASS and `pnpm typecheck` exits 0.

- [ ] **Step 5: Commit**

```bash
git add apps/cli/src/client.ts apps/cli/src/test-fixture.ts apps/cli/src/vote-controls.test.ts apps/mobile/src/app/room/\[roomCode\].tsx CONTEXT.md docs/vote-kick-spec.md
git commit -m "feat(cli,mobile,docs): handle full vote-kick eviction and update specs"
```
