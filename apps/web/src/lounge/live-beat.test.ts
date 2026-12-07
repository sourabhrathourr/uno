import { describe, expect, it } from "vitest"

import { LiveBeatTracker } from "./live-beat"

/** Feeds a kick (a burst of bass) every beat at `bpm`, frame by frame. */
function run(tracker: LiveBeatTracker, bpm: number, seconds: number) {
  const dt = 1 / 60
  const period = 60 / bpm
  let kicks = 0
  let previousKick = 0
  for (let t = 0; t < seconds; t += dt) {
    const sinceBeat = t % period
    const bass = sinceBeat < 0.06 ? 0.85 : 0.2
    tracker.step(bass, 0.5, bpm, dt)
    if (tracker.kick > 0.99 && previousKick <= 0.99) kicks++
    previousKick = tracker.kick
  }
  return kicks
}

describe("LiveBeatTracker", () => {
  it("fires once per kick drum", () => {
    const tracker = new LiveBeatTracker()
    const kicks = run(tracker, 124, 10)
    expect(kicks).toBeGreaterThanOrEqual(19)
    expect(kicks).toBeLessThanOrEqual(21)
  })

  it("counts beats in step with the music", () => {
    const tracker = new LiveBeatTracker()
    run(tracker, 120, 10)
    expect(tracker.beat).toBeGreaterThan(19)
    expect(tracker.beat).toBeLessThan(21)
  })

  it("stays quiet on steady bass", () => {
    const tracker = new LiveBeatTracker()
    for (let i = 0; i < 300; i++) tracker.step(0.6, 0.5, 120, 1 / 60)
    expect(tracker.kick).toBeLessThan(0.05)
  })

  it("reads the mood from tempo and loudness", () => {
    const tracker = new LiveBeatTracker()
    for (let i = 0; i < 120; i++) tracker.step(0.3, 0.5, 128, 1 / 60)
    expect(tracker.mood(128)).toBe("hype")
    expect(tracker.mood(110)).toBe("groove")
    expect(tracker.mood(85)).toBe("chill")
    const quiet = new LiveBeatTracker()
    expect(quiet.mood(128)).toBe("chill")
  })
})
