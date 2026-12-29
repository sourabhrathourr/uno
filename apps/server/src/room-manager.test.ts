import { beforeEach, describe, expect, it, vi } from "vitest"
import type { GameState } from "@workspace/game"

import { RoomManager } from "./room-manager"

describe("RoomManager room expiry", () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date("2026-07-10T00:00:00.000Z"))
  })

  it("removes rooms after seven days without activity", () => {
    const expiredCodes: string[] = []
    const manager = new RoomManager({
      onRoomExpired: (code) => expiredCodes.push(code),
    })
    const created = manager.createRoom({
      playerName: "A",
      sessionId: "session-a",
    })
    expect(created.ok).toBe(true)
    if (!created.ok) return
    const code = created.data.room.code

    vi.setSystemTime(new Date("2026-07-16T23:59:59.999Z"))
    expect(manager.getRoom(code).ok).toBe(true)

    vi.setSystemTime(new Date("2026-07-17T00:00:00.000Z"))
    expect(manager.pruneExpiredRooms()).toEqual([code])
    expect(expiredCodes).toEqual([code])
    expect(manager.getRoom(code)).toMatchObject({
      ok: false,
      error: { code: "room-not-found" },
    })
    expect(manager.hasPlayerSession(code, "session-a")).toBe(false)
    expect(manager.getAnalysisRooms().rooms).toEqual([])
  })

  it("extends room expiry when the room has activity", () => {
    const manager = new RoomManager()
    const created = manager.createRoom({
      playerName: "A",
      sessionId: "session-a",
    })
    expect(created.ok).toBe(true)
    if (!created.ok) return
    const code = created.data.room.code
    const hostId = created.data.player.id

    vi.setSystemTime(new Date("2026-07-16T00:00:00.000Z"))
    expect(manager.registerConnection(code, hostId, "socket-a")).not.toBeNull()

    vi.setSystemTime(new Date("2026-07-17T00:00:00.000Z"))
    expect(manager.getRoom(code).ok).toBe(true)

    vi.setSystemTime(new Date("2026-07-23T00:00:00.000Z"))
    expect(manager.getRoom(code).ok).toBe(false)
  })
})

describe("RoomManager invite rooms", () => {
  function openInvite(manager: RoomManager) {
    const created = manager.createInviteRoom()
    if (!created.ok) throw new Error(created.error.message)
    return created.data.room
  }

  function join(manager: RoomManager, code: string, name: string) {
    const joined = manager.joinRoom({
      code,
      playerName: name,
      sessionId: `session-${name}`,
    })
    if (!joined.ok) throw new Error(joined.error.message)
    return joined.data
  }

  it("opens an empty lobby with no host", () => {
    const manager = new RoomManager()
    const room = openInvite(manager)

    expect(room).toMatchObject({
      status: "lobby",
      hostPlayerId: null,
      players: [],
    })
    expect(manager.getRoom(room.code).ok).toBe(true)
  })

  it("makes the first player to join the host and keeps them the host", () => {
    const manager = new RoomManager()
    const { code } = openInvite(manager)

    const first = join(manager, code, "first")
    expect(first.room.hostPlayerId).toBe(first.player.id)
    expect(first.player.seat).toBe(1)

    const second = join(manager, code, "second")
    expect(second.room.hostPlayerId).toBe(first.player.id)

    // Reloading the link restores the same seat instead of taking a new one.
    const again = join(manager, code, "first")
    expect(again.isNewPlayer).toBe(false)
    expect(again.room.hostPlayerId).toBe(first.player.id)
    expect(again.room.players).toHaveLength(2)
  })

  it("lets only the first player start the match", () => {
    const manager = new RoomManager()
    const { code } = openInvite(manager)
    const first = join(manager, code, "first")
    const second = join(manager, code, "second")
    manager.setReady(code, second.player.id, true)

    expect(manager.startRoom(code, second.player.id)).toMatchObject({
      ok: false,
      error: { code: "host-only" },
    })
    expect(manager.startRoom(code, first.player.id)).toMatchObject({
      ok: true,
      data: { status: "playing" },
    })
  })

  it("does not change who hosts a normally created room", () => {
    const manager = new RoomManager()
    const created = manager.createRoom({
      playerName: "Host",
      sessionId: "session-host",
    })
    if (!created.ok) throw new Error(created.error.message)
    const { room, player } = created.data

    expect(room.hostPlayerId).toBe(player.id)
    expect(join(manager, room.code, "guest").room.hostPlayerId).toBe(player.id)
  })
})

