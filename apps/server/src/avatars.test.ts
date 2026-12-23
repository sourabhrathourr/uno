import { describe, expect, it } from "vitest"

import { RoomManager } from "./room-manager"

describe("player avatars", () => {
  it("keeps a known avatar id on create and join", () => {
    const manager = new RoomManager()
    const created = manager.createRoom({
      playerName: "Host",
      sessionId: "host",
      avatarId: "m07",
    })
    expect(created.ok).toBe(true)
    if (!created.ok) return
    expect(created.data.player.avatarId).toBe("m07")

    const joined = manager.joinRoom({
      code: created.data.room.code,
      playerName: "Guest",
      sessionId: "guest",
      avatarId: "f12",
    })
    expect(joined.ok).toBe(true)
    if (!joined.ok) return
    expect(joined.data.room.players.map((player) => player.avatarId)).toEqual([
      "m07",
      "f12",
    ])
  })

  it("re-rolls a face already taken in the room, from the same set", () => {
    const manager = new RoomManager()
    const created = manager.createRoom({
      playerName: "Kai",
      sessionId: "kai",
      avatarId: "m05",
    })
    if (!created.ok) throw new Error("create failed")
    const code = created.data.room.code

    const lena = manager.joinRoom({
      code,
      playerName: "Lena",
      sessionId: "lena",
      avatarId: "m05",
    })
    if (!lena.ok) throw new Error("join failed")
    expect(lena.data.player.avatarId).not.toBe("m05")
    expect(lena.data.player.avatarId).toMatch(/^m(0[1-9]|1[0-5])$/)

    // Restoring a seat with a taken face re-rolls too; your own face is fine.
    const kai = manager.joinRoom({
      code,
      playerName: "Kai",
      sessionId: "kai",
      avatarId: lena.data.player.avatarId,
    })
    if (!kai.ok) throw new Error("rejoin failed")
    const ids = kai.data.room.players.map((player) => player.avatarId)
    expect(new Set(ids).size).toBe(ids.length)
    const again = manager.joinRoom({
      code,
      playerName: "Kai",
      sessionId: "kai",
      avatarId: kai.data.player.avatarId,
    })
    if (!again.ok) throw new Error("rejoin failed")
    expect(again.data.player.avatarId).toBe(kai.data.player.avatarId)
  })

  it("drops retired ids from the older 25 + 25 set", () => {
    const manager = new RoomManager()
    const created = manager.createRoom({
      playerName: "Host",
      sessionId: "host",
      avatarId: "m20",
    })
    if (!created.ok) throw new Error("create failed")
    expect(created.data.player).not.toHaveProperty("avatarId")
  })

  it("ignores unknown ids and stays backward compatible without one", () => {
    const manager = new RoomManager()
    const created = manager.createRoom({
      playerName: "Host",
      sessionId: "host",
      avatarId: "https://example.com/x.png",
    })
    expect(created.ok).toBe(true)
    if (!created.ok) return
    expect(created.data.player).not.toHaveProperty("avatarId")

    const joined = manager.joinRoom({
      code: created.data.room.code,
      playerName: "Old client",
      sessionId: "old",
    })
    expect(joined.ok).toBe(true)
    if (!joined.ok) return
    expect(joined.data.player).not.toHaveProperty("avatarId")
  })

  it("updates the avatar when a seat is restored, keeps it when omitted", () => {
    const manager = new RoomManager()
    const created = manager.createRoom({
      playerName: "Host",
      sessionId: "host",
      avatarId: "m01",
    })
    if (!created.ok) throw new Error("create failed")
    const code = created.data.room.code

    const changed = manager.joinRoom({
      code,
      playerName: "Host",
      sessionId: "host",
      avatarId: "m02",
    })
    if (!changed.ok) throw new Error("rejoin failed")
    expect(changed.data.player.avatarId).toBe("m02")

    const kept = manager.joinRoom({
      code,
      playerName: "Host",
      sessionId: "host",
    })
    if (!kept.ok) throw new Error("rejoin failed")
    expect(kept.data.player.avatarId).toBe("m02")
  })
})
