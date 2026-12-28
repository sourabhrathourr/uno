# Full Vote-Kick (Two-Stage Room Removal) Design

## Problem

Today, Vote-Kick performs only a soft kick: a vote-kicked player becomes inactive for the match (or upcoming match when started from the lobby), but remains seated in the room, visible on the desk/table with a `Vote-kicked` card, and able to stay in social channels.

Players need a second-stage **Full Vote-Kick** so that if an already vote-kicked player continues to be unwanted in the room, the table can vote-kick them a second time to fully remove them from the room and the desk UI for the rest of the match.

## Goals

- Keep the existing first-stage Vote-Kick (soft kick) behavior intact: player becomes vote-kicked, stays in the room, and remains visible on the desk marked as `Vote-kicked`.
- Keep already vote-kicked players listed inside the Kick target picker UI, placed **at the bottom** of the list with their names styled in **red**.
- Allow seated, non-vote-kicked players to start a second Vote-Kick (Full Kick) against any currently vote-kicked player in both the **lobby** and **during a match**.
- When a Full Kick passes, completely remove the target from the room (`room.players` and `game.playerOrder`), remove their card/seat from the desk and lobby UI, tear down their active session/voice/social access, and block their session from rejoining until the current (or upcoming) match finishes.
- Show the removed player a clear **"Removed from room"** notice with a **Back to Home** action and a **Try rejoining** action once the match ends.

## Non-Goals

- Permanent IP/account bans across future matches or new rooms.
- Host-only instant kick without a table vote.
- Allowing vote-kicks against players who are inactive for non-vote-kick reasons (eliminated, winner-finished, or waiting).

## Architecture Overview

We extend the existing unified Vote-Kick pipeline (`room:startVoteKick`, `room:castVoteKick`, `VoteKickPoll`) with a server-derived kick kind (`"soft" | "full"`). Clients never choose whether a kick is soft or full; the server derives `kind` strictly from whether the target is currently vote-kicked.

### 1. Shared Types & Realtime Contracts (`packages/game`)

#### `packages/game/src/chat.ts`
- Add `export type VoteKickKind = "soft" | "full"`.
- Extend `VoteKickResult`:
  ```ts
  export type VoteKickResult = "kicked" | "full-kicked" | "not-kicked"
  ```
- Add `kind?: VoteKickKind` to `VoteKickPoll` (always populated by the server on new polls; consumers treat missing `kind` as `"soft"`).

#### `packages/game/src/game.ts`
- Add `"player-full-kicked"` to `GameEventType`.

#### `packages/game/src/realtime.ts`
- Add eviction event payload:
  ```ts
  export type RoomEvictedEvent = {
    roomCode: string
    reason: "full-kicked"
    message: string
  }
  ```
- Add `"room:evicted": (event: RoomEvictedEvent) => void` to `ServerToClientEvents`.

#### `packages/game/src/index.ts`
- Export `VoteKickKind`, `RoomEvictedEvent`, and `removeFullKickedPlayer`.

---

### 2. Game Engine (`packages/game/src/engine.ts`)

Add `removeFullKickedPlayer(game: GameState, context: GameContext, targetPlayerId: string): CommandResult<GameState>`:

1. **Validation:**
   - Reject with `game-finished` if `isGameFinished(game)`.
   - Reject with `player-not-found` if `!game.playerOrder.includes(targetPlayerId)`.
   - Reject with `player-not-vote-kicked` if `!game.voteKickedPlayerIds.includes(targetPlayerId)`.
2. **State removal:**
   - Capture target's display name via `playerName(context, targetPlayerId)` before room removal.
   - End any active `supportLinks` where `supporterPlayerId === targetPlayerId` or `supportedPlayerId === targetPlayerId`.
   - Remove entries in `game.supportHistory` referencing `targetPlayerId` (as supporter or supported) so deleted player IDs never appear in `SupportRecap`.
   - Remove entries in `game.supportRequests` and `game.supportBlocks` referencing `targetPlayerId`.
   - Remove `targetPlayerId` from:
     - `game.playerOrder`
     - `game.voteKickedPlayerIds`
     - `game.eliminatedPlayerIds`, `game.waitingPlayerIds`, `game.unoVulnerablePlayerIds`, `game.unoDeclaredPlayerIds`, `game.tradeUsedPlayerIds` (defensive cleanup)
     - `game.avatarEmojiReactions` (where `playerId === targetPlayerId`)
   - Delete keys `game.handsByPlayerId[targetPlayerId]`, `game.statsByPlayerId[targetPlayerId]`, and `game.partyReceiptsByPlayerId[targetPlayerId]`.
   - Push game event:
     ```ts
     {
       type: "player-full-kicked",
       playerId: targetPlayerId,
       message: `${name} was removed from the room.`,
     }
     ```
