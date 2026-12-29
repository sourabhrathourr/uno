import { beatPhase, nearestBeat, phaseCorrection } from "./analysis"
import { deckProcessorSource } from "./deck-core"
import type { TrackAnalysis } from "./analysis"

/**
 * The DJ's mixer, built on Web Audio. Two decks, each:
 *   deck worklet → trim → EQ (low/mid/high) → filter → channel fader →
 *   crossfader side
 * then master → echo/reverb sends → limiter → out to the DJ's speakers and to
 * a stream the room listens to.
 */

export type DeckId = 0 | 1

export type LoadedTrack = {
  key: string
  title: string
  artist?: string
  buffer: AudioBuffer
  analysis: TrackAnalysis
}

export type DeckView = {
  track: { key: string; title: string; artist?: string } | null
  analysis: TrackAnalysis | null
  playing: boolean
  /** Tempo fader, -1..1 → ±range. */
  tempo: number
  tempoRange: number
  cueSec: number
  hotCues: Array<number | null>
  loopBeats: number | null
  eq: { low: number; mid: number; high: number }
  filter: number
  fader: number
  /** Effective BPM after the tempo fader. */
  bpm: number | null
}

export type MixerView = {
  decks: [DeckView, DeckView]
  crossfader: number
  echo: number
  reverb: number
  monitor: number
}

const SMOOTH_PLAY = 0.0012
const SMOOTH_BRAKE = 0.0006
const SMOOTH_SCRATCH = 0.004

function emptyDeck(): DeckView {
  return {
    track: null,
    analysis: null,
    playing: false,
    tempo: 0,
    tempoRange: 0.08,
    cueSec: 0,
    hotCues: [null, null, null, null],
    loopBeats: null,
    eq: { low: 0, mid: 0, high: 0 },
    filter: 0,
    fader: 0.85,
    bpm: null,
  }
}

/** EQ knob -1..1 → dB: down to a full kill, up to +6. */
function eqGain(value: number) {
  return value >= 0 ? value * 6 : value <= -0.98 ? -60 : value * 30
}

class Deck {
  readonly node: AudioWorkletNode
  readonly input: GainNode
  readonly low: BiquadFilterNode
  readonly mid: BiquadFilterNode
  readonly high: BiquadFilterNode
  readonly lowpass: BiquadFilterNode
  readonly highpass: BiquadFilterNode
  readonly fader: GainNode
  readonly side: GainNode
  view: DeckView = emptyDeck()
  private track: LoadedTrack | null = null
  private position = 0
  private rate = 0
  private reportedAt = 0
  private scratching = false
  private bend = 0

  constructor(
    private readonly ctx: AudioContext,
    destination: AudioNode,
    private readonly changed: () => void
  ) {
    this.node = new AudioWorkletNode(ctx, "uno-deck", {
      numberOfInputs: 0,
      numberOfOutputs: 1,
      outputChannelCount: [2],
    })
    this.node.port.onmessage = (
      event: MessageEvent<{
        position: number
        rate: number
      }>
    ) => {
      this.position = event.data.position
      this.rate = event.data.rate
      this.reportedAt = performance.now()
    }
    this.input = ctx.createGain()
    this.low = ctx.createBiquadFilter()
    this.low.type = "lowshelf"
    this.low.frequency.value = 220
    this.mid = ctx.createBiquadFilter()
    this.mid.type = "peaking"
    this.mid.frequency.value = 1_000
    this.mid.Q.value = 0.7
    this.high = ctx.createBiquadFilter()
    this.high.type = "highshelf"
    this.high.frequency.value = 3_200
    this.lowpass = ctx.createBiquadFilter()
    this.lowpass.type = "lowpass"
    this.lowpass.frequency.value = 22_000
    this.lowpass.Q.value = 0.9
    this.highpass = ctx.createBiquadFilter()
    this.highpass.type = "highpass"
    this.highpass.frequency.value = 10
    this.highpass.Q.value = 0.9
    this.fader = ctx.createGain()
    this.side = ctx.createGain()
    this.node
      .connect(this.input)
      .connect(this.low)
      .connect(this.mid)
      .connect(this.high)
      .connect(this.lowpass)
      .connect(this.highpass)
      .connect(this.fader)
      .connect(this.side)
      .connect(destination)
    this.setFader(this.view.fader)
  }

