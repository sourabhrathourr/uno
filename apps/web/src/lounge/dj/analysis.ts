/**
 * Reads a decoded song once when it's loaded: a coloured waveform for the
 * decks (bass, mids and highs per slice), and its tempo and beat grid so
 * SYNC can line two songs up.
 */

export type TrackAnalysis = {
  durationSec: number
  /** Slices per second in `low`/`mid`/`high`. */
  peaksPerSec: number
  /** Loudest level per slice, 0..255, by band. */
  low: Uint8Array
  mid: Uint8Array
  high: Uint8Array
  /** Beats per minute at normal speed. */
  bpm: number
  /** Song time (seconds) of a beat; the grid runs both ways from it. */
  firstBeatSec: number
}

const PEAKS_PER_SEC = 80
const ENVELOPE_RATE = 200
const MIN_BPM = 70
const MAX_BPM = 180

/** One-pole low-pass coefficient for a cutoff frequency. */
function onePole(cutoffHz: number, sampleRate: number) {
  return 1 - Math.exp((-2 * Math.PI * cutoffHz) / sampleRate)
}

export function analyzeTrack(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number
): TrackAnalysis {
  const frames = left.length
  const durationSec = frames / sampleRate
  const slices = Math.max(1, Math.ceil(durationSec * PEAKS_PER_SEC))
  const perSlice = sampleRate / PEAKS_PER_SEC
  const envelopeLength = Math.max(1, Math.ceil(durationSec * ENVELOPE_RATE))
  const perEnvelope = sampleRate / ENVELOPE_RATE

  const lowPeaks = new Float32Array(slices)
  const midPeaks = new Float32Array(slices)
  const highPeaks = new Float32Array(slices)
  const bassEnergy = new Float32Array(envelopeLength)

  const kLow = onePole(180, sampleRate)
  const kHigh = onePole(2_500, sampleRate)
  let lowState = 0
  let highState = 0
  for (let i = 0; i < frames; i++) {
    const x = (left[i] + right[i]) * 0.5
    lowState += (x - lowState) * kLow
    highState += (x - highState) * kHigh
    const low = Math.abs(lowState)
    const mid = Math.abs(highState - lowState)
    const high = Math.abs(x - highState)
    const slice = Math.floor(i / perSlice)
    if (low > lowPeaks[slice]) lowPeaks[slice] = low
    if (mid > midPeaks[slice]) midPeaks[slice] = mid
    if (high > highPeaks[slice]) highPeaks[slice] = high
    bassEnergy[Math.floor(i / perEnvelope)] += lowState * lowState
  }

  const toBytes = (peaks: Float32Array, gain: number) => {
    let max = 1e-6
    for (const value of peaks) if (value > max) max = value
    const bytes = new Uint8Array(peaks.length)
    const scale = (255 / max) * gain
    for (let i = 0; i < peaks.length; i++)
      bytes[i] = Math.min(255, Math.round(peaks[i] * scale))
    return bytes
  }

  const { bpm, firstBeatSec } = detectTempo(bassEnergy, ENVELOPE_RATE)
  return {
    durationSec,
    peaksPerSec: PEAKS_PER_SEC,
    low: toBytes(lowPeaks, 1),
    mid: toBytes(midPeaks, 0.9),
    high: toBytes(highPeaks, 0.8),
    bpm,
    firstBeatSec,
  }
}

/**
 * Tempo from a bass energy envelope: autocorrelate the onsets for a rough
 * tempo, then slide a beat comb across the whole song to pin the exact tempo
 * and where the beats fall.
 */
export function detectTempo(
  energy: Float32Array,
  rate: number
): { bpm: number; firstBeatSec: number } {
  const n = energy.length
  // Onset strength: how sharply the (log) bass energy rises.
  const onset = new Float32Array(n)
  let previous = Math.log1p(energy[0] * 1_000)
  for (let i = 1; i < n; i++) {
    const level = Math.log1p(energy[i] * 1_000)
    onset[i] = Math.max(0, level - previous)
    previous = level
  }
  // Remove the slow trend so only the hits stay.
  const window = Math.round(rate * 0.5)
  const flux = new Float32Array(n)
  let sum = 0
  for (let i = 0; i < n; i++) {
    sum += onset[i]
    if (i >= window) sum -= onset[i - window]
    const mean = sum / Math.min(i + 1, window)
    flux[i] = Math.max(0, onset[i] - mean)
  }

  const minLag = Math.floor((rate * 60) / MAX_BPM)
  const maxLag = Math.ceil((rate * 60) / MIN_BPM)
  if (n < maxLag * 4) return { bpm: 120, firstBeatSec: 0 }

  let bestLag = minLag
  let bestScore = -Infinity
  for (let lag = minLag; lag <= maxLag; lag++) {
    let score = 0
    for (let i = lag; i < n; i++) score += flux[i] * flux[i - lag]
    // Lean toward dance tempos (around 120) when two lags score alike.
    const bpm = (rate * 60) / lag
    const prior = Math.exp(-0.5 * (Math.log2(bpm / 120) / 0.9) ** 2)
    score *= 0.6 + 0.4 * prior
    if (score > bestScore) {
      bestScore = score
      bestLag = lag
    }
  }
  const rough = (rate * 60) / bestLag

  // Fine search: ±2.5% around the rough tempo, every beat phase.
  let bestBpm = rough
  let bestPhase = 0
  bestScore = -Infinity
  for (let bpm = rough * 0.975; bpm <= rough * 1.025; bpm += 0.02) {
    const period = (rate * 60) / bpm
    const phases = Math.ceil(period)
    for (let phase = 0; phase < phases; phase++) {
      let score = 0
      for (let t = phase; t < n; t += period) score += flux[Math.round(t)] ?? 0
      if (score > bestScore) {
        bestScore = score
        bestBpm = bpm
        bestPhase = phase
      }
    }
  }
  return {
    bpm: Math.round(bestBpm * 100) / 100,
    firstBeatSec: bestPhase / rate,
  }
}

/** Beat phase 0..1 at a song position. */
export function beatPhase(
  positionSec: number,
  bpm: number,
  firstBeatSec: number
) {
  const beats = ((positionSec - firstBeatSec) * bpm) / 60
  return beats - Math.floor(beats)
}

/** The song time of the beat nearest `positionSec`. */
export function nearestBeat(
  positionSec: number,
  bpm: number,
  firstBeatSec: number
) {
  const period = 60 / bpm
  return (
    firstBeatSec + Math.round((positionSec - firstBeatSec) / period) * period
  )
}

/**
 * How far (seconds of song B) to move deck B so its beats land with deck A's.
 * Moves at most half a beat either way.
 */
export function phaseCorrection(phaseA: number, phaseB: number, bpmB: number) {
  let delta = phaseA - phaseB
  if (delta > 0.5) delta -= 1
  if (delta < -0.5) delta += 1
  return (delta * 60) / bpmB
}
