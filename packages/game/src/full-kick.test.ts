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