  private get sampleRate() {
    return this.track?.buffer.sampleRate ?? this.ctx.sampleRate
  }

  private send(values: Record<string, number>) {
    this.node.port.postMessage({ type: "set", values })
  }

  private update(patch: Partial<DeckView>) {
    this.view = { ...this.view, ...patch }
    this.view.bpm = this.view.analysis
      ? this.view.analysis.bpm * this.speed()
      : null
    this.changed()
  }

  /** Playback speed from the tempo fader alone. */
  speed() {
    return 1 + this.view.tempo * this.view.tempoRange
  }

  /** Where the playhead is now, in song seconds, between worklet reports. */
  positionSec() {
    if (!this.track) return 0
    const elapsed = (performance.now() - this.reportedAt) / 1_000
    const frames = this.position + this.rate * elapsed * this.ctx.sampleRate
    return Math.max(
      0,
      Math.min(this.track.buffer.duration, frames / this.sampleRate)
    )
  }

  /** Audible right now: playing with its fader and crossfader side up. */
  loudness() {
    if (!this.view.playing) return 0
    return this.fader.gain.value * this.side.gain.value
  }

  load(track: LoadedTrack) {
    this.track = track
    // Copies: the worklet owns its samples, the AudioBuffer stays usable.
    const left = new Float32Array(track.buffer.getChannelData(0))
    const right =
      track.buffer.numberOfChannels > 1
        ? new Float32Array(track.buffer.getChannelData(1))
        : left
    this.node.port.postMessage({ type: "load", left, right }, [
      left.buffer,
      ...(right === left ? [] : [right.buffer]),
    ])
    this.position = 0
    this.rate = 0
    this.reportedAt = performance.now()
    const firstBeat = track.analysis.firstBeatSec
    this.update({
      track: { key: track.key, title: track.title, artist: track.artist },
      analysis: track.analysis,
      playing: false,
      cueSec: firstBeat,
      hotCues: [null, null, null, null],
      loopBeats: null,
    })
    this.seek(firstBeat)
  }

  private applyRate() {
    if (this.scratching) return
    const target = this.view.playing ? this.speed() + this.bend : 0
    this.send({
      target: target * (this.sampleRate / this.ctx.sampleRate),
      smoothing: this.view.playing ? SMOOTH_PLAY : SMOOTH_BRAKE,
    })
  }

  play() {
    if (!this.track) return
    this.update({ playing: true })
    this.applyRate()
  }

  pause() {
    this.update({ playing: false })
    this.applyRate()
  }

  togglePlay() {
    if (this.view.playing) this.pause()
    else this.play()
  }

  /**
   * Like a CDJ: while playing, jump back to the cue point and stop; while
   * stopped, set the cue point here (snapped to the nearest beat).
   */
  cue() {
    if (!this.track) return
    if (this.view.playing) {
      this.update({ playing: false })
      this.send({ rate: 0, target: 0 })
      this.seek(this.view.cueSec)
      return
    }
    const here = this.snap(this.positionSec())
    this.update({ cueSec: here })
    this.seek(here)
  }

  seek(seconds: number) {
    if (!this.track) return
    const clamped = Math.max(0, Math.min(this.track.buffer.duration, seconds))
    this.position = clamped * this.sampleRate
    this.reportedAt = performance.now()
    const loop = this.loopFrames(clamped)
    this.send({ position: this.position, ...loop })
  }

  private snap(seconds: number) {
    const analysis = this.view.analysis
    return analysis
      ? Math.max(0, nearestBeat(seconds, analysis.bpm, analysis.firstBeatSec))
      : seconds
  }

  hotCue(index: number) {
    if (!this.track) return
    const at = this.view.hotCues[index]
    if (at === null) {
      const hotCues = [...this.view.hotCues]
      hotCues[index] = this.snap(this.positionSec())
      this.update({ hotCues })
      return
    }
    this.seek(at)
    if (!this.view.playing) this.play()
  }

  clearHotCue(index: number) {
    const hotCues = [...this.view.hotCues]
    hotCues[index] = null
    this.update({ hotCues })
  }