describe("RoomManager support squads", () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date("2026-07-10T00:00:00.000Z"))
  })

  it("recognizes only sessions that belong to the requested room", () => {
    const manager = new RoomManager()
    const created = manager.createRoom({
      playerName: "Host",
      sessionId: "session-host-1234",
    })
    expect(created.ok).toBe(true)
    if (!created.ok) return

    expect(
      manager.hasPlayerSession(created.data.room.code, "session-host-1234")
    ).toBe(true)
    expect(
      manager.hasPlayerSession(created.data.room.code, "session-stranger-1234")
    ).toBe(false)
    expect(manager.hasPlayerSession("XXXXXX", "session-host-1234")).toBe(false)
  })

  it("persists a support link across reconnects and limits full-hand access to it", () => {
    const { manager, code, hostId, playerBId } = startedRoomWithInactiveHost()

    expect(manager.supportPlayer(code, hostId, playerBId).ok).toBe(true)
    expect(manager.getSupportView(code, hostId)?.playerId).toBe(playerBId)

    manager.registerConnection(code, hostId, "socket-a")
    manager.unregisterConnection(code, hostId, "socket-a")
    manager.registerConnection(code, hostId, "socket-b")

    const room = manager.getRoom(code)
    expect(room.ok && room.data.game?.supportLinks).toMatchObject([
      { supporterPlayerId: hostId, supportedPlayerId: playerBId },
    ])
    expect(manager.getSupportView(code, hostId)?.playerId).toBe(playerBId)
  })

  it("authorizes squad chat by current membership and retains messages after a kick", () => {
    const { manager, code, hostId, playerBId, playerCId } =
      startedRoomWithInactiveHost()
    expect(manager.supportPlayer(code, hostId, playerBId).ok).toBe(true)

    const sent = manager.sendChatMessage(code, hostId, {
      channel: "squad",
      kind: "text",
      body: "@B play the wild",
      mentionPlayerIds: [playerBId],
    })
    expect(sent.ok).toBe(true)
    expect(
      manager.getPlayerSocial(code, playerBId)?.squadChatMessages
    ).toHaveLength(1)
    expect(manager.getPlayerSocial(code, playerCId)?.squadChatMessages).toEqual(
      []
    )

    const invalidMention = manager.sendChatMessage(code, playerBId, {
      channel: "squad",
      kind: "text",
      body: "@C spy for us",
      mentionPlayerIds: [playerCId],
    })
    expect(invalidMention).toMatchObject({
      ok: false,
      error: { code: "mention-not-in-channel" },
    })

    vi.advanceTimersByTime(700)
    expect(
      manager.sendChatMessage(code, hostId, {
        channel: "squad",
        kind: "text",
        body: "This ping is invisible",
        mentionPlayerIds: [playerBId],
      })
    ).toMatchObject({
      ok: false,
      error: { code: "invalid-mention" },
    })

    expect(manager.kickSupporter(code, playerBId, hostId).ok).toBe(true)
    expect(manager.getPlayerSocial(code, hostId)?.squadChatMessages).toEqual([])
    expect(
      manager.getPlayerSocial(code, hostId)?.blockedSupportedPlayerIds
    ).toEqual([playerBId])
    expect(
      manager.getPlayerSocial(code, playerBId)?.squadChatMessages[0]?.body
    ).toBe("@B play the wild")
    const publicRoom = manager.getRoom(code)
    expect(
      publicRoom.ok && "supportBlocks" in (publicRoom.data.game ?? {})
    ).toBe(false)
    expect(manager.supportPlayer(code, hostId, playerBId)).toMatchObject({
      ok: false,
      error: { code: "support-blocked" },
    })
    expect(manager.supportPlayer(code, hostId, playerCId).ok).toBe(true)
  })

  it("accepts avatar emoji reactions from active and inactive players with a spam cooldown", () => {
    const { manager, code, hostId, playerBId } = startedRoomWithInactiveHost()

    expect(
      manager.sendAvatarEmojiReaction(code, hostId, { body: "😭" }).ok
    ).toBe(true)
    expect(
      manager.sendAvatarEmojiReaction(code, hostId, { body: "😂" })
    ).toMatchObject({
      ok: false,
      error: { code: "avatar-emoji-reaction-too-fast" },
    })
    expect(
      manager.sendAvatarEmojiReaction(code, playerBId, { body: "👀" }).ok
    ).toBe(true)

    const room = manager.getRoom(code)
    expect(room.ok && room.data.game?.avatarEmojiReactions).toHaveLength(2)
  })

  it("accepts only provider-approved GIPHY selections in chat", () => {
    const manager = new RoomManager({
      resolveGif: (provider, id) =>
        provider === "giphy" && id === "winner-123"
          ? {
              body: "https://media.giphy.com/original.webp",
              label: "Victory dance",
            }
          : null,
    })
    const { code, hostId } = startedRoomWithInactiveHost(manager)

    expect(
      manager.sendChatMessage(code, hostId, {
        channel: "public",
        kind: "gif",
        gifProvider: "giphy",
        body: "winner-123",
      }).ok
    ).toBe(true)

    const room = manager.getRoom(code)
    expect(room.ok && room.data.chatMessages[0]).toMatchObject({
      kind: "gif",
      body: "https://media.giphy.com/original.webp",
      label: "Victory dance",
    })

    vi.advanceTimersByTime(700)
    expect(
      manager.sendChatMessage(code, hostId, {
        channel: "public",
        kind: "gif",
        gifProvider: "giphy",
        body: "not-approved",
      })
    ).toMatchObject({
      ok: false,
      error: { code: "invalid-chat-gif" },
    })
  })
})

