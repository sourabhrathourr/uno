/**
 * One deck's playback, sample by sample. It runs inside an AudioWorklet (on
 * the audio thread), so it can play at any speed, backwards for scratching,
 * and ease between speeds like a real platter spinning up or braking.
 *
 * `renderDeck` is copied into the worklet as source text, so it must not use
 * anything outside its own body.
 */

export type DeckRenderState = {
  left: Float32Array
  right: Float32Array
  /** Playhead, in source frames (fractional). */
  position: number
  /** Speed being played right now (1 = normal, negative = backwards). */
  rate: number
  /** Speed the platter is heading toward. */
  target: number
  /** Per-sample easing toward `target`; bigger is snappier. */
  smoothing: number
  /** Loop in source frames; `loopEnd <= loopStart` means no loop. */
  loopStart: number
  loopEnd: number
}

export function renderDeck(
  s: DeckRenderState,
  outL: Float32Array,
  outR: Float32Array,
  frames: number
) {
  const left = s.left
  const right = s.right
  const length = left.length
  const looping = s.loopEnd > s.loopStart && s.loopStart >= 0
  let position = s.position
  let rate = s.rate
  const target = s.target
  const k = s.smoothing
  for (let i = 0; i < frames; i++) {
    rate += (target - rate) * k
    if (position >= 0 && position < length - 1) {
      const index = Math.floor(position)
      const frac = position - index
      outL[i] = left[index] + (left[index + 1] - left[index]) * frac
      outR[i] = right[index] + (right[index + 1] - right[index]) * frac
    } else {
      outL[i] = 0
      outR[i] = 0
    }
    position += rate
    if (looping && rate > 0 && position >= s.loopEnd)
      position -= s.loopEnd - s.loopStart
    if (position < 0) position = 0
    else if (position > length) position = length
  }
  // Settle exactly, so a stopped deck doesn't creep.
  if (Math.abs(rate - target) < 1e-5) rate = target
  s.position = position
  s.rate = rate
}

/** The worklet module, built around `renderDeck`'s own source text. */
export function deckProcessorSource() {
  return `
const renderDeck = ${renderDeck.toString()};
class UnoDeckProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.s = {
      left: new Float32Array(2), right: new Float32Array(2),
      position: 0, rate: 0, target: 0, smoothing: 0.002,
      loopStart: -1, loopEnd: -1,
    };
    this.blocks = 0;
    this.port.onmessage = (event) => {
      const m = event.data;
      if (m.type === "load") {
        this.s.left = m.left;
        this.s.right = m.right;
        this.s.position = 0;
        this.s.rate = 0;
        this.s.target = 0;
        this.s.loopStart = -1;
        this.s.loopEnd = -1;
      } else if (m.type === "set") {
        Object.assign(this.s, m.values);
      }
      this.report();
    };
  }
  report() {
    this.port.postMessage({ position: this.s.position, rate: this.s.rate, time: currentTime });
  }
  process(inputs, outputs) {
    const out = outputs[0];
    const l = out[0];
    if (!l) return true;
    const r = out[1] || l;
    renderDeck(this.s, l, r, l.length);
    if (++this.blocks % 6 === 0) this.report();
    return true;
  }
}
registerProcessor("uno-deck", UnoDeckProcessor);
`
}