  private loopFrames(fromSec: number, beats = this.view.loopBeats) {
    const analysis = this.view.analysis
    if (!beats || !analysis) return { loopStart: -1, loopEnd: -1 }
    const period = 60 / analysis.bpm
    // Start on the beat at or just before the playhead.
    const start =
      analysis.firstBeatSec +
      Math.floor((fromSec - analysis.firstBeatSec) / period + 0.02) * period
    return {
      loopStart: Math.max(0, start) * this.sampleRate,
      loopEnd: Math.max(0, start + beats * period) * this.sampleRate,
    }
  }

  /** Toggles a loop of `beats` from the current beat. */
  loop(beats: number) {
    if (!this.track) return
    const next = this.view.loopBeats === beats ? null : beats
    this.update({ loopBeats: next })
    this.send(this.loopFrames(this.positionSec(), next))
  }

  setTempo(value: number) {
    this.update({ tempo: Math.max(-1, Math.min(1, value)) })
    this.applyRate()
  }

  setTempoRange(range: number) {
    this.update({ tempoRange: range })
    this.applyRate()
  }

  /** Pitch bend while a nudge is held (like pushing the platter edge). */
  nudge(amount: number) {
    this.bend = amount
    this.applyRate()
  }

  scratchStart() {
    if (!this.track) return
    this.scratching = true
    this.send({ target: 0, smoothing: SMOOTH_SCRATCH })
  }

  /** Platter speed under the hand (1 = normal forward). */
  scratchMove(speed: number) {
    if (!this.scratching) return
    const clamped = Math.max(-4, Math.min(4, speed))
    this.send({
      target: clamped * (this.sampleRate / this.ctx.sampleRate),
      smoothing: SMOOTH_SCRATCH,
    })
  }

  scratchEnd() {
    this.scratching = false
    this.applyRate()
  }

  /** Matches this deck's tempo and beat to `other`. */
  syncTo(other: Deck) {
    const mine = this.view.analysis
    const theirs = other.view.analysis
    if (!mine || !theirs) return
    const targetBpm = theirs.bpm * other.speed()
    // Half or double time when that's the closer match.
    let ratio = targetBpm / mine.bpm
    if (ratio > 1.5) ratio /= 2
    if (ratio < 0.75) ratio *= 2
    const range = Math.max(this.view.tempoRange, Math.abs(ratio - 1) * 1.05)
    const nextRange = range > 0.16 ? 0.5 : range > 0.08 ? 0.16 : 0.08
    this.view.tempoRange = nextRange
    this.setTempo((ratio - 1) / nextRange)
    if (this.view.playing && other.view.playing) {
      const phaseA = beatPhase(
        other.positionSec(),
        theirs.bpm,
        theirs.firstBeatSec
      )
      const phaseB = beatPhase(this.positionSec(), mine.bpm, mine.firstBeatSec)
      this.seek(this.positionSec() + phaseCorrection(phaseA, phaseB, mine.bpm))
    }
  }

  setEq(band: "low" | "mid" | "high", value: number) {
    const clamped = Math.max(-1, Math.min(1, value))
    this[band].gain.setTargetAtTime(eqGain(clamped), this.ctx.currentTime, 0.01)
    this.update({ eq: { ...this.view.eq, [band]: clamped } })
  }

  /** -1..1: left sweeps a low-pass down, right sweeps a high-pass up. */
  setFilter(value: number) {
    const clamped = Math.max(-1, Math.min(1, value))
    const now = this.ctx.currentTime
    const dead = Math.abs(clamped) < 0.03
    const lowCut =
      dead || clamped > 0 ? 22_000 : 22_000 * Math.pow(150 / 22_000, -clamped)
    const highCut =
      dead || clamped < 0 ? 10 : 20 * Math.pow(6_000 / 20, clamped)
    this.lowpass.frequency.setTargetAtTime(lowCut, now, 0.02)
    this.highpass.frequency.setTargetAtTime(highCut, now, 0.02)
    const q = dead ? 0.7 : 0.7 + Math.abs(clamped) * 4
    this.lowpass.Q.setTargetAtTime(q, now, 0.02)
    this.highpass.Q.setTargetAtTime(q, now, 0.02)
    this.update({ filter: clamped })
  }

  setFader(value: number) {
    const clamped = Math.max(0, Math.min(1, value))
    this.fader.gain.setTargetAtTime(
      clamped * clamped,
      this.ctx.currentTime,
      0.01
    )
    this.update({ fader: clamped })
  }
}

