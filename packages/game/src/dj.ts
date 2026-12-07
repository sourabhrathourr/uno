/**
 * The lounge DJ booth: one player at a time takes the decks, mixes songs in
 * their own browser and streams the mix to the rest of the room over WebRTC.
 * The server only keeps who is on the decks and what they're playing, and
 * relays the WebRTC handshake between the DJ and each listener.
 */

export type DjNowPlaying = {
  title: string
  artist?: string
  /** Tempo of the deck the crowd mostly hears, after the tempo fader. */
  bpm?: number
}

export type DjBooth = {
  djPlayerId: string
  djName: string
  /** Server time (ms) the DJ took the decks. */
  since: number
  /** True while at least one deck is playing out loud. */
  live: boolean
  nowPlaying: DjNowPlaying | null
}

export type DjStatusInput = {
  live: boolean
  nowPlaying: DjNowPlaying | null
}

/**
 * WebRTC handshake messages. A listener asks with "request"; the DJ answers
 * with an "offer" for a fresh connection `id`; candidates and "bye" carry the
 * same id so stale connections are ignored.
 */
export type DjSignal =
  | { type: "request" }
  | { type: "offer"; id: string; sdp: string }
  | { type: "answer"; id: string; sdp: string }
  | {
      type: "candidate"
      id: string
      candidate: string
      sdpMid: string | null
      sdpMLineIndex: number | null
    }
  | { type: "bye"; id: string }

/** CO2 cannon jets on the stage: on while the DJ holds the button. */
export type DjBlastEvent = { on: boolean }

/** From a listener, `to` is omitted: it goes to the DJ. */
export type DjSignalInput = { to?: string; signal: DjSignal }
export type DjSignalEvent = { from: string; signal: DjSignal }

export const DJ_MAX_SDP_LENGTH = 20_000
export const DJ_MAX_TITLE_LENGTH = 160

function text(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null
  const trimmed = value.trim()
  return trimmed && trimmed.length <= max ? trimmed : null
}

function id(value: unknown): string | null {
  return typeof value === "string" && /^[\w-]{1,64}$/.test(value) ? value : null
}

export function sanitizeDjSignal(input: unknown): DjSignal | null {
  if (!input || typeof input !== "object") return null
  const value = input as Record<string, unknown>
  switch (value.type) {
    case "request":
      return { type: "request" }
    case "offer":
    case "answer": {
      const signalId = id(value.id)
      const sdp =
        typeof value.sdp === "string" &&
        value.sdp.length > 0 &&
        value.sdp.length <= DJ_MAX_SDP_LENGTH
          ? value.sdp
          : null
      return signalId && sdp ? { type: value.type, id: signalId, sdp } : null
    }
    case "candidate": {
      const signalId = id(value.id)
      const candidate =
        typeof value.candidate === "string" && value.candidate.length <= 2_000
          ? value.candidate
          : null
      if (!signalId || candidate === null) return null
      return {
        type: "candidate",
        id: signalId,
        candidate,
        sdpMid:
          typeof value.sdpMid === "string" ? value.sdpMid.slice(0, 64) : null,
        sdpMLineIndex:
          typeof value.sdpMLineIndex === "number" &&
          Number.isInteger(value.sdpMLineIndex) &&
          value.sdpMLineIndex >= 0 &&
          value.sdpMLineIndex < 16
            ? value.sdpMLineIndex
            : null,
      }
    }
    case "bye": {
      const signalId = id(value.id)
      return signalId ? { type: "bye", id: signalId } : null
    }
    default:
      return null
  }
}

export function sanitizeDjStatus(input: unknown): DjStatusInput | null {
  if (!input || typeof input !== "object") return null
  const value = input as Record<string, unknown>
  if (typeof value.live !== "boolean") return null
  let nowPlaying: DjNowPlaying | null = null
  if (value.nowPlaying && typeof value.nowPlaying === "object") {
    const track = value.nowPlaying as Record<string, unknown>
    const title = text(track.title, DJ_MAX_TITLE_LENGTH)
    if (title) {
      const artist = text(track.artist, DJ_MAX_TITLE_LENGTH) ?? undefined
      const bpm =
        typeof track.bpm === "number" &&
        Number.isFinite(track.bpm) &&
        track.bpm >= 40 &&
        track.bpm <= 250
          ? Math.round(track.bpm * 10) / 10
          : undefined
      nowPlaying = { title, artist, bpm }
    }
  }
  return { live: value.live, nowPlaying }
}
