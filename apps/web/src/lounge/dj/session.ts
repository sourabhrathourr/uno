import { useCallback, useEffect, useRef, useState } from "react"

import { MAX_BLAST_MS, co2, setCo2 } from "../scene/co2"
import { DjBroadcaster } from "./broadcaster"
import { DjEngine } from "./engine"
import { DjLibrary } from "./library"
import type { DjStatusInput } from "@workspace/game"
import type { GameSocket } from "@/lib/realtime"
import { liveAudio, useDjBooth } from "@/lib/dj/dj-room"
import { useMusicVolume } from "@/lib/room-music"

export type DjSession = {
  /** You hold the decks and the engine is running. */
  active: boolean
  engine: DjEngine | null
  library: DjLibrary | null
  listeners: number
  busy: boolean
  error: string | null
  clearError: () => void
  take: () => void
  leave: () => void
  /** Fire (true) or stop (false) the stage's CO2 cannons. */
  blast: (on: boolean) => void
}

/**
 * Taking the decks: starts the mixer, opens the stream to the room, keeps the
 * room told what's playing, and hands the decks back on leave.
 */
export function useDjSession(
  socket: GameSocket | null,
  selfId: string
): DjSession {
  const booth = useDjBooth()
  const [engine, setEngine] = useState<DjEngine | null>(null)
  const [library, setLibrary] = useState<DjLibrary | null>(null)
  const [listeners, setListeners] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const { volume } = useMusicVolume()
  const volumeRef = useRef(volume)
  volumeRef.current = volume
  const engineRef = useRef<DjEngine | null>(null)
  engineRef.current = engine
  const mine = booth?.djPlayerId === selfId
  const clearError = useCallback(() => setError(null), [])

  const shutdown = useCallback(() => {
    const current = engineRef.current
    engineRef.current = null
    setEngine(null)
    setLibrary(null)
    setListeners(0)
    if (current) {
      if (liveAudio.get() === current.analyser) liveAudio.set(null)
      void current.close()
    }
  }, [])

  const take = useCallback(() => {
    if (!socket || busy || engineRef.current) return
    setBusy(true)
    setError(null)
    // Built inside the click, so the browser lets it make sound.
    const starting = DjEngine.create()
    socket.emit("dj:take", (result) => {
      void starting.then(
        async (next) => {
          setBusy(false)
          if (!result.ok) {
            setError(result.error.message)
            await next.close()
            return
          }
          await next.resume()
          next.setMonitor(Math.min(1, volumeRef.current / 100 + 0.2))
          engineRef.current = next
          setEngine(next)
          setLibrary(new DjLibrary(next.ctx))
        },
        () => {
          setBusy(false)
          socket.emit("dj:leave")
          setError("This browser can't run the DJ decks.")
        }
      )
    })
  }, [socket, busy])

  const blastTimer = useRef(0)
  const blast = useCallback(
    (on: boolean) => {
      const current = engineRef.current
      if (!socket || !current) return
      if (on === co2.on) return
      window.clearTimeout(blastTimer.current)
      setCo2(on)
      current.blast(on)
      socket.emit("dj:blast", { on })
      // Nobody can hold the cannons open forever.
      if (on)
        blastTimer.current = window.setTimeout(() => {
          setCo2(false)
          current.blast(false)
          socket.emit("dj:blast", { on: false })
        }, MAX_BLAST_MS)
    },
    [socket]
  )

  const leave = useCallback(() => {
    if (co2.on) blast(false)
    socket?.emit("dj:leave")
    shutdown()
  }, [socket, shutdown, blast])

  // Stream the mix and light the room with it while you hold the decks.
  useEffect(() => {
    if (!socket || !engine || !mine) return
    const broadcaster = new DjBroadcaster(socket, engine.stream, setListeners)
    liveAudio.set(engine.analyser)
    let last = ""
    const report = () => {
      engine.retimeEcho()
      const lead = engine.leadDeck()
      const view = lead === null ? null : engine.getView().decks[lead]
      const status: DjStatusInput = {
        live: lead !== null,
        nowPlaying: view?.track
          ? {
              title: view.track.title,
              artist: view.track.artist,
              bpm: view.bpm ?? undefined,
            }
          : null,
      }
      const key = JSON.stringify(status)
      if (key === last) return
      last = key
      socket.emit("dj:status", status)
    }
    const timer = window.setInterval(report, 500)
    report()
    return () => {
      window.clearInterval(timer)
      broadcaster.close()
      if (liveAudio.get() === engine.analyser) liveAudio.set(null)
    }
  }, [socket, engine, mine])

  // Losing the decks: someone else took them, or a reconnect freed them
  // (take them back if they're still free).
  useEffect(() => {
    if (!socket || !engine || mine) return
    if (booth) {
      setError(`${booth.djName} took the decks.`)
      shutdown()
      return
    }
    let attempts = 0
    const retake = () => {
      socket.emit("dj:take", (result) => {
        if (result.ok) return
        if (result.error.code === "booth-taken" || ++attempts > 5) {
          setError(result.error.message)
          shutdown()
        } else timer = window.setTimeout(retake, 1_000)
      })
    }
    let timer = window.setTimeout(retake, 600)
    return () => window.clearTimeout(timer)
  }, [socket, engine, mine, booth, shutdown])

  // Closing the lounge mid-set hands the decks back.
  useEffect(
    () => () => {
      if (engineRef.current) socket?.emit("dj:leave")
      shutdown()
    },
    [socket, shutdown]
  )

  return {
    active: Boolean(engine && mine),
    engine,
    library,
    listeners,
    busy,
    error,
    clearError,
    take,
    leave,
    blast,
  }
}
