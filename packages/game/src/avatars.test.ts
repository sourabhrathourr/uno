import { describe, expect, it } from "vitest"

import {
  AVATAR_IDS,
  FEMALE_AVATAR_IDS,
  MALE_AVATAR_IDS,
  avatarGender,
  cleanAvatarId,
  isAvatarId,
  randomAvatarId,
  uniqueAvatarId,
} from "./avatars"

describe("avatar ids", () => {
  it("has 15 male and 15 female ids", () => {
    expect(MALE_AVATAR_IDS).toHaveLength(15)
    expect(FEMALE_AVATAR_IDS).toHaveLength(15)
    expect(new Set(AVATAR_IDS).size).toBe(30)
    expect(MALE_AVATAR_IDS[0]).toBe("m01")
    expect(FEMALE_AVATAR_IDS[14]).toBe("f15")
  })

  it("validates ids and knows their set", () => {
    expect(isAvatarId("m07")).toBe(true)
    expect(isAvatarId("m16")).toBe(false) // retired with the old set
    expect(isAvatarId(42)).toBe(false)
    expect(cleanAvatarId("f03")).toBe("f03")
    expect(cleanAvatarId("<svg>")).toBeUndefined()
    expect(cleanAvatarId(undefined)).toBeUndefined()
    expect(avatarGender("f03")).toBe("female")
    expect(avatarGender("m03")).toBe("male")
    expect(avatarGender("x")).toBeNull()
  })

  it("picks from the chosen set and skips excluded ids", () => {
    for (let index = 0; index < 50; index++) {
      const id = randomAvatarId("female", ["f01"])
      expect(FEMALE_AVATAR_IDS).toContain(id)
      expect(id).not.toBe("f01")
    }
    expect(randomAvatarId("male", [], () => 0)).toBe("m01")
    expect(randomAvatarId("male", [], () => 0.999999)).toBe("m15")
  })

  it("falls back to the whole set when everything is excluded", () => {
    expect(MALE_AVATAR_IDS).toContain(randomAvatarId("male", MALE_AVATAR_IDS))
  })

  it("keeps faces unique in a room", () => {
    expect(uniqueAvatarId("m03", ["f01", "m04"])).toBe("m03")
    expect(uniqueAvatarId(undefined, ["m03"])).toBeUndefined()
    for (let index = 0; index < 30; index++) {
      const id = uniqueAvatarId("m03", ["m03", "m04"])
      expect(MALE_AVATAR_IDS).toContain(id)
      expect(["m03", "m04"]).not.toContain(id)
    }
    // Same set full: any free face.
    const otherSet = uniqueAvatarId("f02", FEMALE_AVATAR_IDS)
    expect(MALE_AVATAR_IDS).toContain(otherSet)
  })
})
