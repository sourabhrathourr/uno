import { analyzeTrack } from "./analysis"
import type { TrackAnalysis } from "./analysis"
import type { LoadedTrack } from "./engine"
import type { MusicTrack } from "@workspace/game"

import { getRealtimeUrl } from "@/lib/realtime"
import { getActiveRoomCode, getPlayerSessionId } from "@/lib/session"

/**
 * Songs the DJ has pulled into the booth this session. Each keeps its
 * compressed bytes (a few MB) and its analysis; the decoded audio (tens of
 * MB) is only rebuilt when the song goes onto a deck.
 */

export type LibraryEntry = {
  key: string
  title: string
  artist?: string
  thumbnailUrl?: string
  source: "youtube" | "file"
  status: "loading" | "analyzing" | "ready" | "error"
  error?: string
  analysis?: TrackAnalysis
}

type Stored = { bytes: ArrayBuffer; analysis: TrackAnalysis }

export class DjLibrary {
  private entries: Array<LibraryEntry> = []
  private readonly stored = new Map<string, Stored>()
  private readonly listeners = new Set<() => void>()

  constructor(private readonly ctx: BaseAudioContext) {}

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  getEntries = () => this.entries

  private patch(key: string, patch: Partial<LibraryEntry>) {
    this.entries = this.entries.map((entry) =>
      entry.key === key ? { ...entry, ...patch } : entry
    )
    for (const listener of this.listeners) listener()
  }

  private add(entry: LibraryEntry) {
    this.entries = [entry, ...this.entries.filter((e) => e.key !== entry.key)]
    for (const listener of this.listeners) listener()
  }

  remove(key: string) {
    this.stored.delete(key)
    this.entries = this.entries.filter((entry) => entry.key !== key)
    for (const listener of this.listeners) listener()
  }

  has(key: string) {
    return this.entries.some((entry) => entry.key === key)
  }

  /** Pulls a YouTube song's audio through the server. */
  addYouTube(track: MusicTrack): string {
    const key = `yt:${track.id}`
    const existing = this.entries.find((entry) => entry.key === key)
    if (existing && existing.status !== "error") return key
    this.add({
      key,
      title: track.title,
      artist: track.artist,
      thumbnailUrl: track.thumbnailUrl,
      source: "youtube",
      status: "loading",
    })
    void (async () => {
      try {
        const url = new URL(`${getRealtimeUrl()}/dj/audio`)
        url.searchParams.set("v", track.id)
        const response = await fetch(url, {
          headers: {
            "X-Room-Code": getActiveRoomCode(),
            "X-Player-Session-Id": getPlayerSessionId(),
          },
        })
        if (!response.ok) {
          const payload = (await response.json().catch(() => null)) as {
            error?: { message?: string }
          } | null
          throw new Error(payload?.error?.message ?? "Couldn't get that song.")
        }
        await this.prepare(key, await response.arrayBuffer())
      } catch (cause) {
        this.patch(key, {
          status: "error",
          error: cause instanceof Error ? cause.message : "Couldn't load it.",
        })
      }
    })()
    return key
  }

  /** A song file from the DJ's own device. */
  addFile(file: File): string {
    const key = `file:${file.name}:${file.size}`
    const name = file.name.replace(/\.[^.]+$/, "")
    const [artist, title] = name.includes(" - ")
      ? name.split(" - ", 2)
      : [undefined, name]
    this.add({ key, title, artist, source: "file", status: "loading" })
    void file
      .arrayBuffer()
      .then((bytes) => this.prepare(key, bytes))
      .catch(() =>
        this.patch(key, {
          status: "error",
          error: "That file isn't a song this browser can play.",
        })
      )
    return key
  }

  private async prepare(key: string, bytes: ArrayBuffer) {
    this.patch(key, { status: "analyzing" })
    const buffer = await this.decode(bytes)
    // Let the "analyzing" state paint before the heavy loop runs.
    await new Promise((resolve) => setTimeout(resolve, 16))
    const left = buffer.getChannelData(0)
    const right = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : left
    const analysis = analyzeTrack(left, right, buffer.sampleRate)
    this.stored.set(key, { bytes, analysis })
    this.patch(key, { status: "ready", analysis })
  }

  private decode(bytes: ArrayBuffer) {
    // decodeAudioData takes ownership of its input, so hand it a copy.
    return this.ctx.decodeAudioData(bytes.slice(0))
  }

  /** Decodes a ready song for a deck. */
  async loadForDeck(key: string): Promise<LoadedTrack | null> {
    const entry = this.entries.find((e) => e.key === key)
    const stored = this.stored.get(key)
    if (!entry || !stored) return null
    const buffer = await this.decode(stored.bytes)
    return {
      key,
      title: entry.title,
      artist: entry.artist,
      buffer,
      analysis: stored.analysis,
    }
  }
}
