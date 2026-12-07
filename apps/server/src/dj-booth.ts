import { spawn } from "node:child_process"
import { mkdir, readdir, stat, unlink, utimes } from "node:fs/promises"
import { tmpdir } from "node:os"
import { extname, join } from "node:path"
import type { Server, Socket } from "socket.io"

import {
  isYouTubeVideoId,
  sanitizeDjSignal,
  sanitizeDjStatus,
  type ClientToServerEvents,
  type DjBooth,
  type InterServerEvents,
  type ServerToClientEvents,
  type SocketData,
} from "@workspace/game"

type BoothSocket = Socket<
  ClientToServerEvents,
  ServerToClientEvents,
  InterServerEvents,
  SocketData
>
type BoothServer = Server<
  ClientToServerEvents,
  ServerToClientEvents,
  InterServerEvents,
  SocketData
>

type Seat = { booth: DjBooth; socketId: string; sessionId: string }

/** Signals a socket may send per second before the rest are dropped. */
const SIGNALS_PER_SECOND = 60

/**
 * One DJ per room. The DJ mixes in their own browser and streams the mix to
 * each listener over WebRTC; this only tracks who holds the decks and relays
 * the handshake between the DJ's socket and each listener's socket.
 */
export class DjBooths {
  private readonly seats = new Map<string, Seat>()

  constructor(
    private readonly io: BoothServer,
    private readonly playerName: (
      roomCode: string,
      playerId: string
    ) => string | null
  ) {}

  attach(socket: BoothSocket) {
    let windowStart = 0
    let windowCount = 0

    socket.on("dj:getBooth", (ack) => {
      if (typeof ack !== "function") return
      const { roomCode } = socket.data
      ack({ ok: true, data: roomCode ? this.boothOf(roomCode) : null })
    })

    socket.on("dj:take", (ack) => {
      if (typeof ack !== "function") return
      const { roomCode, playerId, sessionId } = socket.data
      if (!roomCode || !playerId || !sessionId) {
        ack({
          ok: false,
          error: { code: "not-joined", message: "Join the room first." },
        })
        return
      }
      const current = this.seats.get(roomCode)
      if (current && current.booth.djPlayerId !== playerId) {
        ack({
          ok: false,
          error: {
            code: "booth-taken",
            message: `${current.booth.djName} is on the decks.`,
          },
        })
        return
      }
      const booth: DjBooth = current?.booth ?? {
        djPlayerId: playerId,
        djName: this.playerName(roomCode, playerId) ?? "DJ",
        since: Date.now(),
        live: false,
        nowPlaying: null,
      }
      // Taking it again from another tab moves the decks to that tab.
      this.seats.set(roomCode, { booth, socketId: socket.id, sessionId })
      ack({ ok: true, data: booth })
      this.io.to(roomCode).emit("dj:booth", booth)
    })

    socket.on("dj:leave", () => this.release(socket))

    socket.on("dj:status", (input) => {
      const seat = this.seatOf(socket)
      const status = sanitizeDjStatus(input)
      if (!seat || !status) return
      seat.booth = { ...seat.booth, ...status }
      this.io.to(socket.data.roomCode!).emit("dj:booth", seat.booth)
    })

    socket.on("dj:signal", (input) => {
      const { roomCode } = socket.data
      if (!roomCode || !input || typeof input !== "object") return
      const now = Date.now()
      if (now - windowStart > 1_000) {
        windowStart = now
        windowCount = 0
      }
      if (++windowCount > SIGNALS_PER_SECOND) return
      const signal = sanitizeDjSignal(input.signal)
      const seat = this.seats.get(roomCode)
      if (!signal || !seat) return

      if (seat.socketId === socket.id) {
        // DJ to one listener, who must be in the same room.
        const target =
          typeof input.to === "string"
            ? this.io.sockets.sockets.get(input.to)
            : undefined
        if (!target || target.data.roomCode !== roomCode) return
        target.emit("dj:signal", { from: socket.id, signal })
        return
      }
      // A listener to the DJ.
      this.io.to(seat.socketId).emit("dj:signal", { from: socket.id, signal })
    })

    let lastBlastAt = 0
    socket.on("dj:blast", (input) => {
      const seat = this.seatOf(socket)
      if (!seat || typeof input?.on !== "boolean") return
      const now = Date.now()
      // Releasing always goes through; firing is limited to a few a second.
      if (input.on && now - lastBlastAt < 150) return
      if (input.on) lastBlastAt = now
      socket.to(socket.data.roomCode!).emit("dj:blast", { on: input.on })
    })

    socket.on("disconnect", () => this.release(socket))
  }

  boothOf(roomCode: string): DjBooth | null {
    return this.seats.get(roomCode)?.booth ?? null
  }

  /** True if this player session is the room's DJ (for audio downloads). */
  isDj(roomCode: string, sessionId: string): boolean {
    return (
      Boolean(sessionId) && this.seats.get(roomCode)?.sessionId === sessionId
    )
  }

  /** Frees the decks if this socket holds them. */
  release(socket: BoothSocket) {
    const seat = this.seatOf(socket)
    if (!seat) return
    const roomCode = socket.data.roomCode!
    this.seats.delete(roomCode)
    this.io.to(roomCode).emit("dj:booth", null)
  }

  clearRoom(roomCode: string) {
    this.seats.delete(roomCode)
  }

  private seatOf(socket: BoothSocket): Seat | null {
    const { roomCode } = socket.data
    if (!roomCode) return null
    const seat = this.seats.get(roomCode)
    return seat?.socketId === socket.id ? seat : null
  }
}