let workletUrl: string | null = null

export class DjEngine {
  readonly ctx: AudioContext
  readonly analyser: AnalyserNode
  readonly stream: MediaStream
  private readonly decks: [Deck, Deck]
  private readonly master: GainNode
  private readonly echoSend: GainNode
  private readonly echoDelay: DelayNode
  private readonly echoFeedback: GainNode
  private readonly reverbSend: GainNode
  private readonly monitor: GainNode
  private readonly hiss: GainNode
  private crossfader = 0
  private echo = 0
  private reverb = 0
  private monitorLevel = 0.8
  private view: MixerView
  private readonly listeners = new Set<() => void>()

  static async create() {
    const ctx = new AudioContext({ latencyHint: "interactive" })
    workletUrl ??= URL.createObjectURL(
      new Blob([deckProcessorSource()], { type: "text/javascript" })
    )
    await ctx.audioWorklet.addModule(workletUrl)
    return new DjEngine(ctx)
  }

  private constructor(ctx: AudioContext) {
    this.ctx = ctx
    this.master = ctx.createGain()

    // Echo: a beat-timed delay fed back into itself.
    this.echoSend = ctx.createGain()
    this.echoSend.gain.value = 0
    this.echoDelay = ctx.createDelay(4)
    this.echoDelay.delayTime.value = 0.375
    this.echoFeedback = ctx.createGain()
    this.echoFeedback.gain.value = 0
    const echoTone = ctx.createBiquadFilter()
    echoTone.type = "bandpass"
    echoTone.frequency.value = 1_800
    echoTone.Q.value = 0.5

    // Reverb: a generated hall.
    this.reverbSend = ctx.createGain()
    this.reverbSend.gain.value = 0
    const convolver = ctx.createConvolver()
    convolver.buffer = hallImpulse(ctx, 2.8)

    const limiter = ctx.createDynamicsCompressor()
    limiter.threshold.value = -4
    limiter.knee.value = 2
    limiter.ratio.value = 18
    limiter.attack.value = 0.002
    limiter.release.value = 0.2

    this.master.connect(limiter)
    this.master.connect(this.echoSend).connect(this.echoDelay)
    this.echoDelay.connect(echoTone).connect(this.echoFeedback)
    this.echoFeedback.connect(this.echoDelay)
    echoTone.connect(limiter)
    this.master.connect(this.reverbSend).connect(convolver).connect(limiter)

    this.analyser = ctx.createAnalyser()
    this.analyser.fftSize = 2_048
    this.analyser.smoothingTimeConstant = 0.6
    limiter.connect(this.analyser)

    const out = ctx.createMediaStreamDestination()
    out.channelCount = 2
    limiter.connect(out)
    this.stream = out.stream

    this.monitor = ctx.createGain()
    this.monitor.gain.value = this.monitorLevel
    limiter.connect(this.monitor).connect(ctx.destination)

    // CO2 cannon hiss: shaped noise, mixed in so the room hears it too.
    this.hiss = ctx.createGain()
    this.hiss.gain.value = 0
    const noise = ctx.createBufferSource()
    noise.buffer = noiseBuffer(ctx, 2)
    noise.loop = true
    const hissTone = ctx.createBiquadFilter()
    hissTone.type = "highpass"
    hissTone.frequency.value = 1_400
    const hissBody = ctx.createBiquadFilter()
    hissBody.type = "peaking"
    hissBody.frequency.value = 5_500
    hissBody.gain.value = 6
    noise.connect(hissTone).connect(hissBody).connect(this.hiss)
    this.hiss.connect(limiter)
    noise.start()

    const changed = () => this.emit()
    this.decks = [
      new Deck(ctx, this.master, changed),
      new Deck(ctx, this.master, changed),
    ]
    this.view = this.snapshot()
    this.setCrossfader(0)
  }

  private snapshot(): MixerView {
    return {
      decks: [this.decks[0].view, this.decks[1].view],
      crossfader: this.crossfader,
      echo: this.echo,
      reverb: this.reverb,
      monitor: this.monitorLevel,
    }
  }