describe("RoomManager vote-kicks", () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date("2026-07-10T00:00:00.000Z"))
  })

  it("soft-kicks a lobby player from readiness and starts them inactive for the next match", () => {
    const { manager, code, hostId, playerBId, playerCId } = lobbyRoom()

    expect(manager.setReady(code, playerBId, true).ok).toBe(true)
    expect(manager.setReady(code, playerCId, true).ok).toBe(true)

    const startedVote = manager.startVoteKick(code, hostId, playerCId)
    expect(startedVote.ok).toBe(true)
    if (!startedVote.ok) return
    const voteKickId =
      startedVote.data.chatMessages.find(
        (message) => message.kind === "vote-kick"
      )?.voteKick?.id ?? ""

    const joinedD = manager.joinRoom({
      code,
      playerName: "D",
      sessionId: "session-d",
    })
    expect(joinedD.ok).toBe(true)
    if (!joinedD.ok) return
    expect(
      manager.castVoteKick(code, joinedD.data.player.id, voteKickId, "yes")
    ).toMatchObject({
      ok: false,
      error: { code: "vote-kick-not-eligible" },
    })
    expect(manager.setReady(code, joinedD.data.player.id, true).ok).toBe(true)

    expect(manager.castVoteKick(code, playerBId, voteKickId, "yes").ok).toBe(
      true
    )
    vi.advanceTimersByTime(25_000)

    const lobby = manager.getRoom(code)
    expect(lobby.ok && lobby.data.voteKick.lobbyVoteKickedPlayerIds).toEqual([
      playerCId,
    ])
    expect(
      lobby.ok &&
        lobby.data.players.find((candidate) => candidate.id === playerCId)
          ?.ready
    ).toBe(false)

    const started = manager.startRoom(code, hostId)
    expect(started.ok).toBe(true)
    expect(
      started.ok &&
        started.data.game?.players.find(
          (candidate) => candidate.playerId === playerCId
        )
    ).toMatchObject({
      voteKicked: true,
      handCount: 0,
    })
  })

  it("soft-kicks an active player after the full vote window and lets them support", () => {
    const { manager, code, hostId, playerBId, playerCId } = startedRoom()

    const startedVote = manager.startVoteKick(code, playerBId, hostId)
    expect(startedVote.ok).toBe(true)
    if (!startedVote.ok) return
    const voteKickId =
      startedVote.data.chatMessages.find(
        (message) => message.kind === "vote-kick"
      )?.voteKick?.id ?? ""

    vi.advanceTimersByTime(24_999)
    const beforeResolution = manager.getRoom(code)
    expect(
      beforeResolution.ok &&
        beforeResolution.data.game?.players.find(
          (candidate) => candidate.playerId === hostId
        )?.voteKicked
    ).toBe(false)

    expect(manager.castVoteKick(code, playerCId, voteKickId, "yes").ok).toBe(
      true
    )
    vi.advanceTimersByTime(1)

    const room = manager.getRoom(code)
    expect(
      room.ok &&
        room.data.game?.players.find(
          (candidate) => candidate.playerId === hostId
        )
    ).toMatchObject({
      voteKicked: true,
      handCount: 0,
    })
    expect(room.ok && room.data.game?.turnPlayerId).not.toBe(hostId)
    expect(manager.getPlayerGame(code, hostId)?.hand).toEqual([])
    expect(manager.supportPlayer(code, hostId, playerBId).ok).toBe(true)
    expect(manager.startVoteKick(code, hostId, playerBId)).toMatchObject({
      ok: false,
      error: { code: "vote-kicked-player" },
    })
  })

  it("keeps a failed vote in chat and blocks the same target during cooldown", () => {
    const { manager, code, hostId, playerBId, playerCId } = lobbyRoom()
    expect(manager.setReady(code, playerBId, true).ok).toBe(true)

    const startedVote = manager.startVoteKick(code, hostId, playerCId)
    expect(startedVote.ok).toBe(true)
    if (!startedVote.ok) return
    const voteKickId =
      startedVote.data.chatMessages.find(
        (message) => message.kind === "vote-kick"
      )?.voteKick?.id ?? ""
    expect(manager.castVoteKick(code, playerBId, voteKickId, "yes").ok).toBe(
      true
    )
    expect(manager.castVoteKick(code, playerBId, voteKickId, "no").ok).toBe(
      true
    )

    vi.advanceTimersByTime(25_000)

    const failed = manager.getRoom(code)
    const poll = failed.ok
      ? failed.data.chatMessages.find((message) => message.id === voteKickId)
          ?.voteKick
      : null
    expect(poll).toMatchObject({
      status: "failed",
      result: "not-kicked",
      yesCount: 1,
      noCount: 1,
    })
    expect(failed.ok && failed.data.voteKick.cooldowns).toMatchObject([
      { targetPlayerId: playerCId },
    ])
    expect(manager.startVoteKick(code, hostId, playerCId)).toMatchObject({
      ok: false,
      error: { code: "vote-kick-cooldown" },
    })

    vi.advanceTimersByTime(60_000)
    expect(manager.startVoteKick(code, hostId, playerCId).ok).toBe(true)
  })
})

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
    const { manager, code, hostId, playerBId, playerCId } =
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
  })

  it("does not evict or block a player when an overdue party choice finishes the match before full-kick resolves", () => {
    const evicted: string[] = []
    const { manager, code, hostId, playerBId, playerCId } =
      startedFourPlayerRoom({
        onPlayerEvicted: (event) => evicted.push(event.playerId),
      })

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
    manager.castVoteKick(code, playerBId, fullId, "yes")

    // Simulate an overdue last-gift choice that will finish the match when
    // settlePartyChoices runs during full-kick resolution (leaving only D active)
    const managedRoom = (
      manager as unknown as {
        rooms: Map<string, { gameState: GameState; fullKickBlockedSessionIds: Set<string> }>
      }
    ).rooms.get(code)!
    managedRoom.gameState.eliminatedPlayerIds = [hostId, playerBId]
    managedRoom.gameState.lastGifts = [
      {
        id: "overdue-gift",
        playerId: playerBId,
        cards: [],
        expiresAt: Date.now() - 1,
      },
    ]

    vi.advanceTimersByTime(25_000)

    const after = manager.getRoom(code)
    expect(after.ok).toBe(true)
    if (!after.ok) return
    expect(after.data.status).toBe("finished")
    expect(evicted).toEqual([])
    expect(managedRoom.fullKickBlockedSessionIds.size).toBe(0)
    expect(after.data.players.some((p) => p.id === playerCId)).toBe(true)
    expect(
      after.data.chatMessages.find((m) => m.id === fullId)?.voteKick
    ).toMatchObject({ status: "failed", result: "not-kicked" })
    expect(after.data.voteKick.cooldowns).toEqual([])

    const restarted = manager.restartRoom(
      code,
      after.data.crownPlayerId ?? hostId
    )
    expect(restarted.ok).toBe(true)
    expect(
      manager.joinRoom({ code, playerName: "C", sessionId: "session-c" }).ok
    ).toBe(true)
  })

  it("keeps room.players sorted by ascending seat when a player joins into a seat vacated by full-kick", () => {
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
    manager.castVoteKick(
      code,
      playerBId,
      full.data.voteKick.activeVoteKickId!,
      "yes"
    )
    vi.advanceTimersByTime(25_000)

    const afterEvict = manager.getRoom(code)
    expect(afterEvict.ok).toBe(true)
    if (!afterEvict.ok) return
    expect(afterEvict.data.players.map((p) => p.seat)).toEqual([1, 2, 4])

    const joinedE = manager.joinRoom({
      code,
      playerName: "E",
      sessionId: "session-e",
    })
    expect(joinedE.ok).toBe(true)
    if (!joinedE.ok) return
    expect(joinedE.data.player.seat).toBe(3)
    expect(joinedE.data.room.players.map((p) => p.seat)).toEqual([1, 2, 3, 4])
    expect(joinedE.data.room.players.map((p) => p.id)).toEqual([
      hostId,
      playerBId,
      joinedE.data.player.id,
      playerDId,
    ])
    expect(joinedE.data.room.game?.players.map((p) => p.playerId)).toEqual(
      joinedE.data.room.players.map((p) => p.id)
    )
  })
})

