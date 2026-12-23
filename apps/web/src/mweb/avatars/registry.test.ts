import { afterEach, describe, expect, it } from "vitest"

import {
  MWEB_AVATARS,
  assignRoomFaces,
  avatarForPlayer,
  faceForPlayer,
  getMwebAvatar,
  mwebAvatarsForGender,
  pickRandomAvatar,
} from "./registry"
import {
  avatarJoinFields,
  getSavedAvatarId,
  saveAvatarId,
} from "./avatar-session"

describe("mweb avatar registry", () => {
  afterEach(() => window.localStorage.clear())

  it("bundles 15 male and 15 female faces, each with a local asset", () => {
    expect(MWEB_AVATARS).toHaveLength(30)
    expect(mwebAvatarsForGender("male")).toHaveLength(15)
    expect(mwebAvatarsForGender("female")).toHaveLength(15)
    for (const avatar of MWEB_AVATARS) {
      // Bundled: a local URL, or inlined by Vite when the file is small.
      expect(avatar.src).toMatch(/^(\/.*\.webp|data:image\/webp)/)
    }
  })

  it("re-rolls inside the chosen set", () => {
    const next = pickRandomAvatar("female", ["f05"])
    expect(getMwebAvatar(next)?.gender).toBe("female")
    expect(next).not.toBe("f05")
  })

  it("gives players without an avatar a stable face from their id", () => {
    const first = faceForPlayer({ id: "player-1", name: "Old client" })
    expect(faceForPlayer({ id: "player-1", name: "Renamed" }).id).toBe(first.id)
    expect(faceForPlayer({ id: "p", avatarId: "f04" }).id).toBe("f04")
  })

  it("falls back to null for players without a known avatar", () => {
    expect(avatarForPlayer({ avatarId: "m03" })?.id).toBe("m03")
    expect(avatarForPlayer({})).toBeNull()
    expect(avatarForPlayer({ avatarId: "nope" })).toBeNull()
    // Retired ids from the older set fall back cleanly.
    expect(avatarForPlayer({ avatarId: "m20" })).toBeNull()
    expect(faceForPlayer({ id: "x", avatarId: "f22" }).id).toMatch(
      /^[mf](0[1-9]|1[0-5])$/
    )
  })

  it("only sends a saved, valid avatar with joins", () => {
    expect(avatarJoinFields()).toEqual({})
    saveAvatarId("not-an-id")
    expect(getSavedAvatarId()).toBeNull()
    saveAvatarId("f09")
    expect(avatarJoinFields()).toEqual({ avatarId: "f09" })
  })

  it("never repeats a face within a room, the same on every client", () => {
    const players = [
      { id: "kai", avatarId: "m05", joinedAt: "2026-12-23T10:00:00Z", seat: 1 },
      {
        id: "lena",
        avatarId: "m05",
        joinedAt: "2026-12-23T10:01:00Z",
        seat: 2,
      },
      ...Array.from({ length: 5 }, (_, index) => ({
        id: `legacy-${index}`,
        joinedAt: `2026-12-23T10:0${index + 2}:00Z`,
        seat: index + 3,
      })),
    ]
    const faces = assignRoomFaces(players)
    const ids = players.map((player) => faces.get(player.id)?.id)
    expect(new Set(ids).size).toBe(players.length)
    // The earlier joiner keeps the shared face.
    expect(faces.get("kai")?.id).toBe("m05")
    expect(faces.get("lena")?.id).not.toBe("m05")
    // Order of the list does not matter.
    const again = assignRoomFaces([...players].reverse())
    for (const player of players) {
      expect(again.get(player.id)?.id).toBe(faces.get(player.id)?.id)
    }
  })
})
