import type { Mood } from "./beat"

/**
 * Follows a live DJ mix by ear: unlike YouTube songs, the DJ's stream can be
 * heard by the page, so the lights react to the actual kick drum. Bass
 * energy jumping above its recent average is a kick; the DJ's tempo keeps the
 * beat counter running between kicks and the kicks keep it in phase.
 */
export class LiveBeatTracker {
  beat = 0
  kick = 0
  /** 0..1, smoothed overall loudness. */
  loudness = 0
  private bassAverage = 0
  private previousBass = 0
  private lastKickAt = -10
  private time = 0
  private freq: Uint8Array<ArrayBuffer> | null = null

  /** Reads the analyser and steps the tracker. */
  listen(analyser: AnalyserNode, bpm: number | null, dt: number) {
    if (this.freq?.length !== analyser.frequencyBinCount)
      this.freq = new Uint8Array(analyser.frequencyBinCount)
    analyser.getByteFrequencyData(this.freq)
    const binHz = analyser.context.sampleRate / analyser.fftSize
    const bassTop = Math.max(1, Math.round(140 / binHz))
    let bass = 0
    for (let i = 1; i <= bassTop; i++) bass += this.freq[i]
    bass /= bassTop * 255
    let all = 0
    const step = 4
    for (let i = 0; i < this.freq.length; i += step) all += this.freq[i]
    const loud = all / ((this.freq.length / step) * 255)
    this.step(bass, loud, bpm, dt)
  }

  /** One step from bass and overall levels (0..1). Separate for tests. */
  step(bass: number, loud: number, bpm: number | null, dt: number) {
    this.time += dt
    const period = 60 / (bpm && bpm > 0 ? bpm : 120)
    const rising = bass > this.previousBass
    const onset =
      rising &&
      bass > this.bassAverage * 1.18 + 0.04 &&
      this.time - this.lastKickAt > period * 0.55
    this.bassAverage += (bass - this.bassAverage) * Math.min(1, dt * 3)
    this.previousBass = bass
    this.loudness += (loud * 2.2 - this.loudness) * Math.min(1, dt * 4)
    this.loudness = Math.min(1, Math.max(0, this.loudness))

    this.beat += dt / period
    if (onset) {
      this.lastKickAt = this.time
      this.kick = 1
      // Pull the beat counter halfway onto this kick.
      const phase = this.beat - Math.floor(this.beat)
      this.beat += phase > 0.5 ? (1 - phase) * 0.5 : -phase * 0.5
    } else {
      this.kick *= Math.exp(-dt * 7)
    }
  }

  /** Mood from the DJ's tempo and how loud the mix is. */
  mood(bpm: number | null): Mood {
    if (this.loudness < 0.12) return "chill"
    if (!bpm) return "groove"
    if (bpm < 96) return "chill"
    if (bpm < 122) return "groove"
    return "hype"
  }
}