  private emit() {
    // `decks` may not exist yet while the decks are being built.
    if (!(this.decks as [Deck, Deck] | undefined)) return
    this.view = this.snapshot()
    for (const listener of this.listeners) listener()
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  getView = () => this.view

  deck(id: DeckId) {
    return this.decks[id]
  }

  async resume() {
    if (this.ctx.state !== "running") await this.ctx.resume()
  }

  /** Equal-power crossfade, -1 (deck A) .. 1 (deck B). */
  setCrossfader(value: number) {
    this.crossfader = Math.max(-1, Math.min(1, value))
    const t = (this.crossfader + 1) / 2
    const now = this.ctx.currentTime
    this.decks[0].side.gain.setTargetAtTime(
      Math.cos((t * Math.PI) / 2),
      now,
      0.005
    )
    this.decks[1].side.gain.setTargetAtTime(
      Math.sin((t * Math.PI) / 2),
      now,
      0.005
    )
    this.emit()
  }

  setEcho(value: number) {
    this.echo = Math.max(0, Math.min(1, value))
    const now = this.ctx.currentTime
    this.echoSend.gain.setTargetAtTime(this.echo * 0.8, now, 0.03)
    this.echoFeedback.gain.setTargetAtTime(this.echo * 0.62, now, 0.03)
    this.retimeEcho()
    this.emit()
  }

  setReverb(value: number) {
    this.reverb = Math.max(0, Math.min(1, value))
    this.reverbSend.gain.setTargetAtTime(
      this.reverb * 0.9,
      this.ctx.currentTime,
      0.05
    )
    this.emit()
  }

  /** Your own speakers only; the room hears the full mix. */
  setMonitor(value: number) {
    this.monitorLevel = Math.max(0, Math.min(1, value))
    this.monitor.gain.setTargetAtTime(
      this.monitorLevel,
      this.ctx.currentTime,
      0.02
    )
    this.emit()
  }

  /** CO2 cannons: a hard burst of hiss that settles while held. */
  blast(on: boolean) {
    const gain = this.hiss.gain
    const now = this.ctx.currentTime
    gain.cancelScheduledValues(now)
    gain.setValueAtTime(gain.value, now)
    if (on) {
      gain.linearRampToValueAtTime(0.32, now + 0.03)
      gain.setTargetAtTime(0.2, now + 0.3, 0.6)
    } else {
      gain.setTargetAtTime(0, now, 0.12)
    }
  }

  /** The deck the crowd mostly hears, if any is playing. */
  leadDeck(): DeckId | null {
    const [a, b] = [this.decks[0].loudness(), this.decks[1].loudness()]
    if (a < 0.02 && b < 0.02) return null
    return a >= b ? 0 : 1
  }

  /** Echo repeats on dotted eighths of the lead deck's tempo. */
  retimeEcho() {
    const lead = this.leadDeck()
    const bpm = lead === null ? null : this.decks[lead].view.bpm
    const seconds = bpm ? (60 / bpm) * 0.75 : 0.375
    this.echoDelay.delayTime.setTargetAtTime(seconds, this.ctx.currentTime, 0.1)
  }

  sync(id: DeckId) {
    this.decks[id].syncTo(this.decks[id === 0 ? 1 : 0])
  }

  async close() {
    this.listeners.clear()
    for (const track of this.stream.getTracks()) track.stop()
    await this.ctx.close().catch(() => {})
  }
}

function noiseBuffer(ctx: BaseAudioContext, seconds: number) {
  const length = Math.round(ctx.sampleRate * seconds)
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate)
  for (let channel = 0; channel < 2; channel++) {
    const data = buffer.getChannelData(channel)
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1
  }
  return buffer
}

/** Decaying stereo noise: a cheap, smooth hall reverb. */
function hallImpulse(ctx: BaseAudioContext, seconds: number) {
  const length = Math.round(ctx.sampleRate * seconds)
  const impulse = ctx.createBuffer(2, length, ctx.sampleRate)
  for (let channel = 0; channel < 2; channel++) {
    const data = impulse.getChannelData(channel)
    let smooth = 0
    for (let i = 0; i < length; i++) {
      const decay = Math.pow(1 - i / length, 3.2)
      smooth += (Math.random() * 2 - 1 - smooth) * 0.55
      data[i] = smooth * decay * 0.5
    }
  }
  return impulse
}