3. **Turn invariant:**
   - Because the target was already vote-kicked, they are not `game.turnPlayerId` and have no hand or pending gameplay obligations. Remaining active players and the current turn remain unchanged.

---

### 3. Server Lifecycle (`apps/server/src/room-manager.ts` & `apps/server/src/index.ts`)

#### Room state additions (`ManagedRoom`)
- Add `fullKickBlockedSessionIds: Set<string>` initialized empty on room creation.
- Add optional callback on `RoomManagerOptions`:
  ```ts
  onPlayerEvicted?: (event: {
    code: string
    playerId: string
    playerName: string
    socketIds: string[]
    reason: "full-kicked"
    message: string
  }) => void
  ```

#### Target validation & poll creation (`startVoteKick`)
- Determine target eligibility and `kind`:
  - **In `"lobby"`:**
    - Any other seated player is eligible.
    - If `room.lobbyVoteKickedPlayerIds.has(targetPlayerId)` → `kind = "full"`.
    - Otherwise → `kind = "soft"`.
  - **In `"playing"`:**
    - Target must be in `room.gameState.playerOrder`.
    - If `publicTarget.voteKicked` → `kind = "full"`.
    - Else if `publicTarget.eliminated || publicTarget.winnerPlacement || publicTarget.waiting` → reject with `vote-kick-target-ineligible` (`"Choose an active or vote-kicked player to vote-kick."`).
    - Otherwise → `kind = "soft"`.
- Same voting rules as soft vote-kick:
  - Only one vote-kick open per room at a time.
  - Initiator must be seated and not vote-kicked; cannot target self.
  - Cooldown check (`VOTE_KICK_COOLDOWN_MS = 60_000`) applies to both soft and full kicks after a failed vote; passing a soft kick does **not** set a cooldown.
  - `eligibleVoterIds`: seated players who are not currently vote-kicked, excluding the target.
  - Poll message body:
    - `kind === "soft"`: `Kick ${target.name}?`
    - `kind === "full"`: `Full kick ${target.name}?`
  - Timer: 25 seconds, stays open for the full duration.

#### Poll resolution (`resolveVoteKick`)
- Determine `kind = poll.kind ?? "soft"`.
- **Match-ended / stale-state guard:**
  - If `room.status === "finished"` or (in match mode) `room.gameState && isGameFinished(room.gameState)` or the target is no longer seated in `room.players`, or (`kind === "full"` and the target is no longer vote-kicked):
    - Close the poll cleanly (`status: "failed"`, `result: "not-kicked"`, `resolvedAt`, clear `activeVoteKickId` and timer) without mutating room/game state or setting a cooldown.
- **If `passed` (`yesCount > eligibleVoterIds.length / 2`):**
  - **`kind === "soft"`:** existing soft-kick behavior (`result: "kicked"`).
  - **`kind === "full"`:**
    1. If `room.status === "playing"` and `room.gameState`: call `removeFullKickedPlayer(room.gameState, gameContext(room), poll.targetPlayerId)`.
    2. Evict from room (`evictPlayerFromRoom(room, poll.targetPlayerId)`):
       - Collect all `socketIds` from `room.connectionIdsByPlayerId.get(targetPlayerId)` and delete the entry.
       - Collect all `sessionId` keys in `room.sessionToPlayerId` whose value equals `targetPlayerId`; delete them from `room.sessionToPlayerId` and add them to `room.fullKickBlockedSessionIds`.
       - Remove `targetPlayerId` from `room.players`, `room.lobbyVoteKickedPlayerIds`, `room.voteKickCooldownExpiresAtByTargetId`, `room.lastChatAtByPlayerId`, `room.lastReactionAt`, `room.lastTypingAt`, and `room.lastAvatarEmojiReactionAtByPlayerId`.
       - Clear active chat typing state via `this.clearChatTyping(room, targetPlayerId)`.
       - **Host reassignment:** if `room.hostPlayerId === targetPlayerId`, assign `room.hostPlayerId` to the next remaining player sorted by:
         1. connected and not vote-kicked (lowest seat)
         2. connected (lowest seat)
         3. any remaining seated player (lowest seat)
         4. `null` if no players remain
       - **Crown cleanup:** if `room.crownPlayerId === targetPlayerId`, set `room.crownPlayerId = null`.
    3. Finalize poll with `status: "passed"`, `result: "full-kicked"`, `resolvedAt`, clear `activeVoteKickId` and timer, `touch(room, resolvedAt)`.
    4. Invoke `this.onPlayerEvicted?.({ code: room.code, playerId: targetPlayerId, playerName: target.name, socketIds, reason: "full-kicked", message: FULL_KICK_EVICTION_MESSAGE })`.