describe("RoomManager waiting players", () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date("2026-07-10T00:00:00.000Z"))
  })

  it("lets a player join an active match as waiting and participate socially", () => {
    const { manager, code, hostId, playerBId, playerCId } = startedRoom()

    const startedVote = manager.startVoteKick(code, hostId, playerBId)
    expect(startedVote.ok).toBe(true)
    if (!startedVote.ok) return
    const voteKickId =
      startedVote.data.chatMessages.find(
        (message) => message.kind === "vote-kick"
      )?.voteKick?.id ?? ""

    const joinedD = manager.joinRoom({
      code,
      playerName: "D",
      sessionId: "session-d",
    })

    expect(joinedD.ok).toBe(true)
    if (!joinedD.ok) return
    const playerDId = joinedD.data.player.id
    expect(
      joinedD.data.room.game?.players.find(
        (candidate) => candidate.playerId === playerDId
      )
    ).toMatchObject({
      waiting: true,
      handCount: 0,
    })
    expect(manager.getPlayerGame(code, playerDId)?.hand).toEqual([])
    expect(manager.supportPlayer(code, playerDId, playerBId).ok).toBe(true)
    expect(manager.getSupportView(code, playerDId)?.playerId).toBe(playerBId)
    expect(
      manager.sendAvatarEmojiReaction(code, playerDId, { body: "👀" }).ok
    ).toBe(true)
    expect(
      manager.castVoteKick(code, playerDId, voteKickId, "yes")
    ).toMatchObject({
      ok: false,
      error: { code: "vote-kick-not-eligible" },
    })

    expect(manager.castVoteKick(code, playerCId, voteKickId, "no").ok).toBe(
      true
    )
    vi.advanceTimersByTime(25_000)

    expect(manager.startVoteKick(code, playerDId, playerCId).ok).toBe(true)
  })

  it("keeps waiting players out of gameplay until the next match starts", () => {
    const { manager, code, hostId, playerBId } = twoPlayerStartedRoom()
    const joinedC = manager.joinRoom({
      code,
      playerName: "C",
      sessionId: "session-c",
    })
    expect(joinedC.ok).toBe(true)
    if (!joinedC.ok) return
    const playerCId = joinedC.data.player.id

    expect(manager.startVoteKick(code, hostId, playerCId)).toMatchObject({
      ok: false,
      error: { code: "vote-kick-target-ineligible" },
    })
    expect(manager.drawOne(code, playerCId)).toMatchObject({
      ok: false,
      error: { code: "not-your-turn" },
    })

    const finished = manager.drawOne(code, hostId)
    expect(finished.ok && finished.data.status).toBe("finished")
    expect(
      finished.ok &&
        finished.data.game?.players.find(
          (candidate) => candidate.playerId === playerCId
        )
    ).toMatchObject({ waiting: true })

    const restarted = manager.restartRoom(code, playerBId)
    expect(restarted.ok).toBe(true)
    expect(
      restarted.ok &&
        restarted.data.game?.players.find(
          (candidate) => candidate.playerId === playerCId
        )
    ).toMatchObject({
      waiting: false,
      handCount: 5,
    })
  })

  it("lets players join a finished room as normal next-match participants", () => {
    const { manager, code, hostId, playerBId } = twoPlayerStartedRoom()
    expect(manager.drawOne(code, hostId).ok).toBe(true)

    const joinedC = manager.joinRoom({
      code,
      playerName: "C",
      sessionId: "session-c",
    })
    expect(joinedC.ok).toBe(true)
    if (!joinedC.ok) return
    const playerCId = joinedC.data.player.id
    expect(
      joinedC.data.room.game?.players.some(
        (candidate) => candidate.playerId === playerCId
      )
    ).toBe(false)

    const restarted = manager.restartRoom(code, playerBId)
    expect(
      restarted.ok &&
        restarted.data.game?.players.find(
          (candidate) => candidate.playerId === playerCId
        )
    ).toMatchObject({
      waiting: false,
      handCount: 5,
    })
  })
})

