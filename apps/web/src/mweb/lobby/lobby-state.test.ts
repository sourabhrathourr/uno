import { describe, expect, it } from "vitest"

import { lobbyHelperText, seatStatus, summarizeLobby } from "./lobby-state"
import { seatStatusLine } from "./lobby-seat-grid"
import type { Player, RoomSnapshot } from "@workspace/game"

function seat(id: string, extra: Partial<Player> = {}): Player {
  return {
    id,
    name: id.toUpperCase(),
    seat: Number(id.replace(/\D/g, "")) || 1,
    ready: false,
    connected: true,
    joinedAt: "",
    lastSeenAt: "",
    ...extra,
  }
}

function room(players: Array<Player>, kicked: Array<string> = []) {
  return {
    hostPlayerId: "p1",
    players,
    houseRules: { maxPlayers: 8 },
    voteKick: { lobbyVoteKickedPlayerIds: kicked },
  } as unknown as RoomSnapshot
}

describe("summarizeLobby", () => {
  it("lets the host start once two people are seated, ready or not", () => {
    const alone = summarizeLobby(room([seat("p1")]), "p1", true)
    expect(alone.canStart).toBe(false)

    const two = summarizeLobby(room([seat("p1"), seat("p2")]), "p1", true)
    expect(two.canStart).toBe(true)
    expect(two.everyoneReady).toBe(false)
    expect(two.readyCount).toBe(1)
  })

  it("counts the host as ready and leaves vote-kicked players out", () => {
    const summary = summarizeLobby(
      room([seat("p1"), seat("p2", { ready: true }), seat("p3")], ["p3"]),
      "p3",
      false
    )
    expect(summary.activeCount).toBe(2)
    expect(summary.readyCount).toBe(2)
    expect(summary.everyoneReady).toBe(true)
    expect(summary.selfVoteKicked).toBe(true)
    expect(summary.canStart).toBe(false)
  })

  it("never shows fewer seats than players", () => {
    const players = Array.from({ length: 9 }, (_, i) => seat(`p${i + 1}`))
    expect(summarizeLobby(room(players), "p1", true).maxPlayers).toBe(9)
  })
})

describe("lobbyHelperText", () => {
  it("tells a lone host to invite someone", () => {
    const summary = summarizeLobby(room([seat("p1")]), "p1", true)
    expect(lobbyHelperText(summary, { isHost: true })).toMatch(
      /at least one friend/
    )
  })

  it("stays quiet once the button explains itself", () => {
    const summary = summarizeLobby(room([seat("p1"), seat("p2")]), "p2", false)
    expect(lobbyHelperText(summary, { isHost: false })).toBeNull()
  })

  it("tells a vote-kicked player why there is no button", () => {
    const summary = summarizeLobby(room([seat("p1"), seat("p2")], ["p2"]), "p2", false)
    expect(lobbyHelperText(summary, { isHost: false })).toMatch(/sitting/)
  })
})

describe("seatStatusLine", () => {
  it("keeps the host line to the role", () => {
    expect(seatStatusLine({ isYou: true, isHost: true, status: "ready" })).toBe("You · Host")
    expect(seatStatusLine({ isYou: false, isHost: true, status: "ready" })).toBe("Host")
    expect(seatStatusLine({ isYou: false, isHost: true, status: "away" })).toBe("Host · Away")
    expect(seatStatusLine({ isYou: true, isHost: false, status: "waiting" })).toBe("You · Waiting")
    expect(seatStatusLine({ isYou: false, isHost: false, status: "ready" })).toBe("Ready")
  })
})

describe("seatStatus", () => {
  const context = { hostPlayerId: "p1", voteKickedIds: ["p4"] }
  it("orders out > away > ready > waiting", () => {
    expect(seatStatus(seat("p4", { ready: true }), context)).toBe("out")
    expect(seatStatus(seat("p2", { connected: false }), context)).toBe("away")
    expect(seatStatus(seat("p1"), context)).toBe("ready")
    expect(seatStatus(seat("p3"), context)).toBe("waiting")
  })
})