- **If failed (`!passed`):**
  - Set 60-second cooldown for `poll.targetPlayerId`.
  - Finalize poll with `status: "failed"`, `result: "not-kicked"`, `resolvedAt`, clear `activeVoteKickId` and timer.

#### Rejoin block & reset lifecycle
- In `joinRoom`:
  - After validating room existence, player name, and session ID, check `room.fullKickBlockedSessionIds.has(sessionId)`.
  - If present, return `fail("full-kicked-player", "You were removed from this room for this match. You can rejoin after this match ends.")`.
- Because evicted sessions are deleted from `room.sessionToPlayerId`, `hasPlayerSession(code, sessionId)` immediately returns `false`, revoking `/gifs/search` and `/music/search` access.
- `startRoom` does **not** clear `room.fullKickBlockedSessionIds`, so a lobby full-kick remains blocked throughout the upcoming match.
- `syncRoomStatus`: when `room.gameState?.turnPlayerId === null` transitions the room to `"finished"`, call `room.fullKickBlockedSessionIds.clear()`.
- Once cleared, a previously full-kicked player rejoining receives a fresh seat (`isNewPlayer: true`).

#### Socket eviction (`apps/server/src/index.ts`)
- Pass `onPlayerEvicted` into `new RoomManager({ ... })`:
  - For each `socketId` in `event.socketIds`, look up `io.sockets.sockets.get(socketId)`:
    - Call `voice.release(socket)`.
    - Emit `"room:evicted"` with `{ roomCode: event.code, reason: event.reason, message: event.message }`.
    - Call `socket.leave(event.code)`.
    - Clear `socket.data.roomCode = undefined` and `socket.data.playerId = undefined`.
  - Emit `"room:event"` `{ type: "player-left", playerId: event.playerId }` to `io.to(event.code)`.
- Also ensure `onRoomUpdated` fires after `onPlayerEvicted` (or since `socket.leave(code)` runs before `emitRoomState`, evicted sockets never receive the post-removal `room:snapshot`, `game:playerState`, or `room:playerSocial`).

---

### 4. Web UI (`apps/web/src/routes/room.$roomCode.tsx`)

#### Kick Target Picker
- Extend `VoteKickTarget`:
  ```ts
  type VoteKickTarget = {
    player: Player
    cooldownExpiresAt: string | null
    isVoteKicked: boolean
  }
  ```
- Update `voteKickTargetsForRoom(room, selfPlayerId)`:
  - In `"lobby"`: include every seated player except `selfPlayerId`; mark `isVoteKicked = room.voteKick.lobbyVoteKickedPlayerIds.includes(player.id)`.
  - In `"playing"`: include players except `selfPlayerId` who are either active (`!eliminated && !voteKicked && !waiting && !winnerPlacement`) or vote-kicked (`state.voteKicked`). Mark `isVoteKicked = Boolean(state.voteKicked)`.
  - Partition/order the returned list so all `!isVoteKicked` targets come first (in room seat order) and all `isVoteKicked` targets come **last** (in room seat order).
- Update `VoteKickTargetTray`:
  - Accept `players: Array<Player>` (full `room.players`) so `avatarsByPlayerId(roomCode, players)` matches desk avatars accurately.
  - Update subtitle: `"Soft-kick active players, or full-kick vote-kicked players out of the room."`
  - For `target.isVoteKicked`:
    - Render player name in red (`text-red-300`) with red-tinted row styling (`border-red-400/25 bg-red-500/[0.08] hover:border-red-300/40 hover:bg-red-500/[0.14]`).
    - When not on cooldown, show a compact red badge `Full kick` on the right; when on cooldown, show the `{N}s` cooldown badge.