export class DjAudioError extends Error {
  constructor(
    readonly code: "unavailable" | "too-long" | "failed",
    message: string
  ) {
    super(message)
  }
}

const CONTENT_TYPES: Record<string, string> = {
  ".m4a": "audio/mp4",
  ".mp4": "audio/mp4",
  ".webm": "audio/webm",
  ".opus": "audio/ogg",
  ".ogg": "audio/ogg",
  ".mp3": "audio/mpeg",
}

type AudioFile = { path: string; size: number; contentType: string }

/**
 * Fetches a song's audio for the DJ's decks with yt-dlp, keeping recent
 * songs on disk so a track played twice loads instantly.
 */
export class DjAudio {
  private readonly binary: string
  private readonly cacheDir: string
  private readonly maxCacheBytes: number
  private readonly maxDurationSec: number
  private readonly inFlight = new Map<string, Promise<AudioFile>>()
  private running = 0
  private readonly waiting: Array<() => void> = []

  constructor(
    options: {
      binary?: string
      cacheDir?: string
      maxCacheBytes?: number
      maxDurationSec?: number
    } = {}
  ) {
    this.binary = options.binary || "yt-dlp"
    this.cacheDir = options.cacheDir ?? join(tmpdir(), "uno-dj-audio")
    this.maxCacheBytes = options.maxCacheBytes ?? 1_500_000_000
    this.maxDurationSec = options.maxDurationSec ?? 20 * 60
  }

  async fileFor(videoId: string): Promise<AudioFile> {
    if (!isYouTubeVideoId(videoId))
      throw new DjAudioError("failed", "That isn't a YouTube video.")
    const cached = await this.cached(videoId)
    if (cached) return cached
    const pending = this.inFlight.get(videoId)
    if (pending) return pending
    const download = this.withSlot(() => this.download(videoId)).finally(() =>
      this.inFlight.delete(videoId)
    )
    this.inFlight.set(videoId, download)
    return download
  }

  private async cached(videoId: string): Promise<AudioFile | null> {
    const names = await readdir(this.cacheDir).catch(() => [])
    const name = names.find(
      (entry) =>
        entry.startsWith(`${videoId}.`) && extname(entry) in CONTENT_TYPES
    )
    if (!name) return null
    const path = join(this.cacheDir, name)
    const info = await stat(path).catch(() => null)
    if (!info?.size) return null
    const now = new Date()
    await utimes(path, now, now).catch(() => {})
    return { path, size: info.size, contentType: CONTENT_TYPES[extname(name)]! }
  }

  /** At most two downloads at once; the rest wait their turn. */
  private async withSlot<T>(task: () => Promise<T>): Promise<T> {
    if (this.running >= 2)
      await new Promise<void>((resolve) => this.waiting.push(resolve))
    this.running += 1
    try {
      return await task()
    } finally {
      this.running -= 1
      this.waiting.shift()?.()
    }
  }

  private async download(videoId: string): Promise<AudioFile> {
    await mkdir(this.cacheDir, { recursive: true })
    const output = await new Promise<string>((resolve, reject) => {
      const child = spawn(
        this.binary,
        [
          "-f",
          "bestaudio[ext=m4a]/bestaudio[ext=webm]/bestaudio",
          "--no-playlist",
          "--no-progress",
          "--no-warnings",
          "--match-filter",
          `duration <= ${this.maxDurationSec}`,
          "--max-filesize",
          "80M",
          "-o",
          join(this.cacheDir, "%(id)s.%(ext)s"),
          "--print",
          "after_move:filepath",
          `https://www.youtube.com/watch?v=${videoId}`,
        ],
        { stdio: ["ignore", "pipe", "pipe"] }
      )
      let stdout = ""
      let stderr = ""
      child.stdout.on("data", (chunk: Buffer) => (stdout += chunk.toString()))
      child.stderr.on("data", (chunk: Buffer) => {
        stderr = (stderr + chunk.toString()).slice(-2_000)
      })
      const timer = setTimeout(() => child.kill("SIGKILL"), 120_000)
      child.on("error", (error: NodeJS.ErrnoException) => {
        clearTimeout(timer)
        reject(
          error.code === "ENOENT"
            ? new DjAudioError(
                "unavailable",
                "The DJ booth needs yt-dlp on the server (brew install yt-dlp)."
              )
            : error
        )
      })
      child.on("close", (code) => {
        clearTimeout(timer)
        const path = stdout.trim().split("\n").pop()?.trim() ?? ""
        if (code === 0 && path) resolve(path)
        else if (code === 0)
          reject(
            new DjAudioError(
              "too-long",
              `Songs up to ${Math.round(this.maxDurationSec / 60)} minutes only.`
            )
          )
        else {
          console.warn("yt-dlp failed", videoId, stderr.trim())
          reject(
            new DjAudioError("failed", "Couldn't get that song. Try another.")
          )
        }
      })
    })
    const info = await stat(output)
    void this.trimCache()
    return {
      path: output,
      size: info.size,
      contentType: CONTENT_TYPES[extname(output)] ?? "application/octet-stream",
    }
  }

  /** Drops the least recently used songs once the cache is over its size. */
  private async trimCache() {
    const names = await readdir(this.cacheDir).catch(() => [])
    const files = await Promise.all(
      names.map(async (name) => {
        const path = join(this.cacheDir, name)
        const info = await stat(path).catch(() => null)
        return info ? { path, size: info.size, used: info.mtimeMs } : null
      })
    )
    const present = files
      .filter((file) => file !== null)
      .sort((a, b) => b.used - a.used)
    let total = 0
    for (const file of present) {
      total += file.size
      if (total > this.maxCacheBytes) await unlink(file.path).catch(() => {})
    }
  }
}
