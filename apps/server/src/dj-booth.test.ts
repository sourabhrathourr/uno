import { chmod, mkdtemp, readdir, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { describe, expect, it } from "vitest"
import { sanitizeDjSignal, sanitizeDjStatus } from "@workspace/game"

import { DjAudio, DjBooths } from "./dj-booth"

type Handler = (...args: Array<any>) => void
type Sent = { to: string; event: string; payload: unknown }

/** Just enough of socket.io to drive the booth. */
function fakeServer() {
  const sent: Array<Sent> = []
  const sockets = new Map<string, FakeSocket>()
  const io = {
    sent,
    sockets: { sockets },
    to: (to: string) => ({
      emit: (event: string, payload: unknown) =>
        sent.push({ to, event, payload }),
    }),
  }
  class FakeSocket {
    readonly handlers = new Map<string, Handler>()
    readonly received: Array<{ event: string; payload: unknown }> = []
    constructor(
      readonly id: string,
      readonly data: {
        roomCode?: string
        playerId?: string
        sessionId?: string
      }
    ) {
      sockets.set(id, this)
    }
    on(event: string, handler: Handler) {
      this.handlers.set(event, handler)
    }
    emit(event: string, payload: unknown) {
      this.received.push({ event, payload })
    }
    /** Broadcast to the room except this socket. */
    to(room: string) {
      return {
        emit: (event: string, payload: unknown) =>
          sent.push({ to: `${room}!${this.id}`, event, payload }),
      }
    }
    call(event: string, ...args: Array<unknown>) {
      this.handlers.get(event)?.(...args)
    }
    ack<T>(event: string): T {
      let result: T | undefined
      this.call(event, (value: T) => (result = value))
      return result!
    }
  }
  return { io, FakeSocket }
}

function setup() {
  const { io, FakeSocket } = fakeServer()
  const booths = new DjBooths(io as never, (_room, id) =>
    id === "p1" ? "Sourabh" : "Nikhil"
  )
  const dj = new FakeSocket("s1", {
    roomCode: "ROOM01",
    playerId: "p1",
    sessionId: "sess1",
  })
  const fan = new FakeSocket("s2", {
    roomCode: "ROOM01",
    playerId: "p2",
    sessionId: "sess2",
  })
  const stranger = new FakeSocket("s3", {
    roomCode: "OTHER1",
    playerId: "p3",
    sessionId: "sess3",
  })
  for (const socket of [dj, fan, stranger]) booths.attach(socket as never)
  return { io, booths, dj, fan, stranger }
}

describe("DjBooths", () => {
  it("gives the decks to one player at a time", () => {
    const { booths, dj, fan, io } = setup()
    const took = dj.ack<{ ok: boolean; data?: { djName: string } }>("dj:take")
    expect(took.ok).toBe(true)
    expect(took.data?.djName).toBe("Sourabh")
    expect(io.sent.at(-1)).toMatchObject({ to: "ROOM01", event: "dj:booth" })

    const second = fan.ack<{ ok: boolean; error?: { message: string } }>(
      "dj:take"
    )
    expect(second.ok).toBe(false)
    expect(second.error?.message).toBe("Sourabh is on the decks.")
    expect(booths.isDj("ROOM01", "sess1")).toBe(true)
    expect(booths.isDj("ROOM01", "sess2")).toBe(false)
  })

  it("frees the decks on leave and on disconnect", () => {
    const { booths, dj, io } = setup()
    dj.ack("dj:take")
    dj.call("dj:leave")
    expect(booths.boothOf("ROOM01")).toBeNull()
    expect(io.sent.at(-1)).toEqual({
      to: "ROOM01",
      event: "dj:booth",
      payload: null,
    })
    dj.ack("dj:take")
    dj.call("disconnect")
    expect(booths.boothOf("ROOM01")).toBeNull()
  })

  it("only lets the DJ report what's playing", () => {
    const { booths, dj, fan } = setup()
    dj.ack("dj:take")
    fan.call("dj:status", { live: true, nowPlaying: { title: "Hijack" } })
    expect(booths.boothOf("ROOM01")?.live).toBe(false)
    dj.call("dj:status", {
      live: true,
      nowPlaying: { title: "One More Time", bpm: 122.94 },
    })
    expect(booths.boothOf("ROOM01")).toMatchObject({
      live: true,
      nowPlaying: { title: "One More Time", bpm: 122.9 },
    })
  })

  it("relays the handshake between the DJ and listeners in the room only", () => {
    const { dj, fan, stranger, io } = setup()
    dj.ack("dj:take")
    fan.call("dj:signal", { signal: { type: "request" } })
    expect(io.sent.at(-1)).toEqual({
      to: "s1",
      event: "dj:signal",
      payload: { from: "s2", signal: { type: "request" } },
    })
    dj.call("dj:signal", {
      to: "s2",
      signal: { type: "offer", id: "abc", sdp: "v=0" },
    })
    expect(fan.received.at(-1)).toEqual({
      event: "dj:signal",
      payload: { from: "s1", signal: { type: "offer", id: "abc", sdp: "v=0" } },
    })
    // Someone in another room can't be reached, or reach the DJ.
    dj.call("dj:signal", { to: "s3", signal: { type: "bye", id: "abc" } })
    expect(stranger.received).toHaveLength(0)
    const before = io.sent.length
    stranger.call("dj:signal", { signal: { type: "request" } })
    expect(io.sent.length).toBe(before)
  })
})

describe("CO2 cannons", () => {
  it("relays the DJ's button to the rest of the room only", () => {
    const { dj, fan, io } = setup()
    fan.call("dj:blast", { on: true })
    expect(io.sent.filter((m) => m.event === "dj:blast")).toHaveLength(0)
    dj.ack("dj:take")
    dj.call("dj:blast", { on: true })
    dj.call("dj:blast", { on: true }) // too soon: dropped
    dj.call("dj:blast", { on: false }) // releasing always goes through
    expect(io.sent.filter((m) => m.event === "dj:blast")).toEqual([
      { to: "ROOM01!s1", event: "dj:blast", payload: { on: true } },
      { to: "ROOM01!s1", event: "dj:blast", payload: { on: false } },
    ])
  })
})

describe("DJ input checks", () => {
  it("drops malformed signals", () => {
    expect(sanitizeDjSignal({ type: "offer", id: "a b", sdp: "x" })).toBeNull()
    expect(sanitizeDjSignal({ type: "answer", id: "ok", sdp: "" })).toBeNull()
    expect(sanitizeDjSignal({ type: "hack" })).toBeNull()
    expect(
      sanitizeDjSignal({
        type: "candidate",
        id: "c1",
        candidate: "candidate:1",
        sdpMid: "0",
        sdpMLineIndex: 0,
      })
    ).toMatchObject({ type: "candidate", sdpMLineIndex: 0 })
  })

  it("keeps a sane now-playing", () => {
    expect(
      sanitizeDjStatus({ live: true, nowPlaying: { title: "  ", bpm: 999 } })
    ).toEqual({ live: true, nowPlaying: null })
    expect(sanitizeDjStatus({ live: "yes" })).toBeNull()
  })
})

describe("DjAudio", () => {
  /** A stand-in yt-dlp that writes a file and prints its path. */
  async function fakeYtDlp(script: string) {
    const dir = await mkdtemp(join(tmpdir(), "uno-dj-test-"))
    const binary = join(dir, "yt-dlp")
    await writeFile(binary, `#!/bin/sh\n${script}\n`)
    await chmod(binary, 0o755)
    return { dir, binary, cacheDir: join(dir, "cache") }
  }

  it("downloads once, then serves the cached file", async () => {
    const { binary, cacheDir, dir } = await fakeYtDlp(`
      echo run >> "${"$"}(dirname "$0")/runs"
      out="${"$"}(echo "$@" | sed -E 's/.*-o ([^ ]+).*/\\1/' | sed 's/%(id)s/dQw4w9WgXcQ/; s/%(ext)s/m4a/')"
      printf 'audio' > "$out"
      echo "$out"
    `)
    const audio = new DjAudio({ binary, cacheDir })
    const first = await audio.fileFor("dQw4w9WgXcQ")
    expect(first.contentType).toBe("audio/mp4")
    expect(first.size).toBe(5)
    await audio.fileFor("dQw4w9WgXcQ")
    const runs = (await readdir(dir)).includes("runs")
    expect(runs).toBe(true)
    const { readFile } = await import("node:fs/promises")
    expect(
      (await readFile(join(dir, "runs"), "utf8")).trim().split("\n")
    ).toHaveLength(1)
  })

  it("explains a missing yt-dlp", async () => {
    const audio = new DjAudio({
      binary: "/definitely/not/here/yt-dlp",
      cacheDir: join(tmpdir(), "uno-dj-missing"),
    })
    await expect(audio.fileFor("dQw4w9WgXcQ")).rejects.toMatchObject({
      code: "unavailable",
    })
  })

  it("refuses things that aren't video ids", async () => {
    const audio = new DjAudio({ binary: "yt-dlp" })
    await expect(audio.fileFor("../../etc/passwd")).rejects.toMatchObject({
      code: "failed",
    })
  })
})
