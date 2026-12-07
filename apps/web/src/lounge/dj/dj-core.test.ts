import { describe, expect, it } from "vitest"

import { analyzeTrack, beatPhase, phaseCorrection } from "./analysis"
import { deckProcessorSource, renderDeck } from "./deck-core"
import type { DeckRenderState } from "./deck-core"

function ramp(length: number) {
  const data = new Float32Array(length)
  for (let i = 0; i < length; i++) data[i] = i / length
  return data
}

function deck(overrides: Partial<DeckRenderState> = {}): DeckRenderState {
  const data = ramp(1_000)
  return {
    left: data,
    right: data,
    position: 0,
    rate: 1,
    target: 1,
    smoothing: 1,
    loopStart: -1,
    loopEnd: -1,
    ...overrides,
  }
}

describe("renderDeck", () => {
  it("plays at normal speed", () => {
    const s = deck()
    const out = new Float32Array(128)
    renderDeck(s, out, new Float32Array(128), 128)
    expect(s.position).toBe(128)
    expect(out[10]).toBeCloseTo(10 / 1_000)
  })

  it("interpolates between samples at half speed", () => {
    const s = deck({ rate: 0.5, target: 0.5 })
    const out = new Float32Array(4)
    renderDeck(s, out, new Float32Array(4), 4)
    expect(out[1]).toBeCloseTo(0.5 / 1_000)
    expect(s.position).toBe(2)
  })

  it("plays backwards and stops at the start", () => {
    const s = deck({ position: 50, rate: -1, target: -1 })
    renderDeck(s, new Float32Array(100), new Float32Array(100), 100)
    expect(s.position).toBe(0)
  })

  it("wraps around a loop", () => {
    const s = deck({ position: 90, loopStart: 50, loopEnd: 100 })
    renderDeck(s, new Float32Array(20), new Float32Array(20), 20)
    expect(s.position).toBe(60)
  })

  it("eases toward a new speed instead of jumping", () => {
    const s = deck({ rate: 0, target: 1, smoothing: 0.01 })
    renderDeck(s, new Float32Array(10), new Float32Array(10), 10)
    expect(s.rate).toBeGreaterThan(0)
    expect(s.rate).toBeLessThan(0.2)
  })

  it("is self-contained, so the worklet can run its source", () => {
    const source = deckProcessorSource()
    expect(source).toContain("registerProcessor")
    // Rebuild the function from text alone and run it.
    const rebuilt = new Function(
      `return (${renderDeck.toString()})`
    )() as typeof renderDeck
    const s = deck()
    rebuilt(s, new Float32Array(8), new Float32Array(8), 8)
    expect(s.position).toBe(8)
  })
})

/** A kick drum (a short low thump) on every beat. */
function kickTrack(bpm: number, firstBeat: number, seconds: number) {
  const rate = 22_050
  const data = new Float32Array(rate * seconds)
  const period = 60 / bpm
  for (let t = firstBeat; t < seconds; t += period) {
    const start = Math.round(t * rate)
    for (let i = 0; i < rate * 0.12 && start + i < data.length; i++) {
      const env = Math.exp(-i / (rate * 0.03))
      data[start + i] += Math.sin((2 * Math.PI * 60 * i) / rate) * env * 0.8
    }
  }
  // A little hiss so the highs aren't empty.
  for (let i = 0; i < data.length; i++)
    data[i] += ((Math.sin(i * 12.9898) * 43758.5453) % 1) * 0.01
  return { data, rate }
}

describe("analyzeTrack", () => {
  for (const bpm of [92, 124, 140, 174]) {
    it(`finds ${bpm} BPM and where the beats fall`, () => {
      const firstBeat = 0.31
      const { data, rate } = kickTrack(bpm, firstBeat, 40)
      const result = analyzeTrack(data, data, rate)
      expect(Math.abs(result.bpm - bpm)).toBeLessThan(0.6)
      // The grid lands on the kicks (within 20 ms of one).
      const phase = beatPhase(firstBeat, result.bpm, result.firstBeatSec)
      const offBeat = Math.min(phase, 1 - phase) * (60 / result.bpm)
      expect(offBeat).toBeLessThan(0.02)
    })
  }

  it("makes waveform peaks for the whole song", () => {
    const { data, rate } = kickTrack(120, 0, 10)
    const result = analyzeTrack(data, data, rate)
    expect(result.low.length).toBe(result.peaksPerSec * 10)
    expect(Math.max(...result.low)).toBe(255)
  })
})

describe("phaseCorrection", () => {
  it("moves the shorter way round", () => {
    expect(phaseCorrection(0.1, 0.9, 120)).toBeCloseTo(0.1)
    expect(phaseCorrection(0.9, 0.1, 120)).toBeCloseTo(-0.1)
    expect(phaseCorrection(0.5, 0.25, 120)).toBeCloseTo(0.125)
  })
})
