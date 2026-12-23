import { useEffect, useRef, useState, useSyncExternalStore } from "react"
import { Headphones } from "lucide-react"
import type { DjBooth, DjSignal, DjSignalEvent } from "@workspace/game"

import type { GameSocket } from "@/lib/realtime"
import { useMusicVolume } from "@/lib/room-music"
import { loadVoicePeerConfig } from "@/lib/use-room-voice"

/**
 * The room's side of the lounge DJ booth, mounted on every room page so
 * everyone hears the set, in the lounge or not. It keeps who is on the
 * decks, plays the DJ's stream, and mutes the YouTube room music while the
 * DJ is live.
 */

function createStore<T>(initial: T) {
  let value = initial
  const listeners = new Set<() => void>()
  return {
    get: () => value,
    set(next: T) {
      if (Object.is(next, value)) return
      value = next
      for (const listener of listeners) listener()
    },
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
}

const boothStore = createStore<DjBooth | null>(null)

/** What the lounge lights listen to: the DJ's live mix. */
const liveAudioStore = createStore<AnalyserNode | null>(null)

export function useDjBooth() {
  return useSyncExternalStore(boothStore.subscribe, boothStore.get, () => null)
}

/** True while a DJ is playing: the YouTube room music steps aside. */
export function useDjLive() {
  return Boolean(useDjBooth()?.live)
}

export const liveAudio = {
  /** The analyser of whatever DJ mix this tab hears, if any. */
  get: liveAudioStore.get,
  /** The DJ's own engine offers its mix here while on the decks. */
  set: liveAudioStore.set,
}

/** The analyser on the DJ mix this tab hears (or makes), if any. */
export function useLiveAnalyser() {
  return useSyncExternalStore(
    liveAudioStore.subscribe,
    liveAudioStore.get,
    () => null
  )
}

export function setBooth(booth: DjBooth | null) {
  boothStore.set(booth)
}

/** Opus in stereo at a music bitrate, not voice settings. */
export function preferStereoOpus(sdp: string) {
  const match = sdp.match(/a=rtpmap:(\d+) opus\/48000\/2/i)
  if (!match) return sdp
  const payload = match[1]
  const params = "stereo=1;sprop-stereo=1;maxaveragebitrate=192000;usedtx=0"
  const fmtp = new RegExp(`a=fmtp:${payload} ([^\\r\\n]*)`)
  if (fmtp.test(sdp))
    return sdp.replace(fmtp, (_, existing: string) => {
      const kept = existing
        .split(";")
        .filter(
          (part) =>
            !/^(stereo|sprop-stereo|maxaveragebitrate|usedtx)=/.test(
              part.trim()
            )
        )
      return `a=fmtp:${payload} ${[...kept, params].join(";")}`
    })
  return sdp.replace(match[0], `${match[0]}\r\na=fmtp:${payload} ${params}`)
}

export async function djPeerConfig(): Promise<RTCConfiguration> {
  return { iceServers: await loadVoicePeerConfig() }
}

export function candidateSignal(
  id: string,
  candidate: RTCIceCandidate
): DjSignal {
  return {
    type: "candidate",
    id,
    candidate: candidate.candidate,
    sdpMid: candidate.sdpMid,
    sdpMLineIndex: candidate.sdpMLineIndex,
  }
}

/**
 * Keeps the booth state and, when someone else is on the decks, connects to
 * their stream and plays it at your music volume.
 */
export function DjRoomAudio({
  socket,
  selfId,
}: {
  socket: GameSocket | null
  selfId: string | null
}) {
  const booth = useDjBooth()
  const [stream, setStream] = useState<MediaStream | null>(null)
  const [needsTap, setNeedsTap] = useState(false)
  const audio = useRef<HTMLAudioElement>(null)
  const { volume, muted } = useMusicVolume()
  const djId = booth?.djPlayerId ?? null
  const listening = Boolean(socket && djId && djId !== selfId)

  useEffect(() => {
    if (!socket) return
    const refresh = () =>
      socket.emit("dj:getBooth", (result) => {
        if (result.ok) boothStore.set(result.data)
      })
    socket.on("dj:booth", setBooth)
    socket.on("connect", refresh)
    refresh()
    return () => {
      socket.off("dj:booth", setBooth)
      socket.off("connect", refresh)
      boothStore.set(null)
    }
  }, [socket])

  // One WebRTC connection from the DJ to this tab, rebuilt if it drops.
  useEffect(() => {
    if (!socket || !listening) return
    let disposed = false
    let peer: RTCPeerConnection | null = null
    let peerId: string | null = null
    let pending: Array<RTCIceCandidateInit> = []
    let watchdog = 0
    let retry = 0

    const send = (signal: DjSignal) => socket.emit("dj:signal", { signal })
    const arm = (ms: number) => {
      window.clearTimeout(watchdog)
      watchdog = window.setTimeout(() => {
        if (peer?.connectionState === "connected") return
        reset()
        request()
      }, ms)
    }
    const request = () => {
      if (disposed) return
      send({ type: "request" })
      arm(12_000)
    }
    const later = () => {
      window.clearTimeout(retry)
      retry = window.setTimeout(request, 1_500)
    }
    const reset = () => {
      if (peer) {
        peer.close()
        if (peerId) send({ type: "bye", id: peerId })
      }
      peer = null
      peerId = null
      pending = []
      setStream(null)
    }

    const answer = async (id: string, sdp: string) => {
      reset()
      peerId = id
      const config = await djPeerConfig()
      if (disposed || peerId !== id) return
      const mine = new RTCPeerConnection(config)
      peer = mine
      mine.ontrack = (event) =>
        setStream(event.streams[0] ?? new MediaStream([event.track]))
      mine.onicecandidate = (event) => {
        if (event.candidate && peer === mine)
          send(candidateSignal(id, event.candidate))
      }
      mine.onconnectionstatechange = () => {
        if (peer !== mine) return
        const state = mine.connectionState
        if (state === "connected") window.clearTimeout(watchdog)
        else if (state === "disconnected") arm(6_000)
        else if (state === "failed") {
          reset()
          later()
        }
      }
      await mine.setRemoteDescription({ type: "offer", sdp })
      for (const candidate of pending)
        await mine.addIceCandidate(candidate).catch(() => {})
      pending = []
      const local = await mine.createAnswer()
      await mine.setLocalDescription({
        type: "answer",
        sdp: preferStereoOpus(local.sdp ?? ""),
      })
      if (peer === mine)
        send({ type: "answer", id, sdp: mine.localDescription?.sdp ?? "" })
    }

    const onSignal = ({ signal }: DjSignalEvent) => {
      if (signal.type === "offer") {
        answer(signal.id, signal.sdp).catch((cause: unknown) => {
          console.warn("DJ stream answer failed", cause)
          reset()
          later()
        })
      } else if (signal.type === "candidate" && signal.id === peerId) {
        const candidate = {
          candidate: signal.candidate,
          sdpMid: signal.sdpMid,
          sdpMLineIndex: signal.sdpMLineIndex,
        }
        if (peer?.remoteDescription)
          peer.addIceCandidate(candidate).catch(() => {})
        else pending.push(candidate)
      } else if (signal.type === "bye" && signal.id === peerId) {
        reset()
        later()
      }
    }

    socket.on("dj:signal", onSignal)
    socket.on("connect", request)
    request()
    return () => {
      disposed = true
      window.clearTimeout(watchdog)
      window.clearTimeout(retry)
      socket.off("dj:signal", onSignal)
      socket.off("connect", request)
      reset()
    }
  }, [socket, listening, djId, booth?.since])

  // Play the stream; browsers may want one tap first.
  useEffect(() => {
    const element = audio.current
    if (!element) return
    element.srcObject = stream
    if (!stream) {
      setNeedsTap(false)
      return
    }
    element.play().then(
      () => setNeedsTap(false),
      () => setNeedsTap(true)
    )
  }, [stream])

  useEffect(() => {
    const element = audio.current
    if (!element) return
    element.volume = Math.max(0, Math.min(1, volume / 100))
    element.muted = muted || volume === 0
  }, [volume, muted, stream])

  // Give the lounge lights an ear on the mix.
  useEffect(() => {
    if (!stream) return
    const ctx = new AudioContext()
    const source = ctx.createMediaStreamSource(stream)
    const analyser = ctx.createAnalyser()
    analyser.fftSize = 2_048
    analyser.smoothingTimeConstant = 0.6
    source.connect(analyser)
    liveAudioStore.set(analyser)
    const wake = () => void ctx.resume().catch(() => {})
    wake()
    window.addEventListener("pointerdown", wake)
    window.addEventListener("keydown", wake)
    return () => {
      window.removeEventListener("pointerdown", wake)
      window.removeEventListener("keydown", wake)
      if (liveAudioStore.get() === analyser) liveAudioStore.set(null)
      source.disconnect()
      void ctx.close().catch(() => {})
    }
  }, [stream])

  return (
    <>
      <audio ref={audio} autoPlay playsInline className="hidden" />
      {needsTap && booth && (
        <button
          type="button"
          onClick={() => {
            void audio.current?.play().then(() => setNeedsTap(false))
          }}
          className="fixed bottom-24 left-1/2 z-[60] flex -translate-x-1/2 items-center gap-2 rounded-full bg-fuchsia-500 px-4 py-2 text-sm font-semibold text-white shadow-lg shadow-fuchsia-500/30 transition-transform active:scale-[0.97] mweb:top-[calc(var(--mw-safe-top)+68px)] mweb:bottom-auto mweb:h-11 mweb:bg-mw-primary mweb:text-mw-on-primary mweb:shadow-mw-pop"
        >
          <Headphones className="size-4" strokeWidth={2.2} />
          Tap to hear {booth.djName}'s set
        </button>
      )}
    </>
  )
}