#### Public Chat Poll Card (`VoteKickPollBubble`)
- Read `const isFullKick = poll.kind === "full"`.
- Title: `isFullKick ? "Full kick " + poll.targetPlayerName + "?" : "Kick " + poll.targetPlayerName + "?"`.
- Container accent: add red ring highlight when `isFullKick`.
- Status subtitle & pill:
  - Open: `{remainingSeconds}s left` / `Open`
  - Passed (`result === "full-kicked"`): `Full kicked` / `Full kicked`
  - Passed (`result === "kicked"`): `Kicked` / `Kicked`
  - Failed (`result === "not-kicked"`): `Not kicked` / `Not kicked`

#### Removed Player Screen (`RoomPage`)
- Add `evictedNotice: string | null` state on `RoomPage`.
- Listen to `activeSocket.on("room:evicted", handleEvicted)`:
  - If `event.roomCode !== normalizedRoomCode`, ignore.
  - Call `clearJoinedRoom()` (clears `joinedSocketId`, `activeRoomCode`, `player`, `room`, `playerGame`, `playerSocial`, stopping auto-rejoin and tearing down `useRoomVoice` and `useRoomMusic`).
  - Set `evictedNotice(event.message)`.
- In `applyJoinFailure(nextError)`:
  - If `nextError.code === "full-kicked-player"`, call `clearJoinedRoom()` and set `evictedNotice(nextError.message)`.
- When `!player && evictedNotice` is set, render a dedicated **"Removed from room"** notice card matching the app's dark surface styling:
  - Heading: `Removed from room`
  - Body: `evictedNotice` (*"You were removed from this room for this match. You can rejoin after this match ends."*)
  - Primary action: **Back to Home** link (`/`).
  - Secondary action: **Try rejoining** button (clears `evictedNotice` only on join success, or updates the notice if the match is still running).

---

### 5. CLI & Mobile Compatibility

- **CLI (`apps/cli/src/client.ts`):**
  - `voteKickState` already passes through the full `VoteKickPoll` object, so `poll.kind` and `poll.result === "full-kicked"` are automatically visible to `vote-read` / `status`.
  - Listen for `"room:evicted"` on the socket: clear `room`/`self`/`social`, emit a clear eviction error/disconnect state so the CLI session terminates cleanly instead of holding stale state.
- **Mobile (`apps/mobile/src/app/room/[roomCode].tsx`):**
  - Listen for `"room:evicted"` on the socket: clear joined room/player state and display the eviction message.
  - Remaining seated players automatically drop the removed player from the desk via `room:snapshot`.

---

### 6. Documentation & Testing

#### Documentation
- Update `CONTEXT.md` to document **Full Vote-Kick** alongside **Vote-Kick** and **Vote-Kicked Player**.
- Update `docs/vote-kick-spec.md` with the full two-stage flow, target picker ordering & red styling, eviction rules, host/crown transfer, and match-scoped rejoin block.

#### Test Coverage
1. **`packages/game`:** Unit tests for `removeFullKickedPlayer` covering full state cleanup, active support squad teardown, `supportHistory` cleanup, `player-full-kicked` event, turn preservation, and rejection of non-vote-kicked targets or finished matches.
2. **`apps/server/src/room-manager.test.ts`:**
   - Match soft-kick → full-kick pass: poll `kind: "full"`, `result: "full-kicked"`, player removed from `room.players` & `game.players`, `onPlayerEvicted` fired with player's socket IDs, rejoin blocked with `full-kicked-player` during match, cleared and rejoinable as fresh player after match finishes.
   - Lobby soft-kick → full-kick pass: player removed from lobby, rejoin blocked in lobby and throughout the upcoming match, cleared when that upcoming match finishes.
   - Full-kick failure: player stays vote-kicked in room, 60s cooldown set, `result: "not-kicked"`.
   - Host & crown reassignment on full-kick.
   - Race where match finishes while a full-kick poll is open closes cleanly with no eviction and clears `activeVoteKickId`.
   - Eliminated, winner-finished, and waiting players remain ineligible targets.
3. **`apps/web`:** Tests for `voteKickTargetsForRoom` + `VoteKickTargetTray` (ordering with vote-kicked last, red name styling, `Full kick` badge, cooldown badge, hidden eliminated/waiting/winner players), `VoteKickPollBubble` (`Full kick {name}?`, `Full kicked`), and `"room:evicted"` notice screen rendering.
4. **`apps/cli/src/vote-controls.test.ts`:** `vote-read`/`vote-cast` on `kind: "full"` polls and clean handling of `"room:evicted"`.
