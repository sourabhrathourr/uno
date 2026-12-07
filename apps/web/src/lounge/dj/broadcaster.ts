import type { DjSignal, DjSignalEvent } from "@workspace/game"
import type { GameSocket } from "@/lib/realtime"
import {
  candidateSignal,
  djPeerConfig,
  preferStereoOpus,
} from "@/lib/dj/dj-room"

type Listener = { id: string; peer: RTCPeerConnection }

/**
 * Sends the DJ's mix to everyone listening: one WebRTC connection per
 * listener tab, opened when that tab asks. Fine for a room of friends; the
 * DJ uploads one copy of the mix per listener.
 */
export class DjBroadcaster {
  private readonly listeners = new Map<string, Listener>()
  private count = 0
  private readonly onSignal = (event: DjSignalEvent) => {
    void this.handle(event.from, event.signal)
  }

  constructor(
    private readonly socket: GameSocket,
    private readonly stream: MediaStream,
    private readonly onCount: (listeners: number) => void
  ) {
    socket.on("dj:signal", this.onSignal)
  }

  private send(to: string, signal: DjSignal) {
    this.socket.emit("dj:signal", { to, signal })
  }

  private report() {
    const connected = [...this.listeners.values()].filter(
      (listener) => listener.peer.connectionState === "connected"
    ).length
    if (connected !== this.count) {
      this.count = connected
      this.onCount(connected)
    }
  }

  private drop(from: string) {
    const existing = this.listeners.get(from)
    if (!existing) return
    existing.peer.close()
    this.listeners.delete(from)
    this.report()
  }

  private async handle(from: string, signal: DjSignal) {
    if (signal.type === "request") {
      await this.offer(from)
      return
    }
    const listener = this.listeners.get(from)
    if (!listener || !("id" in signal) || signal.id !== listener.id) return
    if (signal.type === "answer") {
      await listener.peer
        .setRemoteDescription({ type: "answer", sdp: signal.sdp })
        .catch(() => this.drop(from))
    } else if (signal.type === "candidate") {
      await listener.peer
        .addIceCandidate({
          candidate: signal.candidate,
          sdpMid: signal.sdpMid,
          sdpMLineIndex: signal.sdpMLineIndex,
        })
        .catch(() => {})
    } else if (signal.type === "bye") {
      this.drop(from)
    }
  }

  private async offer(to: string) {
    this.drop(to)
    const id = crypto.randomUUID().replace(/-/g, "").slice(0, 16)
    const peer = new RTCPeerConnection(await djPeerConfig())
    const listener = { id, peer }
    this.listeners.set(to, listener)
    for (const track of this.stream.getAudioTracks()) {
      const sender = peer.addTrack(track, this.stream)
      const params = sender.getParameters()
      params.encodings = [{ maxBitrate: 192_000, priority: "high" }]
      void sender.setParameters(params).catch(() => {})
    }
    peer.onicecandidate = (event) => {
      if (event.candidate && this.listeners.get(to) === listener)
        this.send(to, candidateSignal(id, event.candidate))
    }
    peer.onconnectionstatechange = () => {
      if (this.listeners.get(to) !== listener) return
      if (
        peer.connectionState === "failed" ||
        peer.connectionState === "closed"
      )
        this.drop(to)
      else this.report()
    }
    const offer = await peer.createOffer()
    await peer.setLocalDescription({
      type: "offer",
      sdp: preferStereoOpus(offer.sdp ?? ""),
    })
    if (this.listeners.get(to) === listener)
      this.send(to, {
        type: "offer",
        id,
        sdp: peer.localDescription?.sdp ?? "",
      })
  }

  close() {
    this.socket.off("dj:signal", this.onSignal)
    for (const [to, listener] of this.listeners) {
      this.send(to, { type: "bye", id: listener.id })
      listener.peer.close()
    }
    this.listeners.clear()
  }
}