function startedRoomWithInactiveHost(manager = new RoomManager()) {
  const created = manager.createRoom({
    playerName: "A",
    sessionId: "session-a",
    houseRules: { startingHandSize: 5, mercyHandLimit: 5 },
  })
  if (!created.ok) throw new Error(created.error.message)
  const code = created.data.room.code
  const hostId = created.data.player.id

  const joinedB = manager.joinRoom({
    code,
    playerName: "B",
    sessionId: "session-b",
  })
  const joinedC = manager.joinRoom({
    code,
    playerName: "C",
    sessionId: "session-c",
  })
  if (!joinedB.ok || !joinedC.ok) throw new Error("Players failed to join")
  const playerBId = joinedB.data.player.id
  const playerCId = joinedC.data.player.id

  manager.setReady(code, playerBId, true)
  manager.setReady(code, playerCId, true)
  const started = manager.startRoom(code, hostId)
  if (!started.ok) throw new Error(started.error.message)
  const eliminated = manager.drawOne(code, hostId)
  if (!eliminated.ok) throw new Error(eliminated.error.message)

  return { manager, code, hostId, playerBId, playerCId }
}

function lobbyRoom(manager = new RoomManager()) {
  const created = manager.createRoom({
    playerName: "A",
    sessionId: "session-a",
    houseRules: { startingHandSize: 5, mercyHandLimit: 5 },
  })
  if (!created.ok) throw new Error(created.error.message)
  const code = created.data.room.code
  const hostId = created.data.player.id

  const joinedB = manager.joinRoom({
    code,
    playerName: "B",
    sessionId: "session-b",
  })
  const joinedC = manager.joinRoom({
    code,
    playerName: "C",
    sessionId: "session-c",
  })
  if (!joinedB.ok || !joinedC.ok) throw new Error("Players failed to join")

  return {
    manager,
    code,
    hostId,
    playerBId: joinedB.data.player.id,
    playerCId: joinedC.data.player.id,
  }
}

function startedRoom(manager = new RoomManager()) {
  const room = lobbyRoom(manager)
  manager.setReady(room.code, room.playerBId, true)
  manager.setReady(room.code, room.playerCId, true)
  const started = manager.startRoom(room.code, room.hostId)
  if (!started.ok) throw new Error(started.error.message)
  return room
}

function twoPlayerStartedRoom(manager = new RoomManager()) {
  const created = manager.createRoom({
    playerName: "A",
    sessionId: "session-a",
    houseRules: { startingHandSize: 5, mercyHandLimit: 5 },
  })
  if (!created.ok) throw new Error(created.error.message)
  const code = created.data.room.code
  const hostId = created.data.player.id
  const joinedB = manager.joinRoom({
    code,
    playerName: "B",
    sessionId: "session-b",
  })
  if (!joinedB.ok) throw new Error(joinedB.error.message)
  const playerBId = joinedB.data.player.id
  manager.setReady(code, playerBId, true)
  const started = manager.startRoom(code, hostId)
  if (!started.ok) throw new Error(started.error.message)
  return { manager, code, hostId, playerBId }
}
