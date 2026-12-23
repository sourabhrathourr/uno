import { createFileRoute } from "@tanstack/react-router"
import confetti from "canvas-confetti"
import {
  ArrowUp,
  Check,
  Eye,
  GripVertical,
  ImageIcon,
  MessageCircle,
  Play,
  RotateCw,
  SendHorizontal,
  Smile,
  Sparkles,
  SportShoe,
  X,
} from "lucide-react"
import { useEffect, useMemo, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { useWebHaptics } from "web-haptics/react"

import {
  CHAT_EMOJIS,
  CHAT_PRESETS,
  playerInitials,
  shouldPlayTurnAlert,
  turnOrderFromSeating,
} from "@workspace/game"
import { Button } from "@workspace/ui/components/button"
import { UnoCard } from "@workspace/ui/components/uno-card"
import type {
  Card,
  CommandResult,
  ChatChannel,
  ChatMessage,
  GameError,
  GameEvent,
  JoinRoomResponse,
  PlayCardsInput,
  PlayColor,
  Player,
  PlayerGameSnapshot,
  PlayerSocialSnapshot,
  RoomSnapshot,
  SendAvatarEmojiReactionInput,
  SendChatMessageInput,
  SetSeatOrderInput,
  StageCardsInput,
  VoteKickChoice,
  VoteKickPoll,
} from "@workspace/game"
import type {
  CSSProperties,
  KeyboardEvent as ReactKeyboardEvent,
  PointerEvent as ReactPointerEvent,
  ReactNode,
} from "react"
import type { Options as ConfettiOptions } from "canvas-confetti"

import type { GameSocket } from "@/lib/realtime"
import type { RoomVoiceController } from "@/lib/use-room-voice"
import type { ChatTray } from "@/components/use-channel-chat"
import type { ChatSheetControl } from "@/mweb/table"
import type { TableSheetTab } from "@/mweb/sheet"
import { GifPicker } from "@/components/gif-picker"
import {
  SupportConfirmDialog,
  SupportRequestInbox,
  availableSupportCandidates,
} from "@/components/support-experience"
import { ShortcutGuide } from "@/components/shortcut-guide"
import { useReadingScroll } from "@/components/use-reading-scroll"
import { installGameShortcuts } from "@/lib/game-shortcuts"
import {
  PublicMessageActions,
  PublicMessageReactions,
  ReplyPreview,
  usePublicChatControls,
} from "@/components/public-chat-controls"
import { isDjCandidate, useChannelChat } from "@/components/use-channel-chat"
import {
  DjAvatar,
  DjMentionToken,
  DjMessageBubble,
  djCommandPrefixLength,
} from "@/components/dj-chat"

import { getGameSocket, getRoomPreview } from "@/lib/realtime"
import {
  getActiveRoomCode,
  getPlayerSessionId,
  getSavedPlayerName,
  saveActiveRoomCode,
  savePlayerName,
} from "@/lib/session"
import {
  playCardSound,
  playFx,
  playShuffleSound,
  playTurnAlert,
  playWinnerSound,
} from "@/lib/sound"
import { useSoundSystem } from "@/lib/use-sound-system"
import { avatarJoinFields } from "@/mweb/avatars/avatar-session"
import { MobileWebSwitch } from "@/mweb/mobile-web-switch"
import { MwebInviteJoin } from "@/mweb/invite/mweb-invite-join"
import { DesktopInviteJoin } from "@/mweb/desktop/desktop-invite-join"
import { DesktopLobby } from "@/mweb/desktop/desktop-lobby"
import { MobileLobby } from "@/mweb/lobby"
import { PlayerFace, useRoomFaces } from "@/mweb/avatars"
import {
  ChatChannelSwitch,
  ChatEmptyState,
  QuickEmojiRow,
  QuickPhraseRow,
  TableSheet,
} from "@/mweb/sheet"
import { MobileGameTable, mobileTableSeatPosition } from "@/mweb/table"
import { DesktopGameTable, TableSidePanel } from "@/mweb/desktop"
import { VoiceAudioOutputs } from "@/components/voice-audio-outputs"
import { useRoomVoice } from "@/lib/use-room-voice"
import {
  publishMusicController,
  useMusicPanel,
  useRoomMusic,
} from "@/lib/room-music"
import { RoomMusic } from "@/components/music-player"
import { DjRoomAudio } from "@/lib/dj/dj-room"
import {
  canStageCardWithSelection,
  cardsInIdOrder,
  derivePlay,
} from "@/lib/play-rules"
import { LoungeFrame } from "@/lounge/lounge-frame"
import { useLounge } from "@/lounge/lounge-store"
import { TOOLBAR_BUTTON } from "@/components/toolbar"

type ResponsiveCardSize = "sm" | "md"
type DeckDrawFlightState = {
  id: string
  eventId: string
  targetPlayerId: string
  cardCount: number
}
type VoteKickTarget = {
  player: Player
  cooldownExpiresAt: string | null
}

export const Route = createFileRoute("/room/$roomCode")({
  component: RoomPage,
})

function RoomPage() {
  const { roomCode } = Route.useParams()
  const [room, setRoom] = useState<RoomSnapshot | null>(null)
  const [player, setPlayer] = useState<Player | null>(null)
  const [playerName, setPlayerName] = useState(getSavedPlayerName)
  const [connected, setConnected] = useState(false)
  const [joining, setJoining] = useState(false)
  const [gameActionPending, setGameActionPending] = useState(false)
  const [gameActionBlocked, setGameActionBlocked] = useState(false)
  const gameActionLock = useRef(false)
  const gameActionVersion = useRef<number | null>(null)
  const gameActionToken = useRef(0)
  const gameActionTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined
  )
  const [loadingPreview, setLoadingPreview] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [errorNonce, setErrorNonce] = useState(0)
  const [socket, setSocket] = useState<GameSocket | null>(null)
  const [joinedSocketId, setJoinedSocketId] = useState<string | null>(null)
  const [playerGame, setPlayerGame] = useState<PlayerGameSnapshot | null>(null)
  const [playerSocial, setPlayerSocial] = useState<PlayerSocialSnapshot | null>(
    null
  )
  const [startIntroPhase, setStartIntroPhase] = useState<
    "idle" | "lights" | "shuffle" | "deal" | "done"
  >("idle")
  const roomRef = useRef<RoomSnapshot | null>(null)
  const playerRef = useRef<Player | null>(null)
  const playerGameRoomVersionRef = useRef(0)
  const joinInFlightRef = useRef(false)
  const lastEventIdRef = useRef<string | null>(null)
  const lastTurnPlayerIdRef = useRef<string | null>(null)
  const lastStatusRef = useRef<RoomSnapshot["status"] | null>(null)
  const seenInitialGameSnapshotRef = useRef(false)
  const seenMentionMessageIdsRef = useRef(new Set<string>())
  const mentionSnapshotInitializedRef = useRef(false)
  const seenVoteKickStatusesRef = useRef(new Map<string, string>())
  const voteKickSnapshotInitializedRef = useRef(false)
  useSoundSystem()
  const haptic = useWebHaptics()
  // Mobile: one face per player, never repeated in the room, on every screen.
  useRoomFaces(room?.players)

  const normalizedRoomCode = roomCode.toUpperCase()
  const isHost = room?.hostPlayerId === player?.id
  const currentPlayer = room?.players.find(
    (candidate) => candidate.id === player?.id
  )
  const voice = useRoomVoice({
    socket,
    joinedSocketId,
    roomCode: normalizedRoomCode,
    selfPlayerId: player?.id ?? null,
    players: room?.players ?? [],
  })

  const music = useRoomMusic(socket, joinedSocketId, player?.id ?? null)
  const loungeState = useLounge()
  useEffect(() => {
    publishMusicController(music)
  })
  useEffect(() => () => publishMusicController(null), [])

  function applyRoomSnapshot(nextRoom: RoomSnapshot | null) {
    const currentRoom = roomRef.current

    if (
      nextRoom &&
      currentRoom &&
      nextRoom.code === currentRoom.code &&
      nextRoom.version < currentRoom.version
    ) {
      return false
    }

    roomRef.current = nextRoom
    setRoom(nextRoom)
    return true
  }

  function applyPlayer(nextPlayer: Player | null) {
    playerRef.current = nextPlayer
    setPlayer(nextPlayer)
  }

  function applyPlayerGameSnapshot(nextPlayerGame: PlayerGameSnapshot | null) {
    if (!nextPlayerGame) {
      playerGameRoomVersionRef.current = 0
      setPlayerGame(null)
      return
    }

    if (nextPlayerGame.playerId !== playerRef.current?.id) return

    const incomingVersion =
      nextPlayerGame.roomVersion ?? roomRef.current?.version ?? 0
    const currentRoomVersion = roomRef.current?.version ?? 0
    if (incomingVersion < currentRoomVersion) return
    if (incomingVersion < playerGameRoomVersionRef.current) return

    playerGameRoomVersionRef.current = incomingVersion
    setPlayerGame(nextPlayerGame)
  }

  function applyPlayerSocialSnapshot(nextSocial: PlayerSocialSnapshot | null) {
    setPlayerSocial(nextSocial)
  }

  function applyJoinSuccess(
    result: JoinRoomResponse,
    socketId: string | undefined
  ) {
    gameActionToken.current++
    gameActionLock.current = false
    gameActionVersion.current = null
    clearTimeout(gameActionTimer.current)
    setGameActionPending(false)
    setGameActionBlocked(false)
    setJoinedSocketId(socketId ?? null)
    saveActiveRoomCode(result.room.code)
    applyPlayer(result.player)
    applyRoomSnapshot(result.room)
    applyPlayerGameSnapshot(result.playerGame ?? null)
    for (const message of result.playerSocial?.squadChatMessages ?? []) {
      seenMentionMessageIdsRef.current.add(message.id)
    }
    applyPlayerSocialSnapshot(result.playerSocial ?? null)
  }

  function clearJoinedRoom() {
    setJoinedSocketId(null)
    saveActiveRoomCode("")
    applyPlayer(null)
    applyRoomSnapshot(null)
    applyPlayerGameSnapshot(null)
    applyPlayerSocialSnapshot(null)
    seenMentionMessageIdsRef.current.clear()
    mentionSnapshotInitializedRef.current = false
    seenVoteKickStatusesRef.current.clear()
    voteKickSnapshotInitializedRef.current = false
  }

  function applyJoinFailure(nextError: GameError) {
    if (nextError.code === "room-not-found") clearJoinedRoom()
    setError(nextError.message)
    setErrorNonce((current) => current + 1)
  }

  function restoreSocketSeat(activeSocket: GameSocket) {
    if (joinInFlightRef.current) return

    const activePlayer = playerRef.current
    const cleanName = (activePlayer?.name || getSavedPlayerName()).trim()
    const shouldRestore =
      Boolean(activePlayer) || getActiveRoomCode() === normalizedRoomCode

    if (!cleanName || !shouldRestore) return

    joinInFlightRef.current = true
    activeSocket.emit(
      "room:join",
      {
        code: normalizedRoomCode,
        playerName: cleanName,
        sessionId: getPlayerSessionId(),
        ...avatarJoinFields(),
      },
      (result) => {
        joinInFlightRef.current = false
        if (!result.ok) {
          applyJoinFailure(result.error)
          return
        }

        setError(null)
        applyJoinSuccess(result.data, activeSocket.id)
      }
    )
  }

  function applyCommandError(nextError: GameError) {
    const activeRoom = roomRef.current
    const activePlayer = playerRef.current
    if (
      nextError.code === "not-your-turn" &&
      activeRoom?.game?.turnPlayerId !== activePlayer?.id
    ) {
      return
    }

    setError(nextError.message)
    setErrorNonce((current) => current + 1)
    haptic.trigger("error")
  }

  useEffect(() => {
    if (!error) return
    const timer = window.setTimeout(() => setError(null), 10_000)
    return () => window.clearTimeout(timer)
  }, [error, errorNonce])

  function isActiveTurnPlayer() {
    return Boolean(
      roomRef.current?.game?.turnPlayerId === playerRef.current?.id
    )
  }

  useEffect(() => {
    const activeSocket = getGameSocket()
    setSocket(activeSocket)

    function handleSnapshot(snapshot: RoomSnapshot) {
      if (snapshot.code !== normalizedRoomCode) return
      applyRoomSnapshot(snapshot)
    }

    function handlePlayerState(snapshot: PlayerGameSnapshot) {
      applyPlayerGameSnapshot(snapshot)
    }

    function handlePlayerSocial(snapshot: PlayerSocialSnapshot) {
      applyPlayerSocialSnapshot(snapshot)
    }

    function handleError(nextError: GameError) {
      applyCommandError(nextError)
    }

    function handleConnect() {
      setConnected(true)
      restoreSocketSeat(activeSocket)
    }

    function handleDisconnect() {
      setJoinedSocketId(null)
      joinInFlightRef.current = false
      setConnected(false)
    }

    activeSocket.on("room:snapshot", handleSnapshot)
    activeSocket.on("game:playerState", handlePlayerState)
    activeSocket.on("room:playerSocial", handlePlayerSocial)
    activeSocket.on("room:error", handleError)
    activeSocket.on("connect", handleConnect)
    activeSocket.on("disconnect", handleDisconnect)

    setConnected(activeSocket.connected)
    if (activeSocket.connected) restoreSocketSeat(activeSocket)

    return () => {
      activeSocket.off("room:snapshot", handleSnapshot)
      activeSocket.off("game:playerState", handlePlayerState)
      activeSocket.off("room:playerSocial", handlePlayerSocial)
      activeSocket.off("room:error", handleError)
      activeSocket.off("connect", handleConnect)
      activeSocket.off("disconnect", handleDisconnect)
    }
  }, [normalizedRoomCode])

  useEffect(() => {
    const messages = [
      ...(room?.chatMessages ?? []),
      ...(playerSocial?.squadChatMessages ?? []),
    ]
    if (!mentionSnapshotInitializedRef.current) {
      mentionSnapshotInitializedRef.current = true
      for (const message of messages)
        seenMentionMessageIdsRef.current.add(message.id)
      return
    }

    let mentionCount = 0
    for (const message of messages) {
      if (seenMentionMessageIdsRef.current.has(message.id)) continue
      seenMentionMessageIdsRef.current.add(message.id)
      if (
        message.playerId !== player?.id &&
        player?.id &&
        message.mentionPlayerIds.includes(player.id)
      ) {
        mentionCount += 1
      }
    }
    for (let index = 0; index < mentionCount; index += 1) {
      window.setTimeout(
        () => playFx("notify", { volume: 0.24, playbackRate: 1.12 }),
        index * 120
      )
    }
  }, [room?.chatMessages, playerSocial?.squadChatMessages, player?.id])

  useEffect(() => {
    const voteKickMessages =
      room?.chatMessages.filter(
        (message) => message.kind === "vote-kick" && message.voteKick
      ) ?? []
    if (!voteKickSnapshotInitializedRef.current) {
      voteKickSnapshotInitializedRef.current = true
      for (const message of voteKickMessages) {
        if (message.voteKick) {
          seenVoteKickStatusesRef.current.set(
            message.id,
            message.voteKick.status
          )
        }
      }
      return
    }

    for (const message of voteKickMessages) {
      const status = message.voteKick?.status
      if (!status) continue
      const previousStatus = seenVoteKickStatusesRef.current.get(message.id)
      if (!previousStatus) {
        playFx("notify", { volume: 0.24, playbackRate: 1.06 })
      } else if (previousStatus === "open" && status === "passed") {
        playFx("blocked", { volume: 0.42 })
      }
      seenVoteKickStatusesRef.current.set(message.id, status)
    }
  }, [room?.chatMessages])

  useEffect(() => {
    if (!room) return
    const previousStatus = lastStatusRef.current
    lastStatusRef.current = room.status

    if (
      previousStatus !== null &&
      previousStatus !== "playing" &&
      room.status === "playing" &&
      room.game
    ) {
      if (startIntroPhase === "idle" || startIntroPhase === "done") {
        setStartIntroPhase("lights")
      }
    }

    if (!room.game) {
      lastTurnPlayerIdRef.current = null
      lastEventIdRef.current = null
      seenInitialGameSnapshotRef.current = false
      return
    }

    const turnPlayerId = room.game.turnPlayerId
    if (
      shouldPlayTurnAlert({
        previousTurnPlayerId: lastTurnPlayerIdRef.current,
        turnPlayerId,
        localPlayerId: player?.id,
      })
    ) {
      playTurnAlert()
    }
    lastTurnPlayerIdRef.current = turnPlayerId

    const events = room.game.events

    if (!seenInitialGameSnapshotRef.current) {
      seenInitialGameSnapshotRef.current = true
      lastEventIdRef.current = events[events.length - 1]?.id ?? null
      return
    }

    if (events.length === 0) return
    const lastSeenId = lastEventIdRef.current
    const startIndex = lastSeenId
      ? events.findIndex((event) => event.id === lastSeenId) + 1
      : 0
    if (startIndex <= 0) {
      lastEventIdRef.current = events[events.length - 1].id
      return
    }
    const newEvents = events.slice(startIndex)
    if (newEvents.length === 0) return
    lastEventIdRef.current = newEvents[newEvents.length - 1].id

    for (const nextEvent of newEvents) {
      const isSelfEvent = nextEvent.playerId === player?.id
      switch (nextEvent.type) {
        case "card-played":
          if (isSelfEvent) haptic.trigger("success")
          break
        case "card-drawn":
          if (nextEvent.drawKind !== "roulette-complete") {
            playCardSound("draw", nextEvent.cards?.length ?? 1)
          }
          if (isSelfEvent && nextEvent.drawKind === "single") {
            haptic.trigger("light")
          }
          break
        case "draw-penalty":
          playCardSound("draw", Math.min(nextEvent.cards?.length ?? 1, 4))
          if (isSelfEvent) haptic.trigger("heavy")
          break
        case "hand-swapped":
        case "hands-rotated":
          playShuffleSound()
          haptic.trigger("medium")
          break
        case "uno-called":
          playFx("successBlip", { volume: 0.55 })
          if (isSelfEvent) haptic.trigger("success")
          break
        case "uno-caught":
          playFx("blocked", { volume: 0.5 })
          haptic.trigger(
            nextEvent.targetPlayerId === player?.id ? "error" : "warning"
          )
          break
        case "player-eliminated":
          playFx("blocked", { volume: 0.6 })
          if (isSelfEvent) haptic.trigger("error")
          break
        case "support-started":
          playFx("successBlip", { volume: 0.3, playbackRate: 1.08 })
          if (
            nextEvent.playerId === player?.id ||
            nextEvent.targetPlayerId === player?.id
          ) {
            haptic.trigger("light")
          }
          break
        case "support-kicked":
          playFx("blocked", { volume: 0.34 })
          if (nextEvent.targetPlayerId === player?.id) haptic.trigger("warning")
          break
        case "support-ended":
          if (nextEvent.playerId === player?.id) {
            playFx("notify", { volume: 0.22 })
          }
          break
        case "game-won": {
          const isFirstPlace = room.game.winnerPlacements.some(
            (placement) =>
              placement.playerId === nextEvent.playerId &&
              placement.position === 1
          )
          playWinnerSound(isFirstPlace)
          if (isSelfEvent) {
            haptic.trigger(isFirstPlace ? "heavy" : "success")
          }
          break
        }
        default:
          break
      }
    }
  }, [room, player?.id, startIntroPhase, haptic])

  useEffect(() => {
    let cancelled = false
    applyRoomSnapshot(null)
    applyPlayer(null)
    applyPlayerGameSnapshot(null)
    applyPlayerSocialSnapshot(null)
    seenMentionMessageIdsRef.current.clear()
    mentionSnapshotInitializedRef.current = false
    seenVoteKickStatusesRef.current.clear()
    voteKickSnapshotInitializedRef.current = false
    setError(null)

    async function loadPreview() {
      setLoadingPreview(true)
      try {
        const result = await getRoomPreview(normalizedRoomCode)
        if (cancelled) return

        setLoadingPreview(false)
        if (!result.ok) {
          applyRoomSnapshot(null)
          setError(result.error.message)
          setErrorNonce((current) => current + 1)
          return
        }

        setError(null)
        applyRoomSnapshot(result.data)
      } catch (cause) {
        if (cancelled) return
        setLoadingPreview(false)
        setError(
          cause instanceof Error
            ? cause.message
            : "Could not reach the game server."
        )
        setErrorNonce((current) => current + 1)
      }
    }

    void loadPreview()

    const savedName = getSavedPlayerName()
    if (savedName && getActiveRoomCode() === normalizedRoomCode) {
      void joinRoom(savedName)
    }

    return () => {
      cancelled = true
    }
  }, [roomCode])

  function joinRoom(nextName = playerName) {
    if (joinInFlightRef.current) return

    const cleanName = nextName.trim()
    if (!cleanName) {
      setError("Enter a name to join this room.")
      setErrorNonce((current) => current + 1)
      return
    }

    setJoining(true)
    joinInFlightRef.current = true
    setError(null)
    savePlayerName(cleanName)

    const activeSocket = socket ?? getGameSocket()
    if (!socket) setSocket(activeSocket)
    if (!activeSocket.connected) activeSocket.connect()

    activeSocket.emit(
      "room:join",
      {
        code: roomCode,
        playerName: cleanName,
        sessionId: getPlayerSessionId(),
        ...avatarJoinFields(),
      },
      (result) => {
        joinInFlightRef.current = false
        setJoining(false)
        if (!result.ok) {
          applyJoinFailure(result.error)
          return
        }

        applyJoinSuccess(result.data, activeSocket.id)
      }
    )
  }

  function setReady(ready: boolean) {
    if (!socket) return
    setError(null)
    playFx(ready ? "toggleOn" : "toggleOff", { volume: 0.55 })
    socket.emit("room:setReady", { ready }, (result) => {
      if (!result.ok) {
        applyCommandError(result.error)
        return
      }

      applyRoomSnapshot(result.data)
    })
  }

  function startGame() {
    if (!socket) return
    setError(null)
    playFx("buttonHard", { volume: 0.6 })
    socket.emit("room:start", (result) => {
      if (!result.ok) {
        applyCommandError(result.error)
        return
      }

      applyRoomSnapshot(result.data)
    })
  }

  function restartGame() {
    if (!socket) return
    setError(null)
    playFx("buttonHard", { volume: 0.6 })
    socket.emit("room:restart", (result) => {
      if (!result.ok) {
        applyCommandError(result.error)
        return
      }

      setStartIntroPhase("lights")
      applyRoomSnapshot(result.data)
    })
  }

  function setSeatOrder(input: SetSeatOrderInput) {
    if (!socket) return
    setError(null)
    socket.emit("room:setSeatOrder", input, (result) => {
      if (!result.ok) {
        applyCommandError(result.error)
        return
      }

      playFx("toggleOn", { volume: 0.45 })
      applyRoomSnapshot(result.data)
    })
  }

  function requestSupport(supportedPlayerId: string) {
    if (!socket) return
    setError(null)
    socket.emit("game:requestSupport", { supportedPlayerId }, (result) => {
      if (!result.ok) return applyCommandError(result.error)
      playFx("notify", { volume: 0.3 })
      applyRoomSnapshot(result.data)
    })
  }

  function respondSupportRequest(supporterPlayerId: string, approve: boolean) {
    if (!socket) return
    setError(null)
    socket.emit(
      "game:respondSupportRequest",
      { supporterPlayerId, approve },
      (result) => {
        if (!result.ok) return applyCommandError(result.error)
        playFx(approve ? "successBling" : "blocked", { volume: 0.42 })
        applyRoomSnapshot(result.data)
      }
    )
  }

  function sendChatMessage(input: SendChatMessageInput): Promise<boolean> {
    if (!socket?.connected) return Promise.resolve(false)
    setError(null)
    return new Promise((resolve) =>
      socket
        .timeout(8_000)
        .volatile.emit("room:sendChatMessage", input, (cause, result) => {
          if (cause) {
            setError(
              "Message outcome is unconfirmed. Check chat before sending again."
            )
            resolve(false)
            return
          }
          if (!result?.ok) {
            applyCommandError(
              result?.error ?? {
                code: "chat-failed",
                message: "Could not send message.",
              }
            )
            resolve(false)
            return
          }
          applyRoomSnapshot(result.data)
          resolve(true)
        })
    )
  }

  function startVoteKick(targetPlayerId: string) {
    if (!socket) return
    setError(null)
    socket.emit("room:startVoteKick", { targetPlayerId }, (result) => {
      if (!result.ok) {
        applyCommandError(result.error)
        return
      }

      applyRoomSnapshot(result.data)
    })
  }

  function castVoteKick(voteKickId: string, choice: VoteKickChoice) {
    if (!socket) return
    setError(null)
    socket.emit("room:castVoteKick", { voteKickId, choice }, (result) => {
      if (!result.ok) {
        applyCommandError(result.error)
        return
      }

      applyRoomSnapshot(result.data)
    })
  }

  function supportPlayer(supportedPlayerId: string) {
    if (!socket) return
    setError(null)
    socket.emit("game:supportPlayer", { supportedPlayerId }, (result) => {
      if (!result.ok) return applyCommandError(result.error)
      playFx("successBling", { volume: 0.48 })
      applyRoomSnapshot(result.data)
    })
  }

  function kickSupporter(supporterPlayerId: string) {
    if (!socket) return
    setError(null)
    socket.emit("game:kickSupporter", { supporterPlayerId }, (result) => {
      if (!result.ok) return applyCommandError(result.error)
      playFx("blocked", { volume: 0.42 })
      applyRoomSnapshot(result.data)
    })
  }

  function sendAvatarEmojiReaction(input: SendAvatarEmojiReactionInput) {
    if (!socket) return
    socket.emit("game:sendAvatarEmojiReaction", input, (result) => {
      if (!result.ok) return applyCommandError(result.error)
      applyRoomSnapshot(result.data)
    })
  }

  function runGameAction(
    send: (
      ack: (cause: Error | null, result?: CommandResult<RoomSnapshot>) => void
    ) => void
  ) {
    if (
      !socket?.connected ||
      gameActionLock.current ||
      !isActiveTurnPlayer() ||
      playerGameRoomVersionRef.current !== roomRef.current?.version
    )
      return false
    gameActionLock.current = true
    setGameActionPending(true)
    setError(null)
    const token = ++gameActionToken.current
    const unlock = () => {
      clearTimeout(gameActionTimer.current)
      gameActionLock.current = false
      gameActionVersion.current = null
      setGameActionPending(false)
    }
    const uncertain = () => {
      setGameActionPending(false)
      setGameActionBlocked(true)
      setError(
        "Action outcome is unconfirmed. Refresh your seat before choosing again."
      )
    }
    gameActionTimer.current = setTimeout(() => {
      if (token === gameActionToken.current && gameActionLock.current)
        uncertain()
    }, 8_000)
    send((cause, result) => {
      if (token !== gameActionToken.current) return
      if (cause || !result) {
        uncertain()
        return
      }
      if (!result.ok) {
        unlock()
        applyCommandError(result.error)
        return
      }
      gameActionVersion.current = result.data.version
      applyRoomSnapshot(result.data)
      if (playerGameRoomVersionRef.current >= result.data.version) unlock()
    })
    return true
  }

  useEffect(() => {
    if (
      gameActionVersion.current !== null &&
      (playerGame?.roomVersion ?? 0) >= gameActionVersion.current
    ) {
      clearTimeout(gameActionTimer.current)
      gameActionLock.current = false
      gameActionVersion.current = null
      setGameActionPending(false)
      setGameActionBlocked(false)
    }
  }, [playerGame?.roomVersion])
  useEffect(() => () => clearTimeout(gameActionTimer.current), [])

  function playCards(input: PlayCardsInput) {
    return runGameAction((ack) =>
      socket!.timeout(8_000).volatile.emit("game:playCards", input, ack)
    )
  }
  function stageCards(input: StageCardsInput) {
    if (!socket?.connected || gameActionLock.current || !isActiveTurnPlayer())
      return
    socket.emit("game:stageCards", input, (result) => {
      if (!result.ok) {
        applyCommandError(result.error)
        return
      }
      setError(null)
      applyRoomSnapshot(result.data)
    })
  }
  function drawCard() {
    runGameAction((ack) =>
      socket!.timeout(8_000).volatile.emit("game:drawOne", ack)
    )
  }
  function endTurn() {
    runGameAction((ack) =>
      socket!.timeout(8_000).volatile.emit("game:endTurn", ack)
    )
  }
  function takePenalty() {
    runGameAction((ack) =>
      socket!.timeout(8_000).volatile.emit("game:takeDrawPenalty", ack)
    )
  }
  function drawRouletteCard() {
    runGameAction((ack) =>
      socket!.timeout(8_000).volatile.emit("game:drawRouletteCard", ack)
    )
  }

  function catchUno(targetPlayerId: string) {
    if (!socket) return
    setError(null)
    socket.emit("game:catchUno", { targetPlayerId }, (result) => {
      if (!result.ok) {
        applyCommandError(result.error)
        return
      }

      applyRoomSnapshot(result.data)
    })
  }

  async function copyInvite() {
    const inviteUrl = new URL(
      `/room/${normalizedRoomCode}`,
      window.location.origin
    )
    await copyTextToClipboard(inviteUrl.toString())
  }

  useEffect(() => {
    const turn = room?.players.find(
      (candidate) => candidate.id === room.game?.turnPlayerId
    )?.name
    document.title =
      room?.status === "playing" && turn
        ? `${room.game?.turnPlayerId === player?.id ? "Your turn" : `${turn}'s turn`} · UNO`
        : "UNO No Mercy"
    return () => {
      document.title = "UNO No Mercy"
    }
  }, [room?.status, room?.game?.turnPlayerId, room?.players, player?.id])

  function loungeWorldProps(activeRoom: RoomSnapshot, selfId: string) {
    return {
      room: activeRoom,
      selfId,
      socket,
      playerGame: playerGame?.playerId === selfId ? playerGame : null,
      speaking: Object.fromEntries(
        Object.entries(voice.voiceStates).map(([id, state]) => [
          id,
          Boolean(state?.speaking && !state.muted),
        ])
      ),
      onSendChatMessage: sendChatMessage,
      actionPending: gameActionPending || gameActionBlocked,
      actions: {
        playCards,
        stageCards,
        drawCard,
        endTurn,
        takePenalty,
        drawRouletteCard,
        catchUno,
      },
      playerSocial,
      supportActions: {
        supportPlayer,
        requestSupport,
        respondSupportRequest,
        kickSupporter,
      },
      roomActions: {
        setReady,
        startGame,
        restartGame,
        copyInvite,
      },
    }
  }

  const audioOutputs = (
    <>
      {gameActionBlocked && (
        <div
          role="alert"
          className="fixed top-3 left-1/2 z-[200] -translate-x-1/2 rounded-lg border border-yellow-200/30 bg-neutral-950 p-3 text-sm text-white"
        >
          Refresh your seat to confirm the last action.{" "}
          <button
            type="button"
            className="ml-2 rounded bg-white px-2 py-1 text-black"
            onClick={() => joinRoom()}
          >
            Refresh seat
          </button>
        </div>
      )}
      {player && <RoomMusic controller={music} />}
      {player && (
        <DjRoomAudio
          key={joinedSocketId ?? "offline"}
          socket={joinedSocketId ? socket : null}
          selfId={player.id}
        />
      )}
      <VoiceAudioOutputs
        streamsByPlayerId={voice.remoteStreamsByPlayerId}
        connectionIssues={voice.connectionIssues}
        playerNames={Object.fromEntries(
          (room?.players ?? []).map((player) => [player.id, player.name])
        )}
      />
    </>
  )

  if (!player) {
    return (
      <MobileWebSwitch
        desktop={() => (
          <DesktopInviteJoin
            roomCode={normalizedRoomCode}
            room={room}
            playerName={playerName}
            loadingPreview={loadingPreview}
            joining={joining}
            error={error}
            onPlayerName={setPlayerName}
            onJoin={() => joinRoom()}
            onCopyInvite={copyInvite}
          />
        )}
        mobile={() => (
          <MwebInviteJoin
            roomCode={normalizedRoomCode}
            room={room}
            playerName={playerName}
            loadingPreview={loadingPreview}
            joining={joining}
            error={error}
            onPlayerName={setPlayerName}
            onJoin={() => joinRoom()}
            onCopyInvite={copyInvite}
            avatarFallbacks={avatarsByPlayerId(
              normalizedRoomCode,
              room?.players ?? []
            )}
          />
        )}
      />
    )
  }

  if (
    (room?.status === "playing" || room?.status === "finished") &&
    !room.game
  ) {
    return (
      <>
        {audioOutputs}
        <main className="grid min-h-svh place-items-center bg-neutral-950 px-6 text-white antialiased">
          <div className="rounded-lg border border-white/10 bg-white/[0.035] p-5 text-sm text-white/62">
            Loading game state...
          </div>
        </main>
      </>
    )
  }

  if (
    (room?.status === "playing" || room?.status === "finished") &&
    room.game
  ) {
    const showIntro = startIntroPhase !== "idle" && startIntroPhase !== "done"
    return (
      <>
        {audioOutputs}
        <LoungeFrame world={loungeWorldProps(room, player.id)}>
          <GameTable
            shortcutsEnabled={
              !showIntro &&
              (!loungeState.open || (loungeState.seated && loungeState.classic))
            }
            actionPending={gameActionPending || gameActionBlocked}
            room={room}
            player={player}
            playerGame={playerGame?.playerId === player.id ? playerGame : null}
            playerSocial={playerSocial}
            error={error}
            onCopyInvite={copyInvite}
            onPlayCards={playCards}
            onStageCards={stageCards}
            onDrawCard={drawCard}
            onEndTurn={endTurn}
            onTakePenalty={takePenalty}
            onDrawRouletteCard={drawRouletteCard}
            onCatchUno={catchUno}
            onSupportPlayer={supportPlayer}
            onKickSupporter={kickSupporter}
            onRequestSupport={requestSupport}
            onRespondSupportRequest={respondSupportRequest}
            onSendAvatarEmojiReaction={sendAvatarEmojiReaction}
            onSendChatMessage={sendChatMessage}
            onStartVoteKick={startVoteKick}
            onCastVoteKick={castVoteKick}
            onRestartGame={restartGame}
            onSetSeatOrder={setSeatOrder}
            voice={voice}
            socket={socket}
          />
          {showIntro && (
            <GameStartIntro
              room={room}
              selfPlayerId={player.id}
              phase={startIntroPhase}
              onPhaseChange={setStartIntroPhase}
              onFinish={() => setStartIntroPhase("done")}
            />
          )}
        </LoungeFrame>
      </>
    )
  }

  const lobby = (
    <MobileWebSwitch
      desktop={() => (
        <LobbyWaitingRoom
          socket={socket}
          room={room}
          player={player}
          roomCode={normalizedRoomCode}
          connected={connected}
          error={error}
          isHost={isHost}
          currentPlayerReady={Boolean(currentPlayer?.ready)}
          onReady={setReady}
          onStart={startGame}
          onCopyInvite={copyInvite}
          onSendChatMessage={sendChatMessage}
          onStartVoteKick={startVoteKick}
          onCastVoteKick={castVoteKick}
          voice={voice}
        />
      )}
      mobile={() => (
        <MobileLobby
          room={room}
          player={player}
          roomCode={normalizedRoomCode}
          connected={connected}
          error={error}
          isHost={isHost}
          currentPlayerReady={Boolean(currentPlayer?.ready)}
          onReady={setReady}
          onStart={startGame}
          onCopyInvite={copyInvite}
          voice={voice}
          fallbackAvatarFor={(id) =>
            room ? avatarsByPlayerId(room.code, room.players).get(id) : undefined
          }
          renderChatSheet={(control) => (
            <MobileChatSheet
              socket={socket}
              messages={room?.chatMessages ?? []}
              players={room?.players ?? []}
              selfPlayerId={player.id}
              error={error ?? voice.error}
              onSendMessage={sendChatMessage}
              onStartVoteKick={startVoteKick}
              onCastVoteKick={castVoteKick}
              room={room}
              sheet={control}
              voice={voice}
            />
          )}
        />
      )}
    />
  )

  return (
    <>
      {audioOutputs}
      {room ? (
        <LoungeFrame world={loungeWorldProps(room, player.id)}>
          {lobby}
        </LoungeFrame>
      ) : (
        lobby
      )}
    </>
  )
}

function GameTable({
  shortcutsEnabled = true,
  actionPending = false,
  room,
  player,
  playerGame,
  playerSocial,
  error,
  onCopyInvite,
  onPlayCards,
  onStageCards,
  onDrawCard,
  onEndTurn,
  onTakePenalty,
  onDrawRouletteCard,
  onCatchUno,
  onSupportPlayer,
  onKickSupporter,
  onRequestSupport,
  onRespondSupportRequest,
  onSendAvatarEmojiReaction,
  onSendChatMessage,
  onStartVoteKick,
  onCastVoteKick,
  onRestartGame,
  onSetSeatOrder,
  voice,
  socket,
}: {
  shortcutsEnabled?: boolean
  actionPending?: boolean
  room: RoomSnapshot
  player: Player
  playerGame: PlayerGameSnapshot | null
  playerSocial: PlayerSocialSnapshot | null
  error: string | null
  onCopyInvite: () => Promise<void>
  onPlayCards: (input: PlayCardsInput) => void | boolean
  onStageCards: (input: StageCardsInput) => void
  onDrawCard: () => void
  onEndTurn: () => void
  onTakePenalty: () => void
  onDrawRouletteCard: () => void
  onCatchUno: (targetPlayerId: string) => void
  onSupportPlayer: (supportedPlayerId: string) => void
  onKickSupporter: (supporterPlayerId: string) => void
  onRequestSupport: (supportedPlayerId: string) => void
  onRespondSupportRequest: (supporterPlayerId: string, approve: boolean) => void
  onSendAvatarEmojiReaction: (input: SendAvatarEmojiReactionInput) => void
  onSendChatMessage: (input: SendChatMessageInput) => void | Promise<boolean>
  onStartVoteKick: (targetPlayerId: string) => void
  onCastVoteKick: (voteKickId: string, choice: VoteKickChoice) => void
  onRestartGame: () => void
  onSetSeatOrder: (input: SetSeatOrderInput) => void
  voice: RoomVoiceController
  socket: GameSocket | null
}) {
  const game = room.game
  const tableDropRef = useRef<HTMLDivElement | null>(null)

  const selfState = game?.players.find((p) => p.playerId === player.id)
  const isSelfEliminated = Boolean(
    selfState?.eliminated ||
    selfState?.winnerPlacement ||
    selfState?.voteKicked ||
    selfState?.waiting
  )
  const supportLink = game?.supportLinks.find(
    (link) => link.supporterPlayerId === player.id
  )
  const spectatingPlayerId = supportLink?.supportedPlayerId ?? null
  const [supportView, setSupportView] = useState<PlayerGameSnapshot | null>(
    null
  )
  const supportViewRequestRef = useRef(0)
  const [pendingSupportPlayerId, setPendingSupportPlayerId] = useState<
    string | null
  >(null)
  const [nextMatchPanelOpen, setNextMatchPanelOpen] = useState(false)
  const [shortcutGuideOpen, setShortcutGuideOpen] = useState(false)
  const [keyboardSelectionHint, setKeyboardSelectionHint] = useState(false)
  const [chatCollapsed, setChatCollapsed] = useState(readStoredChatCollapsed)
  const [sideTab, setSideTab] = useState<TableSheetTab>("chat")
  const musicPanel = useMusicPanel()
  const [directionPulseKey, setDirectionPulseKey] = useState(0)
  const [directionPulseOn, setDirectionPulseOn] = useState(false)

  useEffect(() => {
    if (!keyboardSelectionHint) return
    const timer = window.setTimeout(() => setKeyboardSelectionHint(false), 2500)
    return () => window.clearTimeout(timer)
  }, [keyboardSelectionHint])

  function showDirectionPulse() {
    setDirectionPulseKey((current) => current + 1)
    setDirectionPulseOn(true)
  }

  function requestSupportPlayer(targetPlayerId: string) {
    if (spectatingPlayerId) return
    if (playerSocial?.outgoingSupportRequest) return
    setPendingSupportPlayerId(targetPlayerId)
  }

  const [selectedCardIds, setSelectedCardIds] = useState<Array<string>>([])
  const [pendingPlayedCardIds, setPendingPlayedCardIds] = useState<
    Array<string>
  >([])
  const [declaredUno, setDeclaredUno] = useState(false)
  const [chosenColor, setChosenColor] = useState<PlayColor | null>(null)
  const [wantsSwap, setWantsSwap] = useState(false)
  const [wantsRotate, setWantsRotate] = useState(false)
  const [swapWithPlayerId, setSwapWithPlayerId] = useState<string>("")
  const [draggingCardId, setDraggingCardId] = useState<string | null>(null)
  const [tableDragActive, setTableDragActive] = useState(false)
  const [celebratingWinnerId, setCelebratingWinnerId] = useState<string | null>(
    null
  )
  const celebratedWinnerIdsRef = useRef(new Set<string>())
  const acknowledgedWinnerIdsRef = useRef<Set<string> | null>(null)
  const [rouletteFly, setRouletteFly] = useState<{
    sessionId: string
    cards: Array<Card>
    targetPlayerId: string
  } | null>(null)
  const [rouletteConsumedKey, setRouletteConsumedKey] = useState<string | null>(
    null
  )
  const [deckDrawFlights, setDeckDrawFlights] = useState<
    Array<DeckDrawFlightState>
  >([])
  const rouletteAcceptedKeyRef = useRef<string | null>(null)
  const drawAnimationInitializedRef = useRef(false)
  const drawAnimationLastEventIdRef = useRef<string | null>(null)
  const prevRouletteActiveRef = useRef<{
    playerId: string
    cardCount: number
  } | null>(null)
  const narrowViewport = useMediaQuery("(max-width: 680px)")
  const shortViewport = useMediaQuery("(max-height: 760px)")
  const compactSurface = narrowViewport || shortViewport
  const haptic = useWebHaptics()
  const handCardSize: ResponsiveCardSize = compactSurface ? "sm" : "md"

  const selectedCards = useMemo(
    () => cardsInIdOrder(playerGame?.hand ?? [], selectedCardIds),
    [playerGame?.hand, selectedCardIds]
  )
  const pendingPlayedCards = useMemo(
    () => cardsInIdOrder(playerGame?.hand ?? [], pendingPlayedCardIds),
    [playerGame?.hand, pendingPlayedCardIds]
  )
  const playableCardIds = playerGame?.playableCardIds ?? []
  const activeOpponents = room.players.filter((candidate) => {
    const state = game?.players.find(
      (gamePlayer) => gamePlayer.playerId === candidate.id
    )
    return (
      candidate.id !== player.id &&
      !state?.eliminated &&
      !state?.voteKicked &&
      !state?.waiting &&
      !state?.winnerPlacement
    )
  })
  const blockedSupportedPlayerIds =
    playerSocial?.blockedSupportedPlayerIds ?? []
  const supportCandidates = availableSupportCandidates(
    game?.players ?? [],
    blockedSupportedPlayerIds,
    player.id
  )
    .map((candidate) =>
      room.players.find((roomPlayer) => roomPlayer.id === candidate.playerId)
    )
    .filter((candidate): candidate is Player => Boolean(candidate))
  // Players who kicked this player earlier: still reachable, but only by asking.
  const supportRequestCandidateIds = (game?.players ?? [])
    .filter(
      (candidate) =>
        candidate.playerId !== player.id &&
        !candidate.eliminated &&
        !candidate.winnerPlacement &&
        blockedSupportedPlayerIds.includes(candidate.playerId)
    )
    .map((candidate) => candidate.playerId)
  const outgoingSupportRequest = playerSocial?.outgoingSupportRequest ?? null
  const incomingSupportRequests = playerSocial?.incomingSupportRequests ?? []
  const pendingSupportPlayer = room.players.find(
    (candidate) => candidate.id === pendingSupportPlayerId
  )
  const pendingSupportNeedsApproval = Boolean(
    pendingSupportPlayerId &&
    blockedSupportedPlayerIds.includes(pendingSupportPlayerId)
  )
  const incomingSupportRequestCards = incomingSupportRequests.map(
    (request) => ({
      supporterPlayerId: request.supporterPlayerId,
      supporterName: getPlayerName(room, request.supporterPlayerId),
    })
  )
  const isMyTurn = game?.turnPlayerId === player.id && !game?.lastGift
  const firstWinnerPlacement =
    game?.winnerPlacements.find((placement) => placement.position === 1) ?? null
  const firstWinner = room.players.find(
    (candidate) => candidate.id === firstWinnerPlacement?.playerId
  )
  const celebratingWinner = room.players.find(
    (candidate) => candidate.id === celebratingWinnerId
  )
  const gameFinished = Boolean(game && game.turnPlayerId === null)
  // The crown passes to whoever took first place last match; they seat the
  // table and start the next one. Falls back to the host before any match has
  // been won, or if the crown holder has left.
  const crownPlayerId =
    room.crownPlayerId &&
    room.players.some((candidate) => candidate.id === room.crownPlayerId)
      ? room.crownPlayerId
      : null
  const nextMatchOrganiserId = crownPlayerId ?? room.hostPlayerId
  const isNextMatchOrganiser = nextMatchOrganiserId === player.id
  const canRestartGame = gameFinished && isNextMatchOrganiser
  // Seats an eliminated player may click: free picks plus the ones that now
  // need permission. A pending request locks the whole ring until answered.
  const spectatablePlayerIds =
    isSelfEliminated && !game?.lastGift && !outgoingSupportRequest
      ? [
          ...supportCandidates.map((candidate) => candidate.id),
          ...supportRequestCandidateIds,
        ]
      : []
  // Seat coordinates for the direction pulse, in the same seating order the
  // engine walks, so the arc traces the real rotation.
  const orderedSeats = orderPlayersAroundSelf(room.players, player.id)
  const directionPulseSeats = orderedSeats.map((candidate, index) => {
    const seat = narrowViewport
      ? mobileTableSeatPosition(index, orderedSeats.length)
      : tableSeatPosition(index, orderedSeats.length, compactSurface)
    return { playerId: candidate.id, left: seat.left, top: seat.top }
  })
  const gameStartEventId =
    game?.events.find((event) => event.type === "game-started")?.id ?? null
  const drawStack = game?.drawStack ?? null
  const rouletteChoice =
    game?.pendingChoice?.type === "roulette-draw" ? game.pendingChoice : null
  const rouletteTargetName = rouletteChoice
    ? getPlayerName(room, rouletteChoice.playerId)
    : null
  const canDrawRoulette =
    !actionPending && Boolean(rouletteChoice?.playerId === player.id)
  const {
    needsColor,
    canChooseSwap,
    canChooseRotate,
    needsSwap,
    canDeclareUno,
    canSubmitPlay,
    input: playInput,
  } = derivePlay({
    hand: playerGame?.hand ?? [],
    selectedCardIds,
    playableCardIds,
    drawStack,
    isMyTurn: Boolean(isMyTurn),
    ready:
      !actionPending &&
      playerGame?.roomVersion === room.version &&
      pendingPlayedCardIds.length === 0,
    activeOpponentCount: activeOpponents.length,
    choices: {
      chosenColor,
      declaredUno,
      wantsSwap,
      swapWithPlayerId,
      wantsRotate,
    },
  })
  const canPassTurn =
    !actionPending &&
    playerGame?.roomVersion === room.version &&
    Boolean(isMyTurn) &&
    pendingPlayedCardIds.length === 0 &&
    Boolean(playerGame?.canEndTurn) &&
    selectedCardIds.length === 0
  const localStagedCards =
    pendingPlayedCards.length > 0 ? pendingPlayedCards : selectedCards
  const localStagedPlayActive = Boolean(isMyTurn && localStagedCards.length > 0)
  const stagedPlayKey = game?.stagedPlay
    ? `${game.stagedPlay.playerId}:${game.stagedPlay.cards.map((card) => card.id).join("-")}`
    : null
  const stagedPlayConsumed = Boolean(
    stagedPlayKey && rouletteConsumedKey === stagedPlayKey
  )
  const tableStagedCards = localStagedPlayActive
    ? localStagedCards
    : stagedPlayConsumed
      ? []
      : (game?.stagedPlay?.cards ?? [])
  const tableStagedPlayerId = localStagedPlayActive
    ? player.id
    : stagedPlayConsumed
      ? null
      : (game?.stagedPlay?.playerId ?? null)
  const tableStagedPlayerName = tableStagedPlayerId
    ? getPlayerName(room, tableStagedPlayerId)
    : null
  const tableStagedMode =
    !stagedPlayConsumed &&
    ((game?.stagedPlay?.kind === "roulette" && !localStagedPlayActive) ||
      (rouletteChoice && tableStagedPlayerId === rouletteChoice.playerId))
      ? "roulette"
      : "stage"
  const canEditTableStaged =
    !actionPending &&
    tableStagedMode === "stage" &&
    tableStagedPlayerId === player.id &&
    Boolean(isMyTurn) &&
    pendingPlayedCardIds.length === 0
  const visibleError = error ?? voice.error
  const visibleSupportView =
    supportView?.playerId === spectatingPlayerId ? supportView : null

  useEffect(() => {
    if (!gameFinished || !isNextMatchOrganiser) setNextMatchPanelOpen(false)
  }, [gameFinished, isNextMatchOrganiser])

  useEffect(() => {
    const requestId = ++supportViewRequestRef.current
    if (!isSelfEliminated) {
      setSupportView(null)
      setPendingSupportPlayerId(null)
      return
    }

    if (!spectatingPlayerId || !socket) {
      setSupportView(null)
      return
    }

    const targetState = game?.players.find(
      (p) => p.playerId === spectatingPlayerId
    )
    if (
      !targetState ||
      targetState.eliminated ||
      targetState.voteKicked ||
      targetState.waiting ||
      targetState.winnerPlacement
    ) {
      setSupportView(null)
      return
    }

    socket.emit("game:getSupportView", (result) => {
      if (
        supportViewRequestRef.current === requestId &&
        result.ok &&
        result.data?.playerId === spectatingPlayerId
      ) {
        setSupportView(result.data)
      } else if (supportViewRequestRef.current === requestId) {
        setSupportView(null)
      }
    })

    return () => {
      if (supportViewRequestRef.current === requestId) {
        supportViewRequestRef.current += 1
      }
    }
  }, [
    spectatingPlayerId,
    room.version,
    socket,
    isSelfEliminated,
    game?.players,
  ])

  useEffect(() => {
    const hand = playerGame?.hand ?? []
    setSelectedCardIds((current) =>
      current.filter((cardId) => hand.some((card) => card.id === cardId))
    )
    setPendingPlayedCardIds((current) =>
      current.filter((cardId) => hand.some((card) => card.id === cardId))
    )
  }, [playerGame?.hand])

  useEffect(() => {
    if (!isMyTurn) {
      setSelectedCardIds([])
      setPendingPlayedCardIds([])
    }
  }, [isMyTurn])

  useEffect(() => {
    if (error) setPendingPlayedCardIds([])
  }, [error])

  useEffect(() => {
    setChosenColor(null)
    setSwapWithPlayerId("")
    setWantsSwap(false)
    setWantsRotate(false)
    setDeclaredUno(false)
  }, [selectedCardIds.join(":")])

  useEffect(() => {
    if (!canDeclareUno && declaredUno) setDeclaredUno(false)
  }, [canDeclareUno, declaredUno])

  useEffect(() => {
    celebratedWinnerIdsRef.current.clear()
    acknowledgedWinnerIdsRef.current = null
    setCelebratingWinnerId(null)
  }, [gameStartEventId])

  useEffect(() => {
    if (!isMyTurn) return
    onStageCards({
      cardIds: selectedCardIds,
      chosenColor: chosenColor ?? undefined,
      declaredUno: declaredUno || undefined,
      rotateHands: wantsRotate || undefined,
      swapWithPlayerId: wantsSwap ? swapWithPlayerId || undefined : undefined,
    })
  }, [
    selectedCardIds.join(":"),
    chosenColor,
    declaredUno,
    wantsRotate,
    wantsSwap,
    swapWithPlayerId,
    isMyTurn,
  ])

  useEffect(() => {
    const stagedPlay = game?.stagedPlay
    const pendingChoice = game?.pendingChoice
    const previousActive = prevRouletteActiveRef.current

    if (pendingChoice?.type === "roulette-draw") {
      prevRouletteActiveRef.current = {
        playerId: pendingChoice.playerId,
        cardCount: pendingChoice.drawnCards.length,
      }
      return
    }

    prevRouletteActiveRef.current = null

    if (!previousActive) return
    if (!stagedPlay || stagedPlay.kind !== "roulette") return
    if (stagedPlay.playerId !== previousActive.playerId) return
    if (stagedPlay.cards.length === 0) return

    const acceptedKey = `${stagedPlay.playerId}:${stagedPlay.cards
      .map((card) => card.id)
      .join("-")}`
    if (rouletteAcceptedKeyRef.current === acceptedKey) return
    rouletteAcceptedKeyRef.current = acceptedKey
    setRouletteConsumedKey(null)

    setRouletteFly({
      sessionId: acceptedKey,
      cards: stagedPlay.cards,
      targetPlayerId: stagedPlay.playerId,
    })
  }, [
    game?.pendingChoice,
    game?.stagedPlay?.kind,
    game?.stagedPlay?.playerId,
    game?.stagedPlay?.cards,
  ])

  useEffect(() => {
    if (!game) return
    const events = game.events
    const lastEventId = events[events.length - 1]?.id ?? null

    if (!drawAnimationInitializedRef.current) {
      drawAnimationInitializedRef.current = true
      drawAnimationLastEventIdRef.current = lastEventId
      return
    }

    if (!lastEventId) return

    const lastSeenId = drawAnimationLastEventIdRef.current
    const startIndex = lastSeenId
      ? events.findIndex((event) => event.id === lastSeenId) + 1
      : 0

    if (startIndex <= 0) {
      drawAnimationLastEventIdRef.current = lastEventId
      return
    }

    const newFlights = events
      .slice(startIndex)
      .map(deckDrawFlightFromEvent)
      .filter((flight): flight is DeckDrawFlightState => Boolean(flight))

    drawAnimationLastEventIdRef.current = lastEventId
    if (newFlights.length === 0) return

    setDeckDrawFlights((current) => [...current, ...newFlights].slice(-6))
  }, [game?.events])

  useEffect(() => {
    if (!game) return
    if (acknowledgedWinnerIdsRef.current !== null) return
    const initial = new Set<string>()
    for (const placement of game.winnerPlacements) {
      initial.add(placement.playerId)
    }
    acknowledgedWinnerIdsRef.current = initial
  }, [game])

  useEffect(() => {
    if (!firstWinnerPlacement) return
    if (acknowledgedWinnerIdsRef.current?.has(firstWinnerPlacement.playerId))
      return
    if (celebratedWinnerIdsRef.current.has(firstWinnerPlacement.playerId))
      return

    celebratedWinnerIdsRef.current.add(firstWinnerPlacement.playerId)
    setCelebratingWinnerId(firstWinnerPlacement.playerId)

    const timeoutId = window.setTimeout(() => {
      setCelebratingWinnerId(null)
    }, 3600)

    return () => window.clearTimeout(timeoutId)
  }, [firstWinnerPlacement?.playerId])

  function canStageCard(card: Card) {
    return canStageCardWithSelection(
      card,
      selectedCards,
      playableCardIds,
      Boolean(isMyTurn) && !actionPending,
      drawStack
    )
  }

  function toggleSelected(card: Card) {
    const current = selectedCardIds
    if (current.includes(card.id)) {
      haptic.trigger("selection")
      const currentCards = cardsInIdOrder(playerGame?.hand ?? [], current)
      const removingFirstDiscard =
        current[0] === card.id &&
        currentCards[0]?.face.kind === "discard-color" &&
        current.length > 1
      setSelectedCardIds(
        removingFirstDiscard
          ? []
          : current.filter((cardId) => cardId !== card.id)
      )
      setKeyboardSelectionHint(false)
      return true
    }

    if (canStageCard(card)) {
      haptic.trigger("selection")
      setSelectedCardIds([...current, card.id])
      setKeyboardSelectionHint(false)
      return true
    }
    haptic.trigger("error")
    return false
  }

  function stageCard(card: Card) {
    if (!canStageCard(card)) return
    setSelectedCardIds((current) =>
      current.includes(card.id) ? current : [...current, card.id]
    )
  }

  function updatePointerDragTarget(clientX: number, clientY: number) {
    const rect = tableDropRef.current?.getBoundingClientRect()
    if (!rect) return

    setTableDragActive(
      clientX >= rect.left &&
        clientX <= rect.right &&
        clientY >= rect.top &&
        clientY <= rect.bottom
    )
  }

  function finishPointerDrag(cardId: string, clientX: number, clientY: number) {
    const rect = tableDropRef.current?.getBoundingClientRect()
    const droppedOnTable = rect
      ? clientX >= rect.left &&
        clientX <= rect.right &&
        clientY >= rect.top &&
        clientY <= rect.bottom
      : false

    if (droppedOnTable) {
      const card = playerGame?.hand.find((candidate) => candidate.id === cardId)
      if (card) stageCard(card)
    }

    setDraggingCardId(null)
    setTableDragActive(false)
  }

  function submitPlay() {
    if (!canSubmitPlay) return
    const accepted = onPlayCards(playInput)
    if (accepted !== false) setPendingPlayedCardIds(selectedCardIds)
  }

  function handleEndTurnButton() {
    if (selectedCardIds.length > 0) {
      playFx("successBling", { volume: 0.55 })
      haptic.trigger("medium")
      submitPlay()
      return
    }
    if (canPassTurn) {
      playFx("successBling", { volume: 0.5 })
      haptic.trigger("light")
      onEndTurn()
    }
  }

  function handleDrawCard() {
    haptic.trigger("light")
    onDrawCard()
  }

  function handleTakePenalty() {
    haptic.trigger("medium")
    onTakePenalty()
  }

  function handleDrawRouletteCard() {
    haptic.trigger("light")
    onDrawRouletteCard()
  }

  function handleCatchUno(targetPlayerId: string) {
    haptic.trigger("warning")
    onCatchUno(targetPlayerId)
  }

  useEffect(
    () =>
      installGameShortcuts(() => ({
        scopeEnabled:
          shortcutsEnabled &&
          !narrowViewport &&
          Boolean(socket?.connected) &&
          room.status === "playing",
        navigate: (direction) => {
          setKeyboardSelectionHint(false)
          const buttons = [
            ...document.querySelectorAll<HTMLButtonElement>("[data-hand-card]"),
          ].filter((button) => button.getClientRects().length > 0)
          const unique = [
            ...new Map(
              buttons.map((button) => [button.dataset.handCard, button])
            ).values(),
          ]
          const order = playerGame?.hand.map((card) => card.id) ?? []
          unique.sort(
            (a, b) =>
              order.indexOf(a.dataset.handCard ?? "") -
              order.indexOf(b.dataset.handCard ?? "")
          )
          const current = unique.findIndex(
            (button) => button === document.activeElement
          )
          unique[
            current < 0
              ? direction > 0
                ? 0
                : unique.length - 1
              : (current + direction + unique.length) % unique.length
          ]?.focus()
        },
        toggleFocused: () => {
          const id =
            document.activeElement?.closest<HTMLElement>("[data-hand-card]")
              ?.dataset.handCard
          const card = playerGame?.hand.find((candidate) => candidate.id === id)
          if (!card) return
          if (!toggleSelected(card)) setKeyboardSelectionHint(true)
          requestAnimationFrame(() =>
            [
              ...document.querySelectorAll<HTMLButtonElement>(
                "[data-hand-card]"
              ),
            ]
              .find(
                (button) =>
                  button.dataset.handCard === id &&
                  button.getClientRects().length > 0
              )
              ?.focus()
          )
        },
        focusChat: () => {
          musicPanel.setOpen(false)
          setChatCollapsed(false)
          setSideTab("chat")
          requestAnimationFrame(() =>
            [
              ...document.querySelectorAll<HTMLTextAreaElement>(
                "textarea[data-chat-composer]"
              ),
            ]
              .find((node) => node.getClientRects().length > 0)
              ?.focus()
          )
        },
        showGuide: () => setShortcutGuideOpen(true),
        escape: () => {
          // The music panel closes itself on Escape; leave the chat alone.
          if (musicPanel.open) return
          if (!chatCollapsed) setChatCollapsed(true)
          else if (!actionPending) setSelectedCardIds([])
        },
        enabled:
          shortcutsEnabled &&
          !narrowViewport &&
          Boolean(socket?.connected) &&
          room.status === "playing" &&
          Boolean(isMyTurn) &&
          playerGame?.roomVersion === room.version,
        pending: actionPending,
        canDraw: Boolean(playerGame?.canDraw) && !rouletteChoice,
        canTakePenalty: Boolean(playerGame?.canTakeDrawPenalty),
        canSubmit: canSubmitPlay,
        canPass: canPassTurn,
        draw: handleDrawCard,
        takePenalty: handleTakePenalty,
        submit: submitPlay,
        pass: handleEndTurnButton,
      })),
    [
      shortcutsEnabled,
      narrowViewport,
      chatCollapsed,
      musicPanel.open,
      socket?.connected,
      room.status,
      room.version,
      playerGame,
      isMyTurn,
      actionPending,
      canSubmitPlay,
      canPassTurn,
      selectedCardIds.join(":"),
      chosenColor,
      declaredUno,
      swapWithPlayerId,
      wantsRotate,
    ]
  )


  if (narrowViewport) {
    const mobileAvatarUrls = avatarsByPlayerId(room.code, room.players)
    const stagedCount = tableStagedCards.length
    const stagedLabel =
      stagedCount === 0
        ? ""
        : tableStagedMode === "roulette"
          ? `${tableStagedPlayerName ?? "Player"} picks up ${stagedCount}`
          : tableStagedPlayerId === player.id
            ? canEditTableStaged
              ? "Tap a card to take it back"
              : `You put up ${stagedCount}`
            : `${tableStagedPlayerName ?? "Player"} put up ${stagedCount}`
    const catchablePlayers = (playerGame?.catchablePlayerIds ?? [])
      .map((id) => room.players.find((candidate) => candidate.id === id))
      .filter((candidate): candidate is Player => Boolean(candidate))
    const hasSupportInbox =
      incomingSupportRequestCards.length > 0 || Boolean(outgoingSupportRequest)

    return (
      <MobileGameTable
        room={room}
        player={player}
        playerGame={playerGame}
        socket={socket}
        voice={voice}
        avatarFor={(playerId) => mobileAvatarUrls.get(playerId)}
        orderedPlayers={orderedSeats}
        tableDropRef={tableDropRef}
        tableDragActive={tableDragActive}
        cardDragging={Boolean(draggingCardId)}
        isMyTurn={Boolean(isMyTurn)}
        actionPending={actionPending}
        turnPlayerName={
          game?.turnPlayerId ? getPlayerName(room, game.turnPlayerId) : null
        }
        isSelfEliminated={isSelfEliminated}
        spectatingPlayerId={spectatingPlayerId}
        spectatablePlayerIds={spectatablePlayerIds}
        onSpectatePlayer={requestSupportPlayer}
        crownPlayerId={crownPlayerId}
        gameFinished={gameFinished}
        winnerName={firstWinner?.name ?? null}
        canRestartGame={canRestartGame}
        nextMatchOrganiserName={getPlayerName(room, nextMatchOrganiserId)}
        onOpenNextMatch={() => setNextMatchPanelOpen(true)}
        canDraw={
          !actionPending &&
          playerGame?.roomVersion === room.version &&
          Boolean(playerGame?.canDraw) &&
          !rouletteChoice
        }
        onDraw={handleDrawCard}
        canDrawRoulette={canDrawRoulette}
        rouletteColor={rouletteChoice?.color ?? null}
        rouletteOtherName={
          rouletteChoice && !canDrawRoulette ? rouletteTargetName : null
        }
        onDrawRoulette={handleDrawRouletteCard}
        canTakeDrawPenalty={
          !actionPending &&
          playerGame?.roomVersion === room.version &&
          Boolean(playerGame?.canTakeDrawPenalty)
        }
        drawStackAmount={drawStack?.amount ?? null}
        onTakePenalty={handleTakePenalty}
        stagedCards={tableStagedCards}
        stagedLabel={stagedLabel}
        stagedRoulette={tableStagedMode === "roulette"}
        canEditStaged={canEditTableStaged}
        onStagedCardClick={toggleSelected}
        selectedCount={selectedCardIds.length}
        canSubmit={canSubmitPlay}
        canPassTurn={canPassTurn}
        onEndTurnButton={handleEndTurnButton}
        needsColor={needsColor}
        chosenColor={chosenColor}
        onChooseColor={setChosenColor}
        canChooseRotate={canChooseRotate}
        wantsRotate={wantsRotate}
        onWantsRotate={setWantsRotate}
        canChooseSwap={canChooseSwap}
        wantsSwap={wantsSwap}
        onWantsSwap={(checked) => {
          setWantsSwap(checked)
          if (!checked) setSwapWithPlayerId("")
        }}
        needsSwap={needsSwap}
        swapWithPlayerId={swapWithPlayerId}
        onSwapWith={setSwapWithPlayerId}
        swapTargets={activeOpponents}
        canDeclareUno={canDeclareUno}
        declaredUno={declaredUno}
        onDeclareUno={setDeclaredUno}
        catchablePlayers={catchablePlayers}
        onCatchUno={handleCatchUno}
        onReact={(emoji) =>
          onSendAvatarEmojiReaction({
            body: emoji as SendAvatarEmojiReactionInput["body"],
          })
        }
        onShowDirection={showDirectionPulse}
        onTradeOpen={() => {
          setSelectedCardIds([])
          setPendingPlayedCardIds([])
        }}
        hand={
          <FannedGameHand
            cards={
              isSelfEliminated
                ? (visibleSupportView?.hand ?? [])
                : (playerGame?.hand ?? [])
            }
            playableCardIds={
              isSelfEliminated
                ? (visibleSupportView?.playableCardIds ?? [])
                : (playerGame?.playableCardIds ?? [])
            }
            selectedCardIds={
              isSelfEliminated
                ? game?.stagedPlay?.playerId === spectatingPlayerId
                  ? game.stagedPlay.cards.map((card) => card.id)
                  : []
                : selectedCardIds
            }
            hiddenCardIds={isSelfEliminated ? [] : pendingPlayedCardIds}
            isMyTurn={isSelfEliminated ? false : Boolean(isMyTurn)}
            drawStack={isSelfEliminated ? null : drawStack}
            onToggleCard={isSelfEliminated ? () => {} : toggleSelected}
            onDragStart={isSelfEliminated ? () => {} : setDraggingCardId}
            onDragMove={isSelfEliminated ? () => {} : updatePointerDragTarget}
            onDragEnd={isSelfEliminated ? () => {} : finishPointerDrag}
            onCancelDrag={() => {
              setDraggingCardId(null)
              setTableDragActive(false)
            }}
            cardSize="sm"
          />
        }
        recap={
          gameFinished && game?.matchRecap ? (
            <MatchRecapPanel
              recap={game.matchRecap}
              players={room.players}
              selfPlayerId={player.id}
              compact
            />
          ) : null
        }
        supportDecision={
          isSelfEliminated &&
          game?.stagedPlay?.playerId === spectatingPlayerId ? (
            <SupportDecisionPills stagedPlay={game.stagedPlay} room={room} />
          ) : null
        }
        supportInbox={
          hasSupportInbox ? (
            <>
              <SupportRequestInbox
                requests={incomingSupportRequestCards}
                onRespond={onRespondSupportRequest}
              />
              {outgoingSupportRequest && (
                <p className="rounded-mw-md bg-mw-surface-2 px-4 py-3 text-[13px] text-mw-text-2">
                  Waiting on{" "}
                  {getPlayerName(
                    room,
                    outgoingSupportRequest.supportedPlayerId
                  )}{" "}
                  to approve your request.
                </p>
              )}
            </>
          ) : null
        }
        errorBanner={
          <RoomErrorBanner
            message={visibleError}
            className="pointer-events-auto max-w-full rounded-mw-lg bg-mw-surface-2 px-4 py-2.5 text-center text-[13px] leading-5 text-mw-text-1 shadow-mw-pop ring-1 ring-mw-danger/40"
          />
        }
        overlays={
          <>
            {celebratingWinner && (
              <FirstPlaceCelebration playerName={celebratingWinner.name} />
            )}
            {rouletteFly && (
              <RouletteFlyToHand
                key={rouletteFly.sessionId}
                cards={rouletteFly.cards}
                targetPlayerId={rouletteFly.targetPlayerId}
                isSelfTarget={rouletteFly.targetPlayerId === player.id}
                startDelayMs={520}
                onFlightStart={() =>
                  setRouletteConsumedKey(rouletteFly.sessionId)
                }
                onDone={() => {
                  setRouletteConsumedKey(rouletteFly.sessionId)
                  setRouletteFly(null)
                }}
              />
            )}
            {deckDrawFlights.map((flight) => (
              <DeckDrawFlight
                key={flight.id}
                targetPlayerId={flight.targetPlayerId}
                cardCount={flight.cardCount}
                onDone={() =>
                  setDeckDrawFlights((current) =>
                    current.filter((candidate) => candidate.id !== flight.id)
                  )
                }
              />
            ))}
          </>
        }
        tableOverlay={
          directionPulseOn ? (
            <DirectionPulse
              key={directionPulseKey}
              seats={directionPulseSeats}
              direction={game?.direction ?? 1}
              onDone={() => setDirectionPulseOn(false)}
            />
          ) : null
        }
        dialogs={
          <>
            {shortcutGuideOpen && (
              <ShortcutGuide onClose={() => setShortcutGuideOpen(false)} />
            )}
            {pendingSupportPlayer && (
              <SupportConfirmDialog
                playerName={pendingSupportPlayer.name}
                needsApproval={pendingSupportNeedsApproval}
                asSheet
                onCancel={() => setPendingSupportPlayerId(null)}
                onConfirm={() => {
                  if (pendingSupportNeedsApproval) {
                    onRequestSupport(pendingSupportPlayer.id)
                  } else {
                    onSupportPlayer(pendingSupportPlayer.id)
                  }
                  setPendingSupportPlayerId(null)
                }}
              />
            )}
            {nextMatchPanelOpen && gameFinished && isNextMatchOrganiser && (
              <NextMatchPanel
                room={room}
                selfPlayerId={player.id}
                crownPlayerId={crownPlayerId}
                asSheet
                onSetSeatOrder={onSetSeatOrder}
                onStart={() => {
                  setNextMatchPanelOpen(false)
                  onRestartGame()
                }}
                onClose={() => setNextMatchPanelOpen(false)}
              />
            )}
          </>
        }
        renderChatSheet={(control) => (
          <MobileChatSheet
            socket={socket}
            messages={room.chatMessages}
            squadMessages={playerSocial?.squadChatMessages}
            squadPlayerId={playerSocial?.squadPlayerId}
            players={room.players}
            squadMemberIds={squadMemberIdsFor(
              room,
              playerSocial?.squadPlayerId
            )}
            selfPlayerId={player.id}
            error={error}
            onSendMessage={onSendChatMessage}
            onStartVoteKick={onStartVoteKick}
            onCastVoteKick={onCastVoteKick}
            onKickSupporter={onKickSupporter}
            room={room}
            sheet={control}
            voice={voice}
          />
        )}
      />
    )
  }

  const desktopAvatarUrls = avatarsByPlayerId(room.code, room.players)
  const desktopStagedCount = tableStagedCards.length
  const desktopCatchable = (playerGame?.catchablePlayerIds ?? [])
    .map((id) => room.players.find((candidate) => candidate.id === id))
    .filter((candidate): candidate is Player => Boolean(candidate))
  const desktopSupportInbox =
    incomingSupportRequestCards.length > 0 || Boolean(outgoingSupportRequest)

  return (
    <DesktopGameTable
      room={room}
      player={player}
      playerGame={playerGame}
      socket={socket}
      voice={voice}
      avatarFor={(playerId) => desktopAvatarUrls.get(playerId)}
      orderedPlayers={orderedSeats}
      tableDropRef={tableDropRef}
      tableDragActive={tableDragActive}
      cardDragging={Boolean(draggingCardId)}
      isMyTurn={Boolean(isMyTurn)}
      actionPending={actionPending}
      turnPlayerName={
        game?.turnPlayerId ? getPlayerName(room, game.turnPlayerId) : null
      }
      isSelfEliminated={isSelfEliminated}
      spectatingPlayerId={spectatingPlayerId}
      spectatablePlayerIds={spectatablePlayerIds}
      onSpectatePlayer={requestSupportPlayer}
      crownPlayerId={crownPlayerId}
      gameFinished={gameFinished}
      winnerName={firstWinner?.name ?? null}
      canRestartGame={canRestartGame}
      nextMatchOrganiserName={getPlayerName(room, nextMatchOrganiserId)}
      onOpenNextMatch={() => setNextMatchPanelOpen(true)}
      canDraw={
        !actionPending &&
        playerGame?.roomVersion === room.version &&
        Boolean(playerGame?.canDraw) &&
        !rouletteChoice
      }
      onDraw={handleDrawCard}
      canDrawRoulette={canDrawRoulette}
      rouletteColor={rouletteChoice?.color ?? null}
      rouletteOtherName={
        rouletteChoice && !canDrawRoulette ? rouletteTargetName : null
      }
      onDrawRoulette={handleDrawRouletteCard}
      canTakeDrawPenalty={
        !actionPending &&
        playerGame?.roomVersion === room.version &&
        Boolean(playerGame?.canTakeDrawPenalty)
      }
      drawStackAmount={drawStack?.amount ?? null}
      onTakePenalty={handleTakePenalty}
      stagedCards={tableStagedCards}
      stagedLabel={
        desktopStagedCount === 0
          ? ""
          : tableStagedMode === "roulette"
            ? `${tableStagedPlayerName ?? "Player"} picks up ${desktopStagedCount}`
            : tableStagedPlayerId === player.id
              ? canEditTableStaged
                ? "Click a card to take it back"
                : `You put up ${desktopStagedCount}`
              : `${tableStagedPlayerName ?? "Player"} put up ${desktopStagedCount}`
      }
      stagedRoulette={tableStagedMode === "roulette"}
      canEditStaged={canEditTableStaged}
      onStagedCardClick={toggleSelected}
      selectedCount={selectedCardIds.length}
      canSubmit={canSubmitPlay}
      canPassTurn={canPassTurn}
      onEndTurnButton={handleEndTurnButton}
      needsColor={needsColor}
      chosenColor={chosenColor}
      onChooseColor={setChosenColor}
      canChooseRotate={canChooseRotate}
      wantsRotate={wantsRotate}
      onWantsRotate={setWantsRotate}
      canChooseSwap={canChooseSwap}
      wantsSwap={wantsSwap}
      onWantsSwap={(checked) => {
        setWantsSwap(checked)
        if (!checked) setSwapWithPlayerId("")
      }}
      needsSwap={needsSwap}
      swapWithPlayerId={swapWithPlayerId}
      onSwapWith={setSwapWithPlayerId}
      swapTargets={activeOpponents}
      canDeclareUno={canDeclareUno}
      declaredUno={declaredUno}
      onDeclareUno={setDeclaredUno}
      catchablePlayers={desktopCatchable}
      onCatchUno={handleCatchUno}
      onReact={(emoji) =>
        onSendAvatarEmojiReaction({
          body: emoji as SendAvatarEmojiReactionInput["body"],
        })
      }
      onShowDirection={showDirectionPulse}
      onTradeOpen={() => {
        setSelectedCardIds([])
        setPendingPlayedCardIds([])
      }}
      onCopyInvite={onCopyInvite}
      lastMove={<MatchEventFeed room={room} selfPlayerId={player.id} />}
      shortcutHints={
        isSelfEliminated ? null : (
          <div className="pointer-events-auto flex items-center gap-2 text-[12px] leading-5 font-medium text-mw-text-3">
            <span>
              <kbd className="font-mw font-bold text-mw-text-2">D</kbd>{" "}
              {playerGame?.canTakeDrawPenalty ? "take" : "draw"}
            </span>
            <span>
              <kbd className="font-mw font-bold text-mw-text-2">Enter</kbd>{" "}
              {canPassTurn ? "pass" : "play"}
            </span>
            <button
              type="button"
              onClick={() => setShortcutGuideOpen(true)}
              className="grid size-6 place-items-center rounded-full bg-mw-surface-2 text-[12px] font-bold text-mw-text-2 transition-colors outline-none hover:bg-mw-surface-3 hover:text-mw-text-1 focus-visible:ring-2 focus-visible:ring-white/30"
              aria-label="Show keyboard shortcuts"
              aria-keyshortcuts="Shift+/"
              title="Keyboard shortcuts (?)"
            >
              ?
            </button>
            <span
              role="status"
              aria-live="polite"
              aria-atomic="true"
              className={
                keyboardSelectionHint
                  ? "absolute right-0 bottom-full mb-1 text-[12px] whitespace-nowrap text-mw-yellow"
                  : "sr-only"
              }
            >
              {keyboardSelectionHint && "Can’t add this card to this play"}
            </span>
          </div>
        )
      }
      renderTableOverlay={(seats) =>
        directionPulseOn ? (
          <DirectionPulse
            key={directionPulseKey}
            seats={seats}
            direction={game?.direction ?? 1}
            onDone={() => setDirectionPulseOn(false)}
          />
        ) : null
      }
      sideTab={sideTab}
      onSideTabChange={setSideTab}
      sideCollapsed={chatCollapsed}
      onSideCollapsedChange={(collapsed) => {
        writeStoredChatCollapsed(collapsed)
        setChatCollapsed(collapsed)
      }}
      renderSidePanel={(control) => (
        <DesktopChatColumn
          socket={socket}
          messages={room.chatMessages}
          squadMessages={playerSocial?.squadChatMessages}
          squadPlayerId={playerSocial?.squadPlayerId}
          players={room.players}
          squadMemberIds={squadMemberIdsFor(room, playerSocial?.squadPlayerId)}
          selfPlayerId={player.id}
          error={error}
          onSendMessage={onSendChatMessage}
          onStartVoteKick={onStartVoteKick}
          onCastVoteKick={onCastVoteKick}
          onKickSupporter={onKickSupporter}
          room={room}
          voice={voice}
          tab={control.tab}
          onTabChange={control.onTabChange}
          collapsed={control.collapsed}
          onCollapsedChange={control.onCollapsedChange}
          floating={control.floating}
        />
      )}
      hand={
        <FannedGameHand
          cards={
            isSelfEliminated
              ? (visibleSupportView?.hand ?? [])
              : (playerGame?.hand ?? [])
          }
          playableCardIds={
            isSelfEliminated
              ? (visibleSupportView?.playableCardIds ?? [])
              : (playerGame?.playableCardIds ?? [])
          }
          selectedCardIds={
            isSelfEliminated
              ? game?.stagedPlay?.playerId === spectatingPlayerId
                ? game.stagedPlay.cards.map((card) => card.id)
                : []
              : selectedCardIds
          }
          hiddenCardIds={isSelfEliminated ? [] : pendingPlayedCardIds}
          isMyTurn={isSelfEliminated ? false : Boolean(isMyTurn)}
          drawStack={isSelfEliminated ? null : drawStack}
          onToggleCard={isSelfEliminated ? () => {} : toggleSelected}
          onDragStart={isSelfEliminated ? () => {} : setDraggingCardId}
          onDragMove={isSelfEliminated ? () => {} : updatePointerDragTarget}
          onDragEnd={isSelfEliminated ? () => {} : finishPointerDrag}
          onCancelDrag={() => {
            setDraggingCardId(null)
            setTableDragActive(false)
          }}
          cardSize={handCardSize}
        />
      }
      recap={
        gameFinished && game?.matchRecap ? (
          <MatchRecapPanel
            recap={game.matchRecap}
            players={room.players}
            selfPlayerId={player.id}
          />
        ) : null
      }
      supportDecision={
        isSelfEliminated && game?.stagedPlay?.playerId === spectatingPlayerId ? (
          <SupportDecisionPills stagedPlay={game.stagedPlay} room={room} />
        ) : null
      }
      supportInbox={
        desktopSupportInbox ? (
          <>
            <SupportRequestInbox
              requests={incomingSupportRequestCards}
              onRespond={onRespondSupportRequest}
            />
            {outgoingSupportRequest && (
              <p className="rounded-mw-md bg-mw-surface-2 px-4 py-3 text-[14px] text-mw-text-2 shadow-mw-pop">
                Waiting on{" "}
                {getPlayerName(room, outgoingSupportRequest.supportedPlayerId)}{" "}
                to approve your request.
              </p>
            )}
          </>
        ) : null
      }
      errorBanner={
        <RoomErrorBanner
          message={visibleError}
          className="pointer-events-auto max-w-[480px] rounded-mw-lg bg-mw-surface-2 px-4 py-2.5 text-center text-[14px] leading-5 text-mw-text-1 shadow-mw-pop ring-1 ring-mw-danger/40"
        />
      }
      overlays={
        <>
          {celebratingWinner && (
            <FirstPlaceCelebration
              playerName={celebratingWinner.name}
              player={celebratingWinner}
            />
          )}
          {rouletteFly && (
            <RouletteFlyToHand
              key={rouletteFly.sessionId}
              cards={rouletteFly.cards}
              targetPlayerId={rouletteFly.targetPlayerId}
              isSelfTarget={rouletteFly.targetPlayerId === player.id}
              startDelayMs={520}
              onFlightStart={() =>
                setRouletteConsumedKey(rouletteFly.sessionId)
              }
              onDone={() => {
                setRouletteConsumedKey(rouletteFly.sessionId)
                setRouletteFly(null)
              }}
            />
          )}
          {deckDrawFlights.map((flight) => (
            <DeckDrawFlight
              key={flight.id}
              targetPlayerId={flight.targetPlayerId}
              cardCount={flight.cardCount}
              onDone={() =>
                setDeckDrawFlights((current) =>
                  current.filter((candidate) => candidate.id !== flight.id)
                )
              }
            />
          ))}
        </>
      }
      dialogs={
        <>
          {shortcutGuideOpen && (
            <ShortcutGuide onClose={() => setShortcutGuideOpen(false)} />
          )}
          {pendingSupportPlayer && (
            <SupportConfirmDialog
              playerName={pendingSupportPlayer.name}
              needsApproval={pendingSupportNeedsApproval}
              onCancel={() => setPendingSupportPlayerId(null)}
              onConfirm={() => {
                if (pendingSupportNeedsApproval) {
                  onRequestSupport(pendingSupportPlayer.id)
                } else {
                  onSupportPlayer(pendingSupportPlayer.id)
                }
                setPendingSupportPlayerId(null)
              }}
            />
          )}
          {nextMatchPanelOpen && gameFinished && isNextMatchOrganiser && (
            <NextMatchPanel
              room={room}
              selfPlayerId={player.id}
              crownPlayerId={crownPlayerId}
              onSetSeatOrder={onSetSeatOrder}
              onStart={() => {
                setNextMatchPanelOpen(false)
                onRestartGame()
              }}
              onClose={() => setNextMatchPanelOpen(false)}
            />
          )}
        </>
      }
    />
  )
}

/**
 * The winner's table. They redraw the seating, pick which way play runs, and
 * are the one who starts the next match — the host no longer owns that button
 * once someone has taken first place.
 */
function NextMatchPanel({
  room,
  selfPlayerId,
  crownPlayerId,
  asSheet = false,
  onSetSeatOrder,
  onStart,
  onClose,
}: {
  room: RoomSnapshot
  selfPlayerId: string
  crownPlayerId: string | null
  /** Bottom sheet on a phone, centred dialog on desktop. */
  asSheet?: boolean
  onSetSeatOrder: (input: SetSeatOrderInput) => void
  onStart: () => void
  onClose: () => void
}) {
  const seatedOrder = [...room.players].sort((a, b) => a.seat - b.seat)
  const serverDirection: 1 | -1 = room.nextMatchDirection === -1 ? -1 : 1
  // Held locally so a seat drag cannot resend a stale direction and quietly
  // undo the choice made a moment earlier.
  const [draftDirection, setDraftDirection] = useState<1 | -1>(serverDirection)
  const direction = draftDirection
  useEffect(() => {
    setDraftDirection(serverDirection)
  }, [serverDirection])
  // Pointer-driven rather than HTML5 drag-and-drop, which never fires on
  // touch and was unreliable inside the portal on desktop.
  const [drag, setDrag] = useState<{
    index: number
    offsetY: number
    targetIndex: number
  } | null>(null)
  const firstSeat = seatedOrder[0]
  const turnOrder = turnOrderFromSeating(seatedOrder, direction)
  const rowHeight = SEAT_ROW_HEIGHT_PX

  function applyOrder(nextOrder: Array<Player>, nextDirection: 1 | -1) {
    setDraftDirection(nextDirection)
    onSetSeatOrder({
      playerOrder: nextOrder.map((candidate) => candidate.id),
      direction: nextDirection,
    })
  }

  function moveSeat(fromIndex: number, toIndex: number) {
    if (
      fromIndex === toIndex ||
      toIndex < 0 ||
      toIndex >= seatedOrder.length ||
      fromIndex < 0
    ) {
      return
    }
    const nextOrder = [...seatedOrder]
    const [moved] = nextOrder.splice(fromIndex, 1)
    if (!moved) return
    nextOrder.splice(toIndex, 0, moved)
    applyOrder(nextOrder, direction)
  }

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onClose()
    }
    window.addEventListener("keydown", handleKeyDown)
    return () => window.removeEventListener("keydown", handleKeyDown)
  }, [onClose])

  return createPortal(
    <div
      className={
        "fixed inset-0 z-[95] bg-black/72 backdrop-blur-sm mweb:bg-mw-scrim mweb:backdrop-blur-[2px] min-[681px]:bg-mw-scrim min-[681px]:backdrop-blur-[3px] " +
        (asSheet
          ? "flex items-end justify-center"
          : "grid place-items-center px-4")
      }
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="next-match-title"
        className={
          "w-full border-white/12 bg-[#11100d] p-5 text-white " +
          (asSheet
            ? "max-h-[88dvh] max-w-none overflow-y-auto rounded-t-3xl border-t pb-[calc(env(safe-area-inset-bottom)+1.25rem)] shadow-[0_-24px_90px_rgba(0,0,0,0.7)] mweb:rounded-t-(--mw-radius-sheet) mweb:border-mw-hairline mweb:bg-mw-surface-1 mweb:px-5 mweb:pt-2 mweb:shadow-mw-sheet"
            : "max-w-md rounded-3xl border shadow-[0_28px_90px_rgba(0,0,0,0.66)] min-[681px]:max-w-[480px] min-[681px]:rounded-mw-xl min-[681px]:border-0 min-[681px]:bg-mw-surface-1 min-[681px]:p-7 min-[681px]:font-mw min-[681px]:text-mw-text-1 min-[681px]:shadow-mw-pop min-[681px]:ring-1 min-[681px]:ring-mw-hairline")
        }
      >
        {asSheet && (
          <span
            aria-hidden="true"
            className="mx-auto mb-4 block h-1 w-10 rounded-full bg-white/20 mweb:mb-3 mweb:h-1.5"
          />
        )}
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[10px] font-semibold tracking-[0.18em] text-amber-100/70 uppercase min-[681px]:text-[13px] min-[681px]:font-[800] min-[681px]:tracking-[0.12em] min-[681px]:text-mw-yellow">
              Winner&apos;s call
            </p>
            <h2
              id="next-match-title"
              className="mt-1 text-xl font-semibold tracking-tight mweb:text-[20px] mweb:leading-7 mweb:tracking-[-0.02em] min-[681px]:text-[28px] min-[681px]:leading-9 min-[681px]:font-[800] min-[681px]:tracking-[-0.02em]"
            >
              Set up the next match
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close next match setup"
            className="grid size-9 shrink-0 place-items-center rounded-full border border-white/10 bg-white/[0.055] text-white/66 hover:bg-white/[0.09] mweb:relative mweb:border-0 mweb:bg-mw-surface-2 mweb:text-mw-text-1 mweb:before:absolute mweb:before:-inset-1 mweb:before:content-[''] min-[681px]:size-11 min-[681px]:cursor-pointer min-[681px]:border-0 min-[681px]:bg-mw-surface-2 min-[681px]:text-mw-text-1 min-[681px]:hover:bg-mw-surface-3 min-[681px]:[&_svg]:size-5"
          >
            <X className="size-4" strokeWidth={1.9} />
          </button>
        </div>

        <p className="mt-2 text-sm leading-6 text-white/52 mweb:text-[14px] mweb:leading-5 mweb:text-mw-text-3 min-[681px]:mt-3 min-[681px]:text-[15px] min-[681px]:leading-[22px] min-[681px]:text-mw-text-3">
          Drag players to decide who sits next to whom. The seat at the top
          deals first, and play runs from there.
        </p>

        <ol
          className="relative mt-4 min-[681px]:mt-5"
          style={{ height: seatedOrder.length * rowHeight }}
        >
          {seatedOrder.map((candidate, index) => {
            const isDragging = drag?.index === index
            // Rows slide out of the way to show where the held row will land.
            let slotIndex = index
            if (drag && !isDragging) {
              if (index > drag.index && index <= drag.targetIndex) {
                slotIndex = index - 1
              } else if (index < drag.index && index >= drag.targetIndex) {
                slotIndex = index + 1
              }
            }
            const translateY = isDragging
              ? drag.index * rowHeight + drag.offsetY
              : slotIndex * rowHeight

            return (
              <li
                key={candidate.id}
                style={{
                  transform: `translateY(${translateY}px)`,
                  transition: isDragging ? "none" : "transform 180ms ease",
                  zIndex: isDragging ? 10 : 1,
                }}
                className={
                  "absolute inset-x-0 flex touch-none items-center gap-2 rounded-xl border bg-[#171614] px-2.5 py-2 mweb:h-10 mweb:rounded-mw-md mweb:bg-mw-surface-2 min-[681px]:h-10 min-[681px]:gap-2.5 min-[681px]:rounded-mw-md min-[681px]:bg-mw-surface-2 min-[681px]:py-0 " +
                  (isDragging
                    ? "border-amber-200/60 shadow-[0_14px_30px_rgba(0,0,0,0.5)]"
                    : "border-white/10 mweb:border-transparent min-[681px]:border-transparent")
                }
              >
                <span
                  aria-hidden="true"
                  onPointerDown={(event) => {
                    event.preventDefault()
                    event.currentTarget.setPointerCapture(event.pointerId)
                    setDrag({ index, offsetY: 0, targetIndex: index })
                  }}
                  onPointerMove={(event) => {
                    if (drag?.index !== index) return
                    const offsetY =
                      event.clientY -
                      (event.currentTarget.getBoundingClientRect().top +
                        event.currentTarget.offsetHeight / 2) +
                      drag.offsetY
                    const targetIndex = Math.max(
                      0,
                      Math.min(
                        seatedOrder.length - 1,
                        index + Math.round(offsetY / rowHeight)
                      )
                    )
                    setDrag({ index, offsetY, targetIndex })
                  }}
                  onPointerUp={(event) => {
                    if (
                      event.currentTarget.hasPointerCapture(event.pointerId)
                    ) {
                      event.currentTarget.releasePointerCapture(event.pointerId)
                    }
                    if (drag?.index === index) moveSeat(index, drag.targetIndex)
                    setDrag(null)
                  }}
                  onPointerCancel={() => setDrag(null)}
                  className="-my-2 -ml-1 shrink-0 cursor-grab touch-none py-2 pr-1 pl-1 text-white/40 select-none active:cursor-grabbing min-[681px]:text-mw-text-4"
                >
                  <GripVertical className="size-4" strokeWidth={2} />
                </span>
                <span className="grid size-6 shrink-0 place-items-center rounded-full bg-white/[0.08] text-[11px] font-semibold text-white/60 tabular-nums min-[681px]:w-4 min-[681px]:bg-transparent min-[681px]:text-[13px] min-[681px]:font-bold min-[681px]:text-mw-text-3">
                  {index + 1}
                </span>
                <PlayerFace
                  player={candidate}
                  size={30}
                  className="hidden shrink-0 place-items-center min-[681px]:inline-grid"
                />
                <span className="min-w-0 flex-1 truncate text-sm font-medium text-white/86 min-[681px]:text-[15px] min-[681px]:font-bold min-[681px]:text-mw-text-1">
                  {candidate.name}
                  {candidate.id === selfPlayerId ? " · You" : ""}
                  {candidate.id === crownPlayerId ? " 👑" : ""}
                </span>
                {index === 0 && (
                  <span className="shrink-0 rounded-full border border-amber-200/25 bg-amber-300/10 px-2 py-0.5 text-[10px] font-semibold text-amber-100/80 min-[681px]:border-0 min-[681px]:bg-mw-yellow-tint min-[681px]:px-2.5 min-[681px]:text-[12px] min-[681px]:font-bold min-[681px]:text-mw-yellow">
                    Starts
                  </span>
                )}
                <span className="flex shrink-0 flex-col">
                  <button
                    type="button"
                    aria-label={`Move ${candidate.name} earlier`}
                    disabled={index === 0}
                    onClick={() => moveSeat(index, index - 1)}
                    className="grid h-4 w-6 place-items-center rounded text-[10px] text-white/55 hover:bg-white/[0.09] hover:text-white disabled:cursor-not-allowed disabled:opacity-25"
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    aria-label={`Move ${candidate.name} later`}
                    disabled={index === seatedOrder.length - 1}
                    onClick={() => moveSeat(index, index + 1)}
                    className="grid h-4 w-6 place-items-center rounded text-[10px] text-white/55 hover:bg-white/[0.09] hover:text-white disabled:cursor-not-allowed disabled:opacity-25"
                  >
                    ↓
                  </button>
                </span>
              </li>
            )
          })}
        </ol>

        <div className="mt-4">
          <p className="text-[11px] font-semibold tracking-wide text-white/45 uppercase min-[681px]:text-[14px] min-[681px]:font-bold min-[681px]:tracking-normal min-[681px]:text-mw-text-3 min-[681px]:normal-case">
            Turn direction
          </p>
          <div className="mt-1.5 grid grid-cols-2 gap-1 rounded-xl border border-white/8 bg-black/22 p-1 mweb:rounded-full mweb:border-0 mweb:bg-mw-surface-2 min-[681px]:mt-2 min-[681px]:rounded-full min-[681px]:border-0 min-[681px]:bg-mw-surface-2">
            {([1, -1] as const).map((option) => (
              <button
                key={option}
                type="button"
                onClick={() => applyOrder(seatedOrder, option)}
                aria-pressed={direction === option}
                className={
                  "flex h-9 items-center justify-center gap-1.5 rounded-lg text-xs font-semibold transition-colors mweb:h-10 mweb:rounded-full mweb:text-[13px] min-[681px]:h-10 min-[681px]:cursor-pointer min-[681px]:rounded-full min-[681px]:text-[14px] min-[681px]:font-bold " +
                  (direction === option
                    ? "bg-white text-neutral-950 min-[681px]:bg-mw-selected min-[681px]:text-mw-on-selected"
                    : "text-white/55 hover:bg-white/[0.06] hover:text-white/80 min-[681px]:text-mw-text-2 min-[681px]:hover:bg-mw-surface-3 min-[681px]:hover:text-mw-text-1")
                }
              >
                <RotateCw
                  className={"size-3.5 " + (option === 1 ? "" : "-scale-x-100")}
                  strokeWidth={2.1}
                />
                {option === 1 ? "Clockwise" : "Counter-clockwise"}
              </button>
            ))}
          </div>
          {/* Spelling out the resulting rotation — "clockwise" alone tells you
              nothing about where it begins or who you end up beside. */}
          <p className="mt-2 rounded-xl border border-white/8 bg-black/22 px-3 py-2 text-[11px] leading-5 text-white/58 mweb:rounded-mw-md mweb:border-0 mweb:bg-mw-surface-2 mweb:px-4 mweb:py-3 mweb:text-[13px] min-[681px]:mt-3 min-[681px]:rounded-mw-md min-[681px]:border-0 min-[681px]:bg-mw-surface-2 min-[681px]:px-4 min-[681px]:py-3 min-[681px]:text-[14px] min-[681px]:leading-5 min-[681px]:text-mw-text-3">
            <span className="font-semibold text-white/80 min-[681px]:font-bold min-[681px]:text-mw-text-1">
              {firstSeat?.name ?? "The top seat"}
            </span>{" "}
            plays first, then it passes {direction === 1 ? "down" : "up"} this
            list:{" "}
            <span className="text-white/78 min-[681px]:text-mw-text-2">
              {turnOrder.map((candidate) => candidate.name).join(" → ")}
            </span>{" "}
            → back to {firstSeat?.name ?? "the top"}.
          </p>
        </div>

        <Button
          type="button"
          onClick={onStart}
          className="mt-5 h-11 w-full rounded-xl bg-white text-sm font-semibold text-neutral-950 hover:bg-white/86 mweb:h-(--mw-pill-height) mweb:rounded-full mweb:bg-mw-primary mweb:text-[16px] mweb:text-mw-on-primary min-[681px]:mt-6 min-[681px]:h-(--mw-pill-height) min-[681px]:cursor-pointer min-[681px]:rounded-full min-[681px]:bg-mw-primary min-[681px]:text-[17px] min-[681px]:font-[800] min-[681px]:text-mw-on-primary min-[681px]:hover:bg-mw-primary-hover"
        >
          <Play className="mr-1.5 size-4" strokeWidth={2.2} />
          Start next match
        </Button>
      </section>
    </div>,
    document.body
  )
}

const CHAT_COLLAPSED_STORAGE_KEY = "uno:chat-collapsed"
/** Row pitch in the seating editor, including the gap between rows. */
const SEAT_ROW_HEIGHT_PX = 46

function readStoredChatCollapsed(): boolean {
  if (typeof window === "undefined") return false
  try {
    return window.localStorage.getItem(CHAT_COLLAPSED_STORAGE_KEY) === "1"
  } catch {
    return false
  }
}

function writeStoredChatCollapsed(collapsed: boolean) {
  if (typeof window === "undefined") return
  try {
    window.localStorage.setItem(
      CHAT_COLLAPSED_STORAGE_KEY,
      collapsed ? "1" : "0"
    )
  } catch {
    // A blocked storage quota should not stop the panel from collapsing.
  }
}

/**
 * The last move at the table, in the empty space beside the room title. Only
 * ever one line: a growing list would push the header around as the match
 * runs, and the table already has its own history in chat.
 */
function MatchEventFeed({
  room,
  selfPlayerId,
}: {
  room: RoomSnapshot
  selfPlayerId: string
}) {
  const events = room.game?.events ?? []
  const latest = events[events.length - 1] ?? null
  const isSelf = Boolean(
    latest &&
    (latest.playerId === selfPlayerId || latest.targetPlayerId === selfPlayerId)
  )

  return (
    // The row keeps its height whether or not there is a move to show, so the
    // header never shifts.
    <div
      className="pointer-events-none hidden h-7 min-w-0 flex-1 items-center justify-start gap-2 pr-4 lg:flex"
      aria-live="polite"
      aria-label="Last move"
    >
      {latest && (
        <>
          <LastMoveAvatar room={room} playerId={latest.playerId} />
          <p
            key={latest.id}
            className={
              "min-w-0 truncate text-[13px] font-medium " +
              (isSelf ? "text-amber-50" : "text-white/88")
            }
            title={latest.message}
          >
            {latest.message}
          </p>
        </>
      )}
    </div>
  )
}

/** Whose move it was reads faster from the face than from the name. */
function LastMoveAvatar({
  room,
  playerId,
  size = "size-6",
}: {
  room: RoomSnapshot
  playerId?: string
  size?: string
}) {
  const actor = room.players.find((candidate) => candidate.id === playerId)
  if (!actor) return null

  const avatarUrls = avatarsByPlayerId(room.code, room.players)
  return (
    <span
      className={
        "grid shrink-0 place-items-center overflow-hidden rounded-full border border-white/12 bg-white/[0.06] " +
        size
      }
    >
      <PlayerAvatar
        name={actor.name}
        src={avatarUrls.get(actor.id) ?? PLAYER_AVATARS[0]!}
        className="size-full rounded-full object-cover"
        initialsClassName="text-[9px]"
      />
    </span>
  )
}

function SupportDecisionPills({
  stagedPlay,
  room,
}: {
  stagedPlay: NonNullable<NonNullable<RoomSnapshot["game"]>["stagedPlay"]>
  room: RoomSnapshot
}) {
  const choices = [
    stagedPlay.chosenColor ? `Color: ${stagedPlay.chosenColor}` : null,
    stagedPlay.swapWithPlayerId
      ? `Swap: ${getPlayerName(room, stagedPlay.swapWithPlayerId)}`
      : null,
    stagedPlay.rotateHands ? "Cycle hands" : null,
    stagedPlay.declaredUno ? "Calling UNO" : null,
  ].filter((choice): choice is string => Boolean(choice))
  if (choices.length === 0) return null
  return (
    <div className="mt-1 flex shrink-0 gap-1 overflow-x-auto">
      {choices.map((choice) => (
        <span
          key={choice}
          className="shrink-0 rounded-full border border-cyan-200/15 bg-cyan-300/[0.08] px-2 py-1 text-[10px] font-medium text-cyan-50/76"
        >
          {choice}
        </span>
      ))}
    </div>
  )
}

/**
 * What the hand tray becomes once the match is over.
 *
 * The same three slides every match, so the numbers mean something across a
 * night of play rather than being a novelty per round: where everyone
 * finished, how each player actually spent the match, and the handful of
 * moments that decided it. Swipeable because a phone cannot show all three at
 * once, and paging beats squeezing.
 */
function MatchRecapPanel({
  recap,
  players,
  selfPlayerId,
  compact = false,
}: {
  recap: NonNullable<NonNullable<RoomSnapshot["game"]>["matchRecap"]>
  players: Array<Player>
  selfPlayerId: string
  compact?: boolean
}) {
  const [slide, setSlide] = useState(0)
  const swipeStartRef = useRef<{ x: number; y: number } | null>(null)

  const nameFor = (playerId: string) =>
    players.find((candidate) => candidate.id === playerId)?.name ?? "Player"
  // Desktop rows show the 3D face; a player who left keeps a stable one.
  const playerFor = (playerId: string) =>
    players.find((candidate) => candidate.id === playerId) ?? {
      id: playerId,
      name: nameFor(playerId),
    }

  const slides = [
    "Podium",
    "Cards handled",
    "Turning points",
    "Awards",
    "Speed",
  ]
  const safeSlide = Math.min(slide, slides.length - 1)

  const durationMs = recap.finishedAt
    ? new Date(recap.finishedAt).getTime() - new Date(recap.startedAt).getTime()
    : 0
  const durationLabel =
    durationMs > 0 ? `${Math.max(1, Math.round(durationMs / 60000))} min` : "—"

  // One shared scale keeps the bars comparable between players.
  const busiest = Math.max(
    1,
    ...recap.players.map((stats) => stats.cardsPlayed + stats.cardsDrawn)
  )

  const timedPlayers = recap.players.filter((stats) => stats.timedTurns > 0)
  const averageTurnMs = (stats: (typeof recap.players)[number]) =>
    stats.timedTurns > 0 ? stats.totalTurnMs / stats.timedTurns : 0
  // Fastest total time on the clock wins the speed board.
  const speedBoard = [...timedPlayers].sort(
    (a, b) => a.totalTurnMs - b.totalTurnMs
  )
  const ponderer = [...timedPlayers].sort(
    (a, b) => averageTurnMs(b) - averageTurnMs(a)
  )[0]

  const mostDrawDealt = [...recap.players].sort(
    (a, b) => b.drawCardsDealt - a.drawCardsDealt
  )[0]
  const mostPunished = [...recap.players].sort(
    (a, b) => b.penaltyCardsTaken - a.penaltyCardsTaken
  )[0]
  const bestCatcher = [...recap.players].sort(
    (a, b) => b.unoCatches - a.unoCatches
  )[0]
  const biggestHand = [...recap.players].sort(
    (a, b) => b.peakHandSize - a.peakHandSize
  )[0]

  // Named titles rather than raw numbers — the bit people screenshot. Only
  // awards that actually happened are shown, so a quiet match stays honest.
  const topBy = (pick: (stats: (typeof recap.players)[number]) => number) => {
    const best = [...recap.players].sort((a, b) => pick(b) - pick(a))[0]
    return best && pick(best) > 0 ? { stats: best, value: pick(best) } : null
  }

  const awards = (
    [
      {
        key: "engine",
        emoji: "🚀",
        title: "Main character",
        blurb: "played the most",
        top: topBy((stats) => stats.cardsPlayed),
      },
      {
        key: "hoarder",
        emoji: "🗄️",
        title: "Collector",
        blurb: "drew the most",
        top: topBy((stats) => stats.cardsDrawn),
      },
      {
        key: "villain",
        emoji: "😈",
        title: "Public enemy",
        blurb: "dealt the most draw",
        top: topBy((stats) => stats.drawCardsDealt),
      },
      {
        key: "sheriff",
        emoji: "🚨",
        title: "Sheriff",
        blurb: "caught the most UNOs",
        top: topBy((stats) => stats.unoCatches),
      },
      {
        key: "butterfingers",
        emoji: "🫠",
        title: "Butterfingers",
        blurb: "caught out the most",
        top: topBy((stats) => stats.timesCaught),
      },
      {
        key: "wildcard",
        emoji: "🌈",
        title: "Wildcard",
        blurb: "most wilds played",
        top: topBy((stats) => stats.wildsPlayed),
      },
      {
        key: "trafficcop",
        emoji: "🛑",
        title: "Traffic cop",
        blurb: "most skips and reverses",
        top: topBy((stats) => stats.skipsPlayed + stats.reversesPlayed),
      },
      {
        key: "loudmouth",
        emoji: "📣",
        title: "Loudmouth",
        blurb: "called UNO the most",
        top: topBy((stats) => stats.unosCalled),
      },
    ] as const
  )
    .filter((award) => award.top !== null)
    .map((award) => ({
      title: award.title,
      emoji: award.emoji,
      blurb: award.blurb,
      playerId: (award.top as NonNullable<typeof award.top>).stats.playerId,
    }))

  function changeSlide(delta: number) {
    setSlide((current) =>
      Math.max(0, Math.min(slides.length - 1, current + delta))
    )
  }

  return (
    <div
      className={
        (compact ? "mt-1 p-2" : "mt-2 p-3") +
        " uno-scrollbar min-h-0 flex-1 overflow-y-auto overscroll-contain rounded-xl border border-white/10 bg-black/28 mweb:mt-0 mweb:flex mweb:flex-col mweb:rounded-mw-lg mweb:border-0 mweb:bg-mw-surface-1 mweb:px-4 mweb:pt-3 mweb:pb-3 mweb:ring-1 mweb:ring-mw-hairline min-[681px]:mt-0 min-[681px]:flex min-[681px]:flex-col min-[681px]:rounded-mw-lg min-[681px]:border-0 min-[681px]:bg-mw-surface-1 min-[681px]:px-5 min-[681px]:pt-4 min-[681px]:pb-4 min-[681px]:font-mw min-[681px]:text-mw-text-1 min-[681px]:ring-1 min-[681px]:ring-mw-hairline"
      }
      onPointerDown={(event) => {
        swipeStartRef.current = { x: event.clientX, y: event.clientY }
      }}
      onPointerUp={(event) => {
        const start = swipeStartRef.current
        swipeStartRef.current = null
        if (!start) return
        const dx = event.clientX - start.x
        if (
          Math.abs(dx) < 48 ||
          Math.abs(dx) <= Math.abs(event.clientY - start.y)
        ) {
          return
        }
        changeSlide(dx < 0 ? 1 : -1)
      }}
    >
      <div className="flex items-center justify-between gap-2">
        <p className="text-[10px] font-semibold tracking-[0.14em] text-amber-50/64 uppercase mweb:text-[15px] mweb:font-semibold mweb:tracking-[-0.01em] mweb:text-mw-text-1 mweb:normal-case min-[681px]:text-[17px] min-[681px]:font-[800] min-[681px]:tracking-[-0.01em] min-[681px]:text-mw-text-1 min-[681px]:normal-case">
          {slides[safeSlide]}
        </p>
        <div className="flex items-center gap-2 min-[681px]:gap-4">
          <span className="text-[10px] text-white/38 tabular-nums mweb:text-[12px] mweb:text-mw-text-3 min-[681px]:text-[13px] min-[681px]:font-medium min-[681px]:text-mw-text-3">
            {durationLabel} · {recap.totalCardsPlayed} played
          </span>
          <div className="flex items-center gap-1">
            {slides.map((label, index) => (
              <button
                key={label}
                type="button"
                aria-label={`Show ${label}`}
                onClick={() => setSlide(index)}
                className={
                  "h-1 rounded-full transition-[width,background-color] min-[681px]:h-1.5 min-[681px]:cursor-pointer " +
                  (index === safeSlide
                    ? "w-4 bg-white/75 min-[681px]:w-5 min-[681px]:bg-mw-text-1"
                    : "w-1.5 bg-white/25 min-[681px]:bg-mw-text-4 min-[681px]:hover:bg-mw-text-3")
                }
              />
            ))}
          </div>
        </div>
      </div>

      <div className="mt-1.5 mweb:mt-2 mweb:min-h-0 mweb:flex-1 min-[681px]:mt-3 min-[681px]:min-h-0 min-[681px]:flex-1">
        {safeSlide === 0 && (
          <ol className="space-y-1">
            {recap.players.map((stats) => (
              <li
                key={stats.playerId}
                className={
                  "flex items-center gap-2 rounded-lg px-2 py-1 text-[11px] mweb:min-h-9 mweb:rounded-mw-sm mweb:text-[14px] min-[681px]:min-h-11 min-[681px]:gap-3 min-[681px]:rounded-mw-sm min-[681px]:px-3 min-[681px]:py-1.5 min-[681px]:text-[15px] " +
                  (stats.playerId === selfPlayerId
                    ? "bg-white/[0.07] text-white/88 min-[681px]:bg-mw-surface-2 min-[681px]:text-mw-text-1"
                    : "text-white/70 min-[681px]:text-mw-text-2")
                }
              >
                <span className="w-5 shrink-0 text-center font-semibold text-white/45 tabular-nums min-[681px]:font-bold min-[681px]:text-mw-text-3">
                  {stats.finishPosition ?? "—"}
                </span>
                {placementCrownFor(stats.finishPosition) ? (
                  <PlacementCrown
                    placement={stats.finishPosition as number}
                    className="size-4 shrink-0 mweb:size-5 min-[681px]:size-5"
                  />
                ) : (
                  <span className="size-4 shrink-0 min-[681px]:size-5" />
                )}
                <PlayerFace
                  player={playerFor(stats.playerId)}
                  size={28}
                  className="hidden shrink-0 place-items-center min-[681px]:inline-grid"
                />
                <span className="min-w-0 flex-1 truncate font-medium min-[681px]:font-bold">
                  {nameFor(stats.playerId)}
                  {stats.playerId === selfPlayerId ? " · You" : ""}
                </span>
                <span className="shrink-0 text-white/45 tabular-nums min-[681px]:text-[14px] min-[681px]:text-mw-text-3">
                  {stats.cardsPlayed} played · {stats.cardsDrawn} drawn
                </span>
              </li>
            ))}
          </ol>
        )}

        {safeSlide === 1 && (
          <div className="space-y-1.5 min-[681px]:space-y-3">
            <p className="text-[10px] text-white/38 min-[681px]:text-[14px] min-[681px]:text-mw-text-3">
              How each player spent the match — cards they got rid of versus
              cards the table forced on them.
            </p>
            {recap.players.map((stats) => (
              <div key={stats.playerId} className="text-[11px] mweb:text-[13px] min-[681px]:text-[14px]">
                <div className="flex items-center justify-between gap-2">
                  <span className="min-w-0 truncate font-medium text-white/78 min-[681px]:flex min-[681px]:items-center min-[681px]:gap-2 min-[681px]:font-bold min-[681px]:text-mw-text-1">
                    <PlayerFace
                      player={playerFor(stats.playerId)}
                      size={24}
                      className="hidden shrink-0 place-items-center min-[681px]:inline-grid"
                    />
                    {nameFor(stats.playerId)}
                  </span>
                  <span className="flex shrink-0 items-center gap-2 tabular-nums min-[681px]:gap-3 min-[681px]:font-semibold">
                    <span className="text-emerald-300/80 min-[681px]:text-mw-green">
                      {stats.cardsPlayed} played
                    </span>
                    <span className="text-red-300/75 min-[681px]:text-mw-danger">
                      {stats.cardsDrawn} drawn
                    </span>
                  </span>
                </div>
                <div className="mt-0.5 flex h-1.5 overflow-hidden rounded-full bg-white/[0.06] min-[681px]:mt-1.5 min-[681px]:h-2 min-[681px]:bg-mw-surface-2">
                  <span
                    className="bg-emerald-400/70 min-[681px]:bg-mw-green"
                    style={{
                      width: `${(stats.cardsPlayed / busiest) * 100}%`,
                    }}
                  />
                  <span
                    className="bg-red-400/60 min-[681px]:bg-mw-red/80"
                    style={{
                      width: `${(stats.cardsDrawn / busiest) * 100}%`,
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        )}

        {safeSlide === 2 && (
          <div className="grid grid-cols-2 gap-1.5 text-[11px] mweb:gap-2 mweb:text-[13px] min-[681px]:grid-cols-4 min-[681px]:gap-2 min-[681px]:text-[15px]">
            <RecapStat
              label="Biggest stack"
              value={
                recap.biggestDrawStack > 0 ? `+${recap.biggestDrawStack}` : "—"
              }
            />
            <RecapStat
              label="Worst beating"
              value={
                mostPunished && mostPunished.penaltyCardsTaken > 0
                  ? `${nameFor(mostPunished.playerId)} · ${mostPunished.penaltyCardsTaken}`
                  : "Nobody"
              }
            />
            <RecapStat
              label="Most damage dealt"
              value={
                mostDrawDealt && mostDrawDealt.drawCardsDealt > 0
                  ? `${nameFor(mostDrawDealt.playerId)} · +${mostDrawDealt.drawCardsDealt}`
                  : "Nobody"
              }
            />
            <RecapStat
              label="UNO catches"
              value={
                bestCatcher && bestCatcher.unoCatches > 0
                  ? `${nameFor(bestCatcher.playerId)} · ${bestCatcher.unoCatches}`
                  : "None"
              }
            />
            <RecapStat
              label="Fattest hand"
              value={
                biggestHand
                  ? `${nameFor(biggestHand.playerId)} · ${biggestHand.peakHandSize}`
                  : "—"
              }
            />
            <RecapStat
              label="Chaos"
              value={`${recap.handsSwapped} swaps · ${recap.handsRotated} cycles`}
            />
            <RecapStat
              label="Slowest hand"
              value={
                ponderer
                  ? `${nameFor(ponderer.playerId)} · ${formatTurnSeconds(averageTurnMs(ponderer))}/turn`
                  : "—"
              }
            />
          </div>
        )}

        {safeSlide === 4 && (
          <div className="space-y-1">
            {speedBoard.length === 0 ? (
              <p className="py-3 text-center text-[11px] text-white/40 min-[681px]:py-8 min-[681px]:text-[15px] min-[681px]:text-mw-text-3">
                Nobody took a timed turn.
              </p>
            ) : (
              <>
                <p className="text-[10px] text-white/38 min-[681px]:pb-1 min-[681px]:text-[14px] min-[681px]:text-mw-text-3">
                  Total time on the clock across the match — fastest first.
                </p>
                {speedBoard.map((stats, index) => (
                  <div
                    key={stats.playerId}
                    className={
                      "flex items-center gap-2 rounded-lg px-2 py-1 text-[11px] mweb:min-h-9 mweb:rounded-mw-sm mweb:text-[14px] min-[681px]:min-h-11 min-[681px]:gap-3 min-[681px]:rounded-mw-sm min-[681px]:px-3 min-[681px]:py-1.5 min-[681px]:text-[15px] " +
                      (stats.playerId === selfPlayerId
                        ? "bg-white/[0.07] text-white/88 min-[681px]:bg-mw-surface-2 min-[681px]:text-mw-text-1"
                        : "text-white/72 min-[681px]:text-mw-text-2")
                    }
                  >
                    <span className="w-5 shrink-0 text-center font-semibold text-white/45 tabular-nums min-[681px]:font-bold min-[681px]:text-mw-text-3">
                      {index + 1}
                    </span>
                    <PlayerFace
                      player={playerFor(stats.playerId)}
                      size={28}
                      className="hidden shrink-0 place-items-center min-[681px]:inline-grid"
                    />
                    <span className="min-w-0 flex-1 truncate font-medium min-[681px]:font-bold">
                      {nameFor(stats.playerId)}
                      {stats.playerId === selfPlayerId ? " · You" : ""}
                    </span>
                    <span className="shrink-0 text-white/45 tabular-nums min-[681px]:text-[14px] min-[681px]:text-mw-text-3">
                      {formatTurnClock(stats.totalTurnMs)} ·{" "}
                      {formatTurnSeconds(averageTurnMs(stats))}/turn
                    </span>
                  </div>
                ))}
              </>
            )}
          </div>
        )}

        {safeSlide === 3 && (
          <div className="space-y-1 min-[681px]:grid min-[681px]:grid-cols-2 min-[681px]:gap-2 min-[681px]:space-y-0">
            {awards.length === 0 ? (
              <p className="py-3 text-center text-[11px] text-white/40 min-[681px]:py-8 min-[681px]:text-[15px] min-[681px]:text-mw-text-3">
                Nothing worth a medal this round.
              </p>
            ) : (
              awards.map((award) => (
                <div
                  key={award.title}
                  className="flex items-center gap-2 rounded-lg border border-white/8 bg-black/24 px-2 py-1.5 text-[11px] mweb:rounded-mw-sm mweb:border-0 mweb:bg-mw-surface-2 mweb:px-3 mweb:py-2 mweb:text-[13px] min-[681px]:min-h-12 min-[681px]:gap-3 min-[681px]:rounded-mw-sm min-[681px]:border-0 min-[681px]:bg-mw-surface-2 min-[681px]:px-4 min-[681px]:py-2.5 min-[681px]:text-[14px]"
                >
                  <span className="shrink-0 text-base leading-none min-[681px]:text-[20px]">
                    {award.emoji}
                  </span>
                  <span className="min-w-0 flex-1 min-[681px]:truncate">
                    <span className="font-semibold text-white/84 min-[681px]:font-bold min-[681px]:text-mw-text-1">
                      {award.title}
                    </span>
                    <span className="ml-1.5 text-white/40 min-[681px]:text-mw-text-3">{award.blurb}</span>
                  </span>
                  <span className="shrink-0 truncate font-medium text-amber-100/85 min-[681px]:flex min-[681px]:items-center min-[681px]:gap-1.5 min-[681px]:font-bold min-[681px]:text-mw-yellow">
                    <PlayerFace
                      player={playerFor(award.playerId)}
                      size={24}
                      className="hidden shrink-0 place-items-center min-[681px]:inline-grid"
                    />
                    {nameFor(award.playerId)}
                  </span>
                </div>
              ))
            )}
          </div>
        )}
      </div>

      {/* The dots are far too small to hit on a phone, so the slides get real
          buttons underneath. */}
      <div className="mt-2 flex items-center justify-between gap-2 mweb:mt-3 mweb:shrink-0 min-[681px]:mt-3 min-[681px]:shrink-0">
        <button
          type="button"
          onClick={() => changeSlide(-1)}
          disabled={safeSlide === 0}
          className="h-8 flex-1 rounded-lg border border-white/10 bg-white/[0.05] text-xs font-medium text-white/72 transition-colors hover:bg-white/[0.09] disabled:cursor-not-allowed disabled:opacity-30 mweb:h-11 mweb:rounded-full mweb:border-0 mweb:bg-mw-surface-2 mweb:text-[14px] mweb:font-semibold mweb:text-mw-text-1 mweb:active:bg-mw-surface-3 min-[681px]:h-11 min-[681px]:max-w-40 min-[681px]:cursor-pointer min-[681px]:rounded-full min-[681px]:border-0 min-[681px]:bg-mw-surface-2 min-[681px]:text-[15px] min-[681px]:font-[800] min-[681px]:text-mw-text-1 min-[681px]:hover:bg-mw-surface-3 min-[681px]:active:bg-mw-surface-3 min-[681px]:disabled:opacity-35"
        >
          ‹ Back
        </button>
        <span className="shrink-0 text-[10px] text-white/38 tabular-nums mweb:w-10 mweb:text-center mweb:text-[12px] mweb:text-mw-text-3 min-[681px]:w-12 min-[681px]:text-center min-[681px]:text-[13px] min-[681px]:font-semibold min-[681px]:text-mw-text-3">
          {safeSlide + 1}/{slides.length}
        </span>
        <button
          type="button"
          onClick={() => changeSlide(1)}
          disabled={safeSlide === slides.length - 1}
          className="h-8 flex-1 rounded-lg border border-white/10 bg-white/[0.05] text-xs font-medium text-white/72 transition-colors hover:bg-white/[0.09] disabled:cursor-not-allowed disabled:opacity-30 mweb:h-11 mweb:rounded-full mweb:border-0 mweb:bg-mw-surface-2 mweb:text-[14px] mweb:font-semibold mweb:text-mw-text-1 mweb:active:bg-mw-surface-3 min-[681px]:h-11 min-[681px]:max-w-40 min-[681px]:cursor-pointer min-[681px]:rounded-full min-[681px]:border-0 min-[681px]:bg-mw-surface-2 min-[681px]:text-[15px] min-[681px]:font-[800] min-[681px]:text-mw-text-1 min-[681px]:hover:bg-mw-surface-3 min-[681px]:active:bg-mw-surface-3 min-[681px]:disabled:opacity-35"
        >
          Next ›
        </button>
      </div>
    </div>
  )
}

/** m:ss for a whole match's worth of thinking. */
function formatTurnClock(totalMs: number) {
  const totalSeconds = Math.round(totalMs / 1000)
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  return minutes > 0
    ? `${minutes}m ${String(seconds).padStart(2, "0")}s`
    : `${seconds}s`
}

/** Seconds with one decimal, for a per-turn average. */
function formatTurnSeconds(averageMs: number) {
  return `${(averageMs / 1000).toFixed(1)}s`
}

function RecapStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-white/8 bg-black/24 px-2 py-1.5 mweb:rounded-mw-sm mweb:border-0 mweb:bg-mw-surface-2 mweb:px-3 mweb:py-2 min-[681px]:rounded-mw-sm min-[681px]:border-0 min-[681px]:bg-mw-surface-2 min-[681px]:px-4 min-[681px]:py-3">
      <p className="text-[9px] tracking-wide text-white/38 uppercase mweb:text-[11px] mweb:tracking-normal mweb:text-mw-text-3 mweb:normal-case min-[681px]:text-[13px] min-[681px]:font-medium min-[681px]:tracking-normal min-[681px]:text-mw-text-3 min-[681px]:normal-case">
        {label}
      </p>
      <p className="mt-0.5 truncate font-medium text-white/82 min-[681px]:mt-1 min-[681px]:font-bold min-[681px]:text-mw-text-1">{value}</p>
    </div>
  )
}

function deckDrawFlightFromEvent(event: GameEvent): DeckDrawFlightState | null {
  if (!event.playerId) return null
  if (event.type === "draw-penalty") {
    return {
      id: `${event.id}:draw-flight`,
      eventId: event.id,
      targetPlayerId: event.playerId,
      cardCount: Math.max(1, event.cardCount ?? event.cards?.length ?? 1),
    }
  }

  if (event.type === "card-drawn" && event.drawKind === "single") {
    return {
      id: `${event.id}:draw-flight`,
      eventId: event.id,
      targetPlayerId: event.playerId,
      cardCount: Math.max(1, event.cardCount ?? event.cards?.length ?? 1),
    }
  }

  return null
}

function MobileChatSheet({
  socket,
  room,
  messages,
  squadMessages = [],
  squadPlayerId = null,
  players = [],
  squadMemberIds = [],
  selfPlayerId,
  error,
  onSendMessage,
  onStartVoteKick,
  onCastVoteKick,
  onKickSupporter,
  sheet,
  voice,
  side,
}: {
  socket?: GameSocket | null
  room: RoomSnapshot | null
  messages: Array<ChatMessage>
  squadMessages?: Array<ChatMessage>
  squadPlayerId?: string | null
  players?: Array<Player>
  squadMemberIds?: Array<string>
  selfPlayerId: string
  error: string | null
  onSendMessage: (input: SendChatMessageInput) => void | Promise<boolean>
  onStartVoteKick?: (targetPlayerId: string) => void
  onCastVoteKick?: (voteKickId: string, choice: VoteKickChoice) => void
  onKickSupporter?: (supporterPlayerId: string) => void
  /**
   * Mobile web: render as the shared Chat · Voice · Music sheet, opened and
   * tabbed from outside (the table's top bar). Without it, the old trigger
   * button and full-height chat sheet.
   */
  sheet?: ChatSheetControl
  /** Needed with `sheet` for the Voice tab. */
  voice?: RoomVoiceController
  /**
   * Desktop: the same Chat · Voice · Music, as the side column instead of a
   * sheet. `sheet.open` then means "not folded away".
   */
  side?: {
    collapsed: boolean
    onCollapsedChange: (collapsed: boolean) => void
    floating?: boolean
    className?: string
  }
}) {
  const publicChat = usePublicChatControls(
    socket,
    room?.code ?? "",
    players,
    selfPlayerId
  )
  const [localOpen, setOpen] = useState(false)
  const open = sheet ? false : localOpen
  const sheetReading = Boolean(sheet?.open && sheet.tab === "chat")
  const haptic = useWebHaptics()
  const {
    replyToMessageId,
    setReplyToMessageId,
    sending,
    applyMention,
    changeText,
    channel,
    channelMessages,
    markChannelRead,
    mentionablePlayers,
    publicMention,
    send,
    sendText,
    setChannel,
    setTray,
    squadMention,
    text,
    tray,
    unreadMessageCount,
  } = useChannelChat({
    messages,
    squadMessages,
    squadPlayerId,
    players,
    squadMemberIds,
    selfPlayerId,
    isReading: sheet ? sheetReading : open,
    onBeforeSend: () => haptic.trigger("light"),
    onSendMessage,
    onTyping: publicChat.onTyping,
    onComposeEnd: publicChat.endCompose,
  })

  function openChat() {
    setOpen(true)
    markChannelRead()
  }

  const onUnreadChange = sheet?.onUnreadChange
  useEffect(() => {
    onUnreadChange?.(unreadMessageCount)
  }, [unreadMessageCount, onUnreadChange])

  useEffect(() => {
    if (sheet && !sheetReading) publicChat.onTyping(false)
  }, [Boolean(sheet), sheetReading])

  if (sheet && (voice || side)) {
    const avatarUrls = avatarsByPlayerId(room?.code ?? "", players)
    const sendQuick = (input: SendChatMessageInput) => {
      haptic.trigger("light")
      void onSendMessage(
        channel === "squad" && squadPlayerId
          ? { ...input, channel: "squad" }
          : input
      )
    }
    const chat = (
      <>
        {squadPlayerId && (
          <div className="flex shrink-0 flex-col gap-3 pb-2">
            <ChatChannelSwitch
              channel={channel}
              publicMention={publicMention}
              squadMention={squadMention}
              onChange={(nextChannel) => {
                setChannel(nextChannel)
                markChannelRead(nextChannel)
              }}
            />
            {channel === "squad" && (
              <SquadRosterPanel
                players={players}
                squadPlayerId={squadPlayerId}
                squadMemberIds={squadMemberIds}
                selfPlayerId={selfPlayerId}
                onKickSupporter={onKickSupporter}
              />
            )}
          </div>
        )}
        <ChatMessageList
          messages={channelMessages}
          onReply={channel === "public" ? setReplyToMessageId : undefined}
          onReact={channel === "public" ? publicChat.react : undefined}
          selfPlayerId={selfPlayerId}
          players={players}
          roomCode={room?.code ?? ""}
          onVoteKick={onCastVoteKick}
          emptyState={<ChatEmptyState />}
          renderAvatar={(message) => {
            if (message.kind === "bot") return null
            const author = players.find(
              (candidate) => candidate.id === message.playerId
            )
            return (
              <PlayerFace
                player={author ?? { name: message.playerName }}
                size={32}
                alt=""
                fallbackSrc={avatarUrls.get(message.playerId)}
                className="mt-5"
              />
            )
          }}
          className="min-h-0 flex-1 pt-1 pb-3"
        />
        <RoomErrorBanner
          message={error}
          className="mb-2 shrink-0 rounded-mw-md bg-mw-red-tint px-3 py-2 text-[13px] text-mw-text-1"
        />
      </>
    )
    const chatFooter = (
      <div className="flex flex-col gap-2">
        {channel === "public" && replyToMessageId && (
          <ReplyPreview
            message={messages.find(
              (message) => message.id === replyToMessageId
            )}
            unavailable={
              !messages.some((message) => message.id === replyToMessageId)
            }
            onCancel={() => setReplyToMessageId(null)}
          />
        )}
        {publicChat.error && (
          <p role="alert" className="text-[13px] text-mw-danger">
            {publicChat.error}
          </p>
        )}
        {channel === "public" && publicChat.typingNames.length > 0 && (
          <p
            role="status"
            className="text-[12px] text-mw-text-3 motion-safe:animate-pulse"
          >
            {publicChat.typingNames.join(", ")} typing…
          </p>
        )}
        <QuickEmojiRow
          emojis={CHAT_EMOJIS}
          disabled={sending}
          onSend={(emoji) => sendQuick({ kind: "emoji", body: emoji })}
        />
        <QuickPhraseRow
          phrases={CHAT_PRESETS}
          disabled={sending}
          onSend={(phrase) => sendQuick({ kind: "preset", body: phrase })}
        />
        <ChatComposer
          variant="mweb"
          sending={sending}
          text={text}
          tray={tray}
          roomCode={room?.code ?? ""}
          players={players}
          mentionablePlayers={mentionablePlayers}
          voteKickTargets={voteKickTargetsForRoom(room, selfPlayerId)}
          canStartVoteKick={
            channel === "public" &&
            Boolean(onStartVoteKick) &&
            canPlayerStartVoteKick(room, selfPlayerId)
          }
          onApplyMention={applyMention}
          onStartVoteKick={onStartVoteKick}
          onTextChange={changeText}
          onTrayChange={setTray}
          onSend={send}
          onSendText={sendText}
        />
      </div>
    )
    if (side) {
      return (
        <TableSidePanel
          tab={sheet.tab}
          onTabChange={sheet.onTabChange}
          collapsed={side.collapsed}
          onCollapsedChange={side.onCollapsedChange}
          floating={side.floating}
          className={side.className}
          chatUnread={unreadMessageCount}
          chatMentioned={publicMention || squadMention}
          voice={voice}
          players={players}
          selfPlayerId={selfPlayerId}
          fallbackAvatarFor={(playerId) => avatarUrls.get(playerId)}
          chat={chat}
          chatFooter={chatFooter}
        />
      )
    }
    if (!voice) return null
    return (
      <TableSheet
        open={sheet.open}
        onOpenChange={sheet.onOpenChange}
        tab={sheet.tab}
        onTabChange={sheet.onTabChange}
        chatUnread={unreadMessageCount}
        chatMentioned={publicMention || squadMention}
        voice={voice}
        players={players}
        selfPlayerId={selfPlayerId}
        fallbackAvatarFor={(playerId) => avatarUrls.get(playerId)}
        more={sheet.more}
        chat={chat}
        chatFooter={chatFooter}
      />
    )
  }

  useEffect(() => {
    if (!open) {
      publicChat.onTyping(false)
      return
    }
    if (typeof document === "undefined") return

    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = "hidden"

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false)
    }

    window.addEventListener("keydown", handleKeyDown)
    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener("keydown", handleKeyDown)
    }
  }, [open])

  return (
    <>
      <button
        type="button"
        onClick={openChat}
        className={TOOLBAR_BUTTON}
        aria-label={
          unreadMessageCount > 0
            ? `Open table chat, ${unreadMessageCount} unread message${unreadMessageCount === 1 ? "" : "s"}`
            : "Open table chat"
        }
      >
        <MessageCircle className="size-4" strokeWidth={1.9} />
        {unreadMessageCount > 0 && (
          <span className="absolute -top-1 -right-1 grid min-w-4 place-items-center rounded-full bg-white px-1 text-[9px] font-semibold text-neutral-950 tabular-nums shadow-[0_8px_20px_rgba(0,0,0,0.32)]">
            {Math.min(unreadMessageCount, 99)}
          </span>
        )}
      </button>

      {open &&
        typeof document !== "undefined" &&
        createPortal(
          <div className="fixed inset-0 z-[80] lg:hidden">
            <button
              type="button"
              className="absolute inset-0 bg-black/62 backdrop-blur-[2px]"
              aria-label="Close table chat"
              onClick={() => setOpen(false)}
            />
            <section
              role="dialog"
              aria-modal="true"
              aria-labelledby="mobile-chat-title"
              className="absolute inset-x-0 bottom-0 flex h-[82dvh] max-h-[92dvh] min-h-[min(560px,88dvh)] flex-col rounded-t-[1.35rem] border border-white/10 bg-[#090806] text-white shadow-[0_-28px_80px_rgba(0,0,0,0.58)] sm:h-[76dvh]"
            >
              <div className="flex shrink-0 items-center justify-between gap-3 border-b border-white/10 px-4 py-3">
                <div className="min-w-0">
                  <h2
                    id="mobile-chat-title"
                    className="text-base font-semibold text-white"
                  >
                    Match chat
                  </h2>
                  <p className="mt-0.5 text-xs text-white/45">
                    Text, emoji, GIFs, and quick lines.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="grid size-9 shrink-0 place-items-center rounded-full border border-white/10 bg-white/[0.055] text-white/66 transition-[background-color,border-color,color,scale] duration-200 active:scale-[0.96]"
                  aria-label="Close table chat"
                >
                  <X className="size-4" strokeWidth={1.9} />
                </button>
              </div>

              <div className="px-4 pt-2">
                <ChatChannelTabs
                  channel={channel}
                  squadAvailable={Boolean(squadPlayerId)}
                  publicMention={publicMention}
                  squadMention={squadMention}
                  onChange={(nextChannel) => {
                    setChannel(nextChannel)
                    markChannelRead(nextChannel)
                  }}
                />
              </div>

              {channel === "squad" && squadPlayerId && (
                <div className="px-4">
                  <SquadRosterPanel
                    players={players}
                    squadPlayerId={squadPlayerId}
                    squadMemberIds={squadMemberIds}
                    selfPlayerId={selfPlayerId}
                    onKickSupporter={onKickSupporter}
                  />
                </div>
              )}

              <ChatMessageList
                messages={channelMessages}
                onReply={channel === "public" ? setReplyToMessageId : undefined}
                onReact={channel === "public" ? publicChat.react : undefined}
                selfPlayerId={selfPlayerId}
                players={players}
                roomCode={room?.code ?? ""}
                onVoteKick={onCastVoteKick}
                emptyVariant="sheet"
                className="flex-1 px-4 py-3"
              />

              <RoomErrorBanner
                message={error}
                className="mx-4 mb-2 rounded-lg border border-red-400/20 bg-red-500/10 px-3 py-2 text-xs text-red-100"
              />

              <div className="shrink-0 border-t border-white/10 p-3 pb-[calc(env(safe-area-inset-bottom)+0.75rem)]">
                {channel === "public" && replyToMessageId && (
                  <ReplyPreview
                    message={messages.find(
                      (message) => message.id === replyToMessageId
                    )}
                    unavailable={
                      !messages.some(
                        (message) => message.id === replyToMessageId
                      )
                    }
                    onCancel={() => setReplyToMessageId(null)}
                  />
                )}
                {publicChat.error && (
                  <p role="alert" className="text-xs text-red-200">
                    {publicChat.error}
                  </p>
                )}
                {channel === "public" && publicChat.typingNames.length > 0 && (
                  <p
                    role="status"
                    className="animate-pulse text-xs text-white/60 motion-reduce:animate-none"
                  >
                    {publicChat.typingNames.join(", ")} typing…
                  </p>
                )}
                <ChatComposer
                  sending={sending}
                  text={text}
                  tray={tray}
                  comfortable
                  roomCode={room?.code ?? ""}
                  players={players}
                  mentionablePlayers={mentionablePlayers}
                  voteKickTargets={voteKickTargetsForRoom(room, selfPlayerId)}
                  canStartVoteKick={
                    channel === "public" &&
                    Boolean(onStartVoteKick) &&
                    canPlayerStartVoteKick(room, selfPlayerId)
                  }
                  onApplyMention={applyMention}
                  onStartVoteKick={onStartVoteKick}
                  onTextChange={changeText}
                  onTrayChange={setTray}
                  onSend={send}
                  onSendText={sendText}
                />
              </div>
            </section>
          </div>,
          document.body
        )}
    </>
  )
}

/**
 * Desktop: Chat · Voice · Music as a side column (the phone's table sheet,
 * laid out as a panel). Owns its tab and fold state unless they are passed
 * in. Shared by the desktop table and the desktop lobby.
 */
function DesktopChatColumn({
  tab: controlledTab,
  onTabChange,
  collapsed: controlledCollapsed,
  onCollapsedChange,
  floating = false,
  className = "flex-1",
  ...chat
}: Omit<Parameters<typeof MobileChatSheet>[0], "sheet" | "side"> & {
  tab?: TableSheetTab
  onTabChange?: (tab: TableSheetTab) => void
  collapsed?: boolean
  onCollapsedChange?: (collapsed: boolean) => void
  floating?: boolean
  className?: string
}) {
  const [localTab, setLocalTab] = useState<TableSheetTab>("chat")
  const [localCollapsed, setLocalCollapsed] = useState(false)
  const tab = controlledTab ?? localTab
  const collapsed = controlledCollapsed ?? localCollapsed
  const setTab = onTabChange ?? setLocalTab
  const setCollapsed = onCollapsedChange ?? setLocalCollapsed
  return (
    <MobileChatSheet
      {...chat}
      sheet={{
        open: !collapsed,
        onOpenChange: (open) => setCollapsed(!open),
        tab,
        onTabChange: setTab,
        more: null,
        onUnreadChange: () => {},
      }}
      side={{
        collapsed,
        onCollapsedChange: setCollapsed,
        floating,
        className,
      }}
    />
  )
}

function SquadRosterPanel({
  players,
  squadPlayerId,
  squadMemberIds,
  selfPlayerId,
  onKickSupporter,
}: {
  players: Array<Player>
  squadPlayerId: string
  squadMemberIds: Array<string>
  selfPlayerId: string
  onKickSupporter?: (supporterPlayerId: string) => void
}) {
  const members = squadMemberIds
    .map((memberId) => players.find((candidate) => candidate.id === memberId))
    .filter((member): member is Player => Boolean(member))
  if (members.length === 0) return null

  const canKick = selfPlayerId === squadPlayerId && Boolean(onKickSupporter)

  return (
    <div className="mt-2 shrink-0 border-b border-white/10 pb-2">
      <p className="px-1 text-[10px] font-semibold tracking-wide text-white/50 uppercase">
        Your squad
      </p>
      <div className="mt-1.5 flex flex-wrap gap-1 px-1">
        {members.map((member) => {
          const isSupported = member.id === squadPlayerId
          const isSelf = member.id === selfPlayerId
          return (
            <span
              key={member.id}
              className="flex items-center gap-1.5 rounded-full border border-white/10 bg-black/30 px-2 py-1 text-[11px] text-white/72"
            >
              <span className="inline-flex max-w-28 items-center gap-1 truncate">
                {!isSupported && (
                  <Eye
                    className="size-3 shrink-0 text-white/55"
                    strokeWidth={2.2}
                  />
                )}
                <span className="truncate">
                  {member.name}
                  {isSelf ? " · you" : ""}
                </span>
              </span>
              {canKick && !isSupported && (
                <button
                  type="button"
                  onClick={() => onKickSupporter?.(member.id)}
                  title={`Kick ${member.name}`}
                  className="rounded-full border border-white/10 bg-white/[0.05] px-1.5 py-px text-[10px] font-semibold text-white/55 hover:border-red-300/30 hover:bg-red-400/10 hover:text-red-100"
                >
                  Kick
                </button>
              )}
            </span>
          )
        })}
      </div>
    </div>
  )
}

function ChatChannelTabs({
  channel,
  squadAvailable,
  publicMention,
  squadMention,
  onChange,
}: {
  channel: ChatChannel
  squadAvailable: boolean
  publicMention: boolean
  squadMention: boolean
  onChange: (channel: ChatChannel) => void
}) {
  return (
    <div className="mt-2 grid grid-cols-2 gap-1 rounded-xl border border-white/8 bg-black/22 p-1">
      {(["public", "squad"] as const).map((nextChannel) => {
        const disabled = nextChannel === "squad" && !squadAvailable
        const mentioned =
          nextChannel === "public" ? publicMention : squadMention
        return (
          <button
            key={nextChannel}
            type="button"
            disabled={disabled}
            onClick={() => onChange(nextChannel)}
            className={
              "relative h-8 rounded-lg text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-35 " +
              (channel === nextChannel
                ? "bg-white text-neutral-950"
                : "text-white/52 hover:bg-white/[0.06] hover:text-white/78")
            }
          >
            {nextChannel === "public" ? "Public" : "Squad"}
            {mentioned && (
              <span className="absolute top-1 right-2 grid size-4 place-items-center rounded-full bg-pink-500 text-[9px] text-white">
                @
              </span>
            )}
          </button>
        )
      })}
    </div>
  )
}

function ChatMessageList({
  onReply,
  onReact,
  messages,
  selfPlayerId,
  players,
  roomCode,
  onVoteKick,
  emptyVariant = "panel",
  emptyState: customEmptyState,
  renderAvatar,
  className,
}: {
  onReply?: (id: string) => void
  onReact?: (message: ChatMessage, emoji: string) => void
  messages: Array<ChatMessage>
  selfPlayerId: string
  players: Array<Player>
  roomCode: string
  onVoteKick?: (voteKickId: string, choice: VoteKickChoice) => void
  emptyVariant?: "panel" | "sheet"
  /** Replaces the built-in empty state (the mobile table sheet). */
  emptyState?: ReactNode
  /** A face beside each bubble (the mobile table sheet). */
  renderAvatar?: (message: ChatMessage, isSelf: boolean) => ReactNode
  className?: string
}) {
  const { listRef, onScroll, unread, latest, reveal } = useReadingScroll(
    messages.map((message) => message.id)
  )
  const messageNodes = useRef(new Map<string, HTMLDivElement>())
  const highlightTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined
  )
  const [highlighted, setHighlighted] = useState<string | null>(null)
  const [navigationNotice, setNavigationNotice] = useState("")
  useEffect(() => () => clearTimeout(highlightTimer.current), [])
  useEffect(() => {
    if (
      highlighted &&
      !messages.some((message) => message.id === highlighted)
    ) {
      clearTimeout(highlightTimer.current)
      setHighlighted(null)
    }
  }, [highlighted, messages])
  function goToMessage(id: string) {
    const node = messageNodes.current.get(id)
    if (!node || !reveal(node)) {
      setNavigationNotice("Original message is no longer available")
      return
    }
    setNavigationNotice("")
    clearTimeout(highlightTimer.current)
    setHighlighted(id)
    highlightTimer.current = setTimeout(() => setHighlighted(null), 2000)
  }
  const emptyState =
    emptyVariant === "sheet" ? (
      <div className="relative isolate flex min-h-[280px] flex-1 flex-col items-center justify-center overflow-hidden rounded-2xl border border-white/10 bg-[#0d0c0a] px-5 py-8 text-center shadow-[inset_0_1px_0_rgba(255,255,255,0.055),inset_0_0_0_1px_rgba(255,255,255,0.025)]">
        <div className="pointer-events-none absolute inset-x-5 top-0 h-px bg-white/14" />
        <div className="pointer-events-none absolute right-8 bottom-0 left-8 h-px bg-black/70" />
        <div className="relative grid size-14 place-items-center rounded-2xl border border-white/10 bg-white/[0.045] text-white/78 shadow-[0_16px_36px_rgba(0,0,0,0.3),inset_0_1px_0_rgba(255,255,255,0.08)]">
          <MessageCircle className="size-6" strokeWidth={1.8} />
          <span className="absolute -top-1 -right-1 grid size-5 place-items-center rounded-full border border-yellow-200/25 bg-yellow-200/12 text-yellow-100 shadow-[0_8px_18px_rgba(0,0,0,0.28)]">
            <Sparkles className="size-3" strokeWidth={2} />
          </span>
        </div>
        <p className="mt-4 text-base font-semibold tracking-[-0.01em] text-white/90">
          The table is quiet
        </p>
        <p className="mt-1 max-w-[15rem] text-sm leading-6 text-white/48">
          Send the first jab, emoji, or GIF before the next draw stack lands.
        </p>
        <div className="mt-5 flex flex-wrap justify-center gap-1.5">
          {["Preset", "Emoji", "GIF"].map((label) => (
            <span
              key={label}
              className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[11px] font-medium text-white/48"
            >
              {label}
            </span>
          ))}
        </div>
      </div>
    ) : (
      <div className="grid min-h-[116px] place-items-center rounded-xl bg-black/18 px-4 text-center shadow-[inset_0_0_0_1px_rgba(255,255,255,0.045)]">
        <div>
          <Sparkles
            className="mx-auto size-4 text-yellow-200/75"
            strokeWidth={1.9}
          />
          <p className="mt-2 text-sm font-medium text-white/76">
            No chatter yet
          </p>
          <p className="mt-1 text-xs leading-relaxed text-white/42">
            Type a message or open quick actions.
          </p>
        </div>
      </div>
    )

  return (
    <div className={"flex min-h-0 flex-col " + (className ?? "")}>
      <div
        ref={listRef}
        onScroll={onScroll}
        role="log"
        aria-label="Chat messages"
        className={
          "uno-scrollbar flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto"
        }
      >
        {messages.length === 0
          ? (customEmptyState ?? emptyState)
          : messages.map((message) => (
              <div
                key={message.id}
                ref={(node) => {
                  if (node) messageNodes.current.set(message.id, node)
                  else messageNodes.current.delete(message.id)
                }}
                data-chat-message={message.id}
                data-highlighted={highlighted === message.id || undefined}
                role="article"
                tabIndex={-1}
                aria-label={`Message from ${message.playerName}: ${message.kind === "gif" ? "GIF" : message.body.slice(0, 120)}`}
                className={`group/message min-w-0 rounded-xl p-1 transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-yellow-200 motion-reduce:transition-none ${highlighted === message.id ? "bg-yellow-200/15 outline-2 -outline-offset-2 outline-yellow-200/60" : ""}`}
              >
                <ChatMessageBubble
                  message={message}
                  isSelf={message.playerId === selfPlayerId}
                  selfPlayerId={selfPlayerId}
                  players={players}
                  roomCode={roomCode}
                  onVoteKick={onVoteKick}
                  avatar={renderAvatar?.(
                    message,
                    message.playerId === selfPlayerId
                  )}
                  replyPreview={
                    message.replyToMessageId ? (
                      <ReplyPreview
                        message={messages.find(
                          (parent) => parent.id === message.replyToMessageId
                        )}
                        unavailable={
                          !messages.some(
                            (parent) => parent.id === message.replyToMessageId
                          )
                        }
                        onNavigate={() =>
                          goToMessage(message.replyToMessageId!)
                        }
                        isSelf={message.playerId === selfPlayerId}
                      />
                    ) : undefined
                  }
                  actions={
                    message.channel === "public" && onReply && onReact ? (
                      <PublicMessageActions
                        message={message}
                        selfId={selfPlayerId}
                        onReply={onReply}
                        onReact={onReact}
                      />
                    ) : undefined
                  }
                />
                {message.channel === "public" && onReact && (
                  <PublicMessageReactions
                    message={message}
                    selfId={selfPlayerId}
                    players={players}
                    onReact={onReact}
                  />
                )}
              </div>
            ))}
      </div>
      <span role="status" className="sr-only">
        {navigationNotice}
      </span>
      {unread > 0 && (
        <button
          type="button"
          onClick={latest}
          className="mt-1 self-center rounded-full border border-yellow-200/30 bg-neutral-900 px-3 py-1 text-xs text-yellow-100"
        >
          {unread} new {unread === 1 ? "message" : "messages"} ↓
        </button>
      )}
    </div>
  )
}

function ChatComposer({
  sending = false,
  text,
  tray,
  roomCode = "",
  players = [],
  mentionablePlayers = [],
  voteKickTargets = [],
  canStartVoteKick = false,
  comfortable = false,
  variant = "default",
  onApplyMention,
  onStartVoteKick,
  onTextChange,
  onTrayChange,
  onSend,
  onSendText,
}: {
  sending?: boolean
  text: string
  tray: ChatTray | null
  roomCode?: string
  players?: Array<Player>
  mentionablePlayers?: Array<Player>
  voteKickTargets?: Array<VoteKickTarget>
  canStartVoteKick?: boolean
  comfortable?: boolean
  /** "mweb": the mobile table sheet's input pill with a round send button. */
  variant?: "default" | "mweb"
  onApplyMention?: (
    player: Player,
    range: { start: number; end: number }
  ) => number
  onStartVoteKick?: (targetPlayerId: string) => void
  onTextChange: (value: string) => void
  onTrayChange: (tray: ChatTray | null) => void
  onSend: (input: SendChatMessageInput) => void
  onSendText: () => void
}) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null)
  const [caret, setCaret] = useState(0)
  const [highlightIndex, setHighlightIndex] = useState(0)
  const [pendingCaret, setPendingCaret] = useState<number | null>(null)
  const [dismissedMentionStart, setDismissedMentionStart] = useState<
    number | null
  >(null)

  const activeMention = getActiveMention(text, caret)
  const mentionOpen =
    activeMention !== null && dismissedMentionStart !== activeMention.start
  const mentionMatches = mentionOpen
    ? filterMentionCandidates(mentionablePlayers, activeMention.query)
    : []
  const safeHighlight =
    mentionMatches.length === 0
      ? 0
      : Math.min(highlightIndex, mentionMatches.length - 1)
  const avatarUrls = avatarsByPlayerId(
    roomCode,
    players.length > 0 ? players : mentionablePlayers
  )

  useEffect(() => {
    setHighlightIndex(0)
  }, [activeMention?.start, activeMention?.query])

  useEffect(() => {
    if (mentionOpen && tray) onTrayChange(null)
  }, [mentionOpen, tray, onTrayChange])

  useEffect(() => {
    if (pendingCaret == null) return
    const node = textareaRef.current
    if (!node) return
    node.focus()
    node.setSelectionRange(pendingCaret, pendingCaret)
    setCaret(pendingCaret)
    setPendingCaret(null)
  }, [text, pendingCaret])

  function toggleTray(nextTray: ChatTray) {
    onTrayChange(tray === nextTray ? null : nextTray)
  }

  function sendQuick(input: SendChatMessageInput) {
    onSend(input)
    onTrayChange(null)
  }

  function syncCaretFromTextarea() {
    const node = textareaRef.current
    if (!node) return
    setCaret(node.selectionStart)
  }

  function selectMention(player: Player) {
    if (!activeMention || !onApplyMention) return
    const nextCaret = onApplyMention(player, {
      start: activeMention.start,
      end: activeMention.end,
    })
    setDismissedMentionStart(null)
    setPendingCaret(nextCaret)
  }

  function handleComposerKeyDown(
    event: ReactKeyboardEvent<HTMLTextAreaElement>
  ) {
    if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229)
      return
    if (mentionOpen && mentionMatches.length > 0) {
      if (event.key === "ArrowDown") {
        event.preventDefault()
        setHighlightIndex((current) => (current + 1) % mentionMatches.length)
        return
      }
      if (event.key === "ArrowUp") {
        event.preventDefault()
        setHighlightIndex(
          (current) =>
            (current - 1 + mentionMatches.length) % mentionMatches.length
        )
        return
      }
      if (event.key === "Enter" || event.key === "Tab") {
        event.preventDefault()
        const selected = mentionMatches[safeHighlight] ?? mentionMatches[0]
        selectMention(selected)
        return
      }
      if (event.key === "Escape") {
        event.preventDefault()
        setDismissedMentionStart(activeMention!.start)
        return
      }
    }
    if (
      event.key !== "Enter" ||
      event.shiftKey ||
      event.repeat ||
      event.ctrlKey ||
      event.altKey ||
      event.metaKey
    )
      return
    event.preventDefault()
    onSendText()
  }

  if (variant === "mweb") {
    const toolClass =
      "relative grid size-12 shrink-0 touch-manipulation place-items-center rounded-full outline-none transition-[background-color,color,transform] duration-(--mw-dur-fast) active:scale-[0.94] focus-visible:ring-2 focus-visible:ring-white/30 disabled:opacity-35 [&_svg]:size-5"
    return (
      <div className="flex shrink-0 flex-col gap-2">
        {mentionOpen ? (
          <MentionSuggestionList
            players={mentionMatches}
            avatarUrls={avatarUrls}
            highlightIndex={safeHighlight}
            query={activeMention.query}
            onHighlight={setHighlightIndex}
            onSelect={selectMention}
          />
        ) : tray === "voteKick" ? (
          <div className="rounded-mw-lg bg-mw-surface-2 p-3">
            <VoteKickTargetTray
              targets={voteKickTargets}
              roomCode={roomCode}
              onSelect={(targetPlayerId) => {
                onStartVoteKick?.(targetPlayerId)
                onTrayChange(null)
              }}
            />
          </div>
        ) : tray === "gifs" ? (
          <ChatQuickTray tray="gifs" comfortable onSend={sendQuick} />
        ) : null}

        <div className="flex items-end gap-2">
          <button
            type="button"
            onClick={() => toggleTray("gifs")}
            aria-label={tray === "gifs" ? "Hide GIFs" : "Show GIFs"}
            aria-pressed={tray === "gifs" && !mentionOpen}
            className={
              toolClass +
              (tray === "gifs" && !mentionOpen
                ? " bg-mw-selected text-mw-on-selected"
                : " bg-mw-surface-2 text-mw-text-2")
            }
          >
            <ImageIcon strokeWidth={2} />
          </button>
          <button
            type="button"
            onClick={() => toggleTray("voteKick")}
            disabled={!canStartVoteKick}
            aria-label={
              tray === "voteKick" ? "Hide kick vote" : "Start a kick vote"
            }
            aria-pressed={tray === "voteKick" && !mentionOpen}
            className={
              toolClass +
              (tray === "voteKick" && !mentionOpen
                ? " bg-mw-selected text-mw-on-selected"
                : " bg-mw-surface-2 text-mw-text-2")
            }
          >
            <SportShoe strokeWidth={2} />
          </button>
          <div className="flex min-h-12 min-w-0 flex-1 items-end rounded-[24px] bg-mw-surface-2 shadow-[0_0_0_1px_var(--mw-hairline)] transition-[box-shadow] duration-(--mw-dur-fast) focus-within:shadow-[0_0_0_1.5px_var(--mw-hairline-strong)]">
            <textarea
              ref={textareaRef}
              value={text}
              onChange={(event) => {
                onTextChange(event.target.value)
                setCaret(event.target.selectionStart)
                setDismissedMentionStart(null)
              }}
              onClick={syncCaretFromTextarea}
              onKeyUp={syncCaretFromTextarea}
              onSelect={syncCaretFromTextarea}
              onKeyDown={handleComposerKeyDown}
              data-chat-composer
              rows={1}
              maxLength={240}
              aria-label="Message"
              placeholder="Say something"
              enterKeyHint="send"
              className="max-h-24 min-h-12 min-w-0 flex-1 resize-none bg-transparent py-[13px] pr-1 pl-5 text-[16px] leading-[22px] text-mw-text-1 outline-none [field-sizing:content] placeholder:text-mw-text-4"
            />
            <button
              type="button"
              onClick={onSendText}
              disabled={sending || !text.trim()}
              aria-label={sending ? "Sending message" : "Send message"}
              aria-busy={sending}
              className="relative m-1 grid size-10 shrink-0 touch-manipulation place-items-center rounded-full bg-mw-primary text-mw-on-primary transition-[opacity,transform] duration-(--mw-dur-fast) before:absolute before:-inset-1 before:content-[''] active:scale-[0.92] disabled:bg-mw-surface-3 disabled:text-mw-text-4"
            >
              <ArrowUp className="size-[18px]" strokeWidth={2.4} />
            </button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div
      className={
        "shrink-0 bg-black/24 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.055)] " +
        (comfortable ? "rounded-2xl p-2" : "rounded-xl p-1.5")
      }
    >
      {mentionOpen ? (
        <MentionSuggestionList
          players={mentionMatches}
          avatarUrls={avatarUrls}
          highlightIndex={safeHighlight}
          query={activeMention.query}
          onHighlight={setHighlightIndex}
          onSelect={selectMention}
        />
      ) : tray === "voteKick" ? (
        <VoteKickTargetTray
          targets={voteKickTargets}
          roomCode={roomCode}
          onSelect={(targetPlayerId) => {
            onStartVoteKick?.(targetPlayerId)
            onTrayChange(null)
          }}
        />
      ) : tray ? (
        <ChatQuickTray
          tray={tray}
          comfortable={comfortable}
          onSend={sendQuick}
        />
      ) : null}

      <div className={mentionOpen || tray ? "mt-2" : ""}>
        <div
          className={
            (comfortable ? "mb-2" : "mb-1.5") + " flex items-center gap-1"
          }
        >
          <ChatToolButton
            active={tray === "presets" && !mentionOpen}
            label="Presets"
            icon={<Sparkles className="size-3" strokeWidth={1.9} />}
            onClick={() => toggleTray("presets")}
          />
          <ChatToolButton
            active={tray === "emoji" && !mentionOpen}
            label="Emoji"
            icon={<Smile className="size-3" strokeWidth={1.9} />}
            onClick={() => toggleTray("emoji")}
          />
          <ChatToolButton
            active={tray === "gifs" && !mentionOpen}
            label="GIFs"
            icon={<ImageIcon className="size-3" strokeWidth={1.9} />}
            onClick={() => toggleTray("gifs")}
          />
          <ChatToolButton
            active={tray === "voteKick" && !mentionOpen}
            disabled={!canStartVoteKick}
            label="Kick"
            showLabel
            icon={<SportShoe className="size-3" strokeWidth={1.9} />}
            onClick={() => toggleTray("voteKick")}
          />
        </div>

        <div className="flex items-end gap-1.5">
          <textarea
            ref={textareaRef}
            value={text}
            onChange={(event) => {
              onTextChange(event.target.value)
              setCaret(event.target.selectionStart)
              setDismissedMentionStart(null)
            }}
            onClick={syncCaretFromTextarea}
            onKeyUp={syncCaretFromTextarea}
            onSelect={syncCaretFromTextarea}
            onKeyDown={(event) => {
              if (
                event.nativeEvent.isComposing ||
                event.nativeEvent.keyCode === 229
              )
                return
              if (mentionOpen && mentionMatches.length > 0) {
                if (event.key === "ArrowDown") {
                  event.preventDefault()
                  setHighlightIndex(
                    (current) => (current + 1) % mentionMatches.length
                  )
                  return
                }
                if (event.key === "ArrowUp") {
                  event.preventDefault()
                  setHighlightIndex(
                    (current) =>
                      (current - 1 + mentionMatches.length) %
                      mentionMatches.length
                  )
                  return
                }
                if (event.key === "Enter" || event.key === "Tab") {
                  event.preventDefault()
                  const selected =
                    mentionMatches[safeHighlight] ?? mentionMatches[0]
                  selectMention(selected)
                  return
                }
                if (event.key === "Escape") {
                  event.preventDefault()
                  setDismissedMentionStart(activeMention.start)
                  return
                }
              }

              if (
                event.key !== "Enter" ||
                event.shiftKey ||
                event.nativeEvent.isComposing ||
                event.repeat ||
                event.ctrlKey ||
                event.altKey ||
                event.metaKey
              )
                return
              event.preventDefault()
              onSendText()
            }}
            data-chat-composer
            rows={comfortable ? 2 : 1}
            maxLength={240}
            placeholder={comfortable ? "Talk your trash..." : "Talk..."}
            enterKeyHint="send"
            className={
              "min-w-0 flex-1 resize-none rounded-lg border border-white/10 bg-neutral-950/74 text-white/84 transition-[border-color,background-color,box-shadow] duration-200 ease-[cubic-bezier(0.2,0,0,1)] outline-none placeholder:text-white/32 focus:border-white/24 focus:bg-neutral-950 focus:shadow-[0_0_0_3px_rgba(255,255,255,0.055)] " +
              (comfortable
                ? "min-h-12 px-3 py-2.5 text-base leading-6"
                : "min-h-9 px-2.5 py-2 text-sm leading-5")
            }
          />
          <button
            type="button"
            onClick={onSendText}
            disabled={sending || !text.trim()}
            className={
              "grid shrink-0 place-items-center rounded-lg bg-white text-neutral-950 shadow-[0_10px_24px_rgba(0,0,0,0.24)] transition-[background-color,opacity,scale] duration-200 ease-[cubic-bezier(0.2,0,0,1)] hover:bg-white/86 active:scale-[0.96] disabled:cursor-not-allowed disabled:opacity-40 " +
              (comfortable ? "size-12" : "size-9")
            }
            aria-label={sending ? "Sending message" : "Send message"}
            aria-busy={sending}
          >
            <SendHorizontal
              className={comfortable ? "size-4" : "size-3.5"}
              strokeWidth={2.2}
            />
          </button>
        </div>
      </div>
    </div>
  )
}

function MentionSuggestionList({
  players,
  avatarUrls,
  highlightIndex,
  query,
  onHighlight,
  onSelect,
}: {
  players: Array<Player>
  avatarUrls: Map<string, string>
  highlightIndex: number
  query: string
  onHighlight: (index: number) => void
  onSelect: (player: Player) => void
}) {
  if (players.length === 0) {
    return (
      <div className="rounded-lg border border-white/8 bg-white/[0.035] px-3 py-3 text-center text-xs text-white/48">
        {query ? `No one matches “${query}”` : "No one to mention"}
      </div>
    )
  }

  return (
    <div
      role="listbox"
      aria-label="Mention player"
      className="uno-scrollbar flex max-h-36 flex-col gap-0.5 overflow-y-auto rounded-lg border border-white/10 bg-neutral-950/80 p-1 shadow-[0_12px_28px_rgba(0,0,0,0.28)]"
    >
      {players.map((player, index) => {
        const active = index === highlightIndex
        return (
          <button
            key={player.id}
            type="button"
            role="option"
            aria-selected={active}
            onMouseEnter={() => onHighlight(index)}
            onClick={() => onSelect(player)}
            className={
              "flex min-h-10 items-center gap-2.5 rounded-md px-2 py-1.5 text-left transition-[background-color,color] duration-150 " +
              (active
                ? "bg-white/[0.12] text-white"
                : "text-white/78 hover:bg-white/[0.08] hover:text-white")
            }
          >
            {isDjCandidate(player) ? (
              <DjAvatar />
            ) : (
              <img
                src={avatarUrls.get(player.id) ?? PLAYER_AVATARS[0]}
                alt=""
                className="size-7 shrink-0 rounded-full border border-white/12 object-cover"
                draggable={false}
              />
            )}
            <span className="min-w-0 flex-1 truncate text-sm font-medium">
              {player.name}
            </span>
            {isDjCandidate(player) && (
              <span className="shrink-0 text-[11px] text-white/40">
                Plays music for the room
              </span>
            )}
          </button>
        )
      })}
    </div>
  )
}

function getActiveMention(
  value: string,
  caret: number
): { start: number; end: number; query: string } | null {
  const safeCaret = Math.max(0, Math.min(caret, value.length))
  const before = value.slice(0, safeCaret)
  const match = /(^|[\s([{])@([^\s@]*)$/.exec(before)
  if (!match) return null
  const query = match[2]
  const start = before.length - query.length - 1
  return { start, end: safeCaret, query }
}

function filterMentionCandidates(players: Array<Player>, query: string) {
  const ranked = players
    .map((player) => ({
      player,
      score: fuzzyMentionScore(query, player.name),
    }))
    .filter(
      (entry): entry is { player: Player; score: number } =>
        entry.score !== null
    )
    .sort(
      (a, b) => b.score - a.score || a.player.name.localeCompare(b.player.name)
    )

  return ranked.map((entry) => entry.player)
}

function fuzzyMentionScore(query: string, name: string): number | null {
  const needle = query.trim().toLowerCase()
  const haystack = name.toLowerCase()
  if (!needle) return 1
  if (haystack.startsWith(needle))
    return 100 - (haystack.length - needle.length) * 0.01
  const includesAt = haystack.indexOf(needle)
  if (includesAt >= 0) return 60 - includesAt * 0.5

  let qi = 0
  for (let i = 0; i < haystack.length && qi < needle.length; i += 1) {
    if (haystack[i] === needle[qi]) qi += 1
  }
  if (qi === needle.length) return 20
  return null
}

function ChatQuickTray({
  tray,
  comfortable = false,
  onSend,
}: {
  tray: Exclude<ChatTray, "voteKick">
  comfortable?: boolean
  onSend: (input: SendChatMessageInput) => void
}) {
  if (tray === "presets") {
    return (
      <div
        className={
          "uno-scrollbar grid gap-1.5 overflow-y-auto pr-1 " +
          (comfortable
            ? "max-h-[28dvh] grid-cols-1"
            : "max-h-[118px] grid-cols-2")
        }
      >
        {CHAT_PRESETS.map((preset) => (
          <button
            key={preset}
            type="button"
            onClick={() => onSend({ kind: "preset", body: preset })}
            className="min-h-9 rounded-lg border border-white/10 bg-white/[0.055] px-2.5 py-1.5 text-left text-[11px] leading-snug text-white/72 shadow-[0_8px_18px_rgba(0,0,0,0.16)] transition-[background-color,border-color,color,scale] duration-200 ease-[cubic-bezier(0.2,0,0,1)] hover:border-white/18 hover:bg-white/[0.085] hover:text-white active:scale-[0.96]"
          >
            {preset}
          </button>
        ))}
      </div>
    )
  }

  if (tray === "emoji") {
    return (
      <div
        className={
          "grid gap-1.5 " + (comfortable ? "grid-cols-7" : "grid-cols-6")
        }
      >
        {CHAT_EMOJIS.map((emoji) => (
          <button
            key={emoji}
            type="button"
            onClick={() => onSend({ kind: "emoji", body: emoji })}
            className="grid size-10 place-items-center rounded-xl border border-white/10 bg-white/[0.055] text-lg shadow-[0_8px_18px_rgba(0,0,0,0.16)] transition-[background-color,border-color,scale] duration-200 ease-[cubic-bezier(0.2,0,0,1)] hover:border-white/18 hover:bg-white/[0.085] active:scale-[0.96]"
            aria-label={`Send ${emoji}`}
          >
            {emoji}
          </button>
        ))}
      </div>
    )
  }

  return <GifPicker comfortable={comfortable} onSelect={onSend} />
}

function VoteKickTargetTray({
  targets,
  roomCode,
  onSelect,
}: {
  targets: Array<VoteKickTarget>
  roomCode: string
  onSelect: (targetPlayerId: string) => void
}) {
  const now = useSecondTick(
    targets.some((target) => Boolean(target.cooldownExpiresAt))
  )
  const avatarUrls = avatarsByPlayerId(
    roomCode,
    targets.map((target) => target.player)
  )

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-start gap-2 px-0.5">
        <span className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-md border border-white/10 bg-white/[0.06] text-white/70">
          <SportShoe className="size-3" strokeWidth={1.9} />
        </span>
        <div className="min-w-0">
          <p className="text-xs font-semibold text-white/84">Kick from room</p>
          <p className="mt-0.5 text-[11px] leading-snug text-white/45">
            Soft-kick someone out of this room. The table votes yes or no.
          </p>
        </div>
      </div>

      {targets.length === 0 ? (
        <div className="rounded-lg border border-white/8 bg-white/[0.035] px-3 py-4 text-center text-xs text-white/48">
          No kick targets available.
        </div>
      ) : (
        <div className="uno-scrollbar flex max-h-36 flex-col gap-1 overflow-y-auto pr-1">
          {targets.map((target) => {
            const cooldownMs = target.cooldownExpiresAt
              ? Date.parse(target.cooldownExpiresAt) - now
              : 0
            const cooldownSeconds = Math.max(0, Math.ceil(cooldownMs / 1000))
            const disabled = cooldownSeconds > 0
            return (
              <button
                key={target.player.id}
                type="button"
                disabled={disabled}
                onClick={() => onSelect(target.player.id)}
                className="flex min-h-10 items-center gap-2.5 rounded-lg border border-white/10 bg-white/[0.055] px-2 py-1.5 text-left transition-[background-color,border-color,color,scale] duration-200 ease-[cubic-bezier(0.2,0,0,1)] hover:border-white/18 hover:bg-white/[0.085] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-55"
              >
                <img
                  src={avatarUrls.get(target.player.id) ?? PLAYER_AVATARS[0]}
                  alt=""
                  className="size-7 shrink-0 rounded-full border border-white/12 object-cover"
                  draggable={false}
                />
                <span className="min-w-0 flex-1 truncate text-sm font-medium text-white/82">
                  {target.player.name}
                </span>
                {disabled && (
                  <span className="shrink-0 rounded-full border border-red-200/20 bg-red-400/12 px-2 py-0.5 text-[10px] font-semibold text-red-100 tabular-nums">
                    {cooldownSeconds}s
                  </span>
                )}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}

function ChatToolButton({
  active,
  disabled = false,
  icon,
  label,
  showLabel = false,
  onClick,
}: {
  active: boolean
  disabled?: boolean
  icon: ReactNode
  label: string
  showLabel?: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      title={label}
      aria-label={active ? `Hide ${label}` : `Show ${label}`}
      aria-pressed={active}
      className={
        "inline-flex shrink-0 items-center justify-center rounded-md border transition-[background-color,border-color,color,scale] duration-200 ease-[cubic-bezier(0.2,0,0,1)] active:scale-[0.96] disabled:cursor-not-allowed disabled:opacity-35 " +
        (showLabel ? "h-7 gap-1 px-2" : "size-7") +
        " " +
        (active
          ? "border-white/24 bg-white text-neutral-950 shadow-[0_10px_22px_rgba(0,0,0,0.22)]"
          : "border-white/8 bg-white/[0.045] text-white/54 hover:border-white/16 hover:bg-white/[0.075] hover:text-white/78")
      }
    >
      {icon}
      {showLabel && (
        <span className="text-[10px] font-semibold tracking-wide uppercase">
          {label}
        </span>
      )}
    </button>
  )
}

function RoomErrorBanner({
  message,
  className,
}: {
  message: string | null | undefined
  className?: string
}) {
  const [display, setDisplay] = useState<string | null>(null)
  const [opaque, setOpaque] = useState(false)

  useEffect(() => {
    if (!message) {
      setOpaque(false)
      const hideTimer = window.setTimeout(() => setDisplay(null), 280)
      return () => window.clearTimeout(hideTimer)
    }

    setDisplay(message)
    const frame = window.requestAnimationFrame(() => setOpaque(true))
    return () => window.cancelAnimationFrame(frame)
  }, [message])

  if (!display) return null

  return (
    <p
      className={
        "transition-opacity duration-300 ease-out " +
        (opaque ? "opacity-100" : "opacity-0") +
        (className ? ` ${className}` : "")
      }
    >
      {display}
    </p>
  )
}

function ChatMessageBubble({
  message,
  isSelf,
  selfPlayerId,
  players,
  roomCode,
  onVoteKick,
  replyPreview,
  actions,
  avatar,
}: {
  message: ChatMessage
  isSelf: boolean
  selfPlayerId: string
  players: Array<Player>
  roomCode: string
  onVoteKick?: (voteKickId: string, choice: VoteKickChoice) => void
  replyPreview?: ReactNode
  actions?: ReactNode
  /** Optional face beside the bubble; sits on the outer edge. */
  avatar?: ReactNode
}) {
  if (message.kind === "bot") {
    return (
      <DjMessageBubble
        message={message}
        replyPreview={replyPreview}
        actions={actions}
        time={formatChatTime(message.createdAt)}
      />
    )
  }

  if (message.kind === "vote-kick" && message.voteKick) {
    return (
      <div
        className={
          "flex items-start gap-1.5 " + (isSelf ? "flex-row-reverse" : "")
        }
      >
        {avatar}
        <div className="w-[240px] max-w-[calc(100%-2.25rem)] min-w-0">
          <ChatMessageMeta message={message} isSelf={isSelf} />
          {replyPreview}
          <VoteKickPollBubble
            poll={message.voteKick}
            players={players}
            roomCode={roomCode}
            selfPlayerId={selfPlayerId}
            onVote={onVoteKick}
          />
        </div>
        {actions}
      </div>
    )
  }

  if (message.kind === "gif") {
    return (
      <div
        className={
          "flex items-start gap-1.5 " + (isSelf ? "flex-row-reverse" : "")
        }
      >
        {avatar}
        <div className="w-[180px] max-w-[calc(100%-2.25rem)] min-w-0">
          <ChatMessageMeta message={message} isSelf={isSelf} />
          {replyPreview}
          <div
            role="img"
            aria-label={`${isSelf ? "You" : message.playerName} sent ${message.label ?? "a GIF reaction"}`}
            className="rounded-2xl bg-white/[0.055] p-1 shadow-[0_0_0_1px_rgba(255,255,255,0.13),0_10px_26px_rgba(0,0,0,0.24)]"
          >
            <img
              src={message.body}
              alt=""
              className="h-28 w-full rounded-xl object-cover outline outline-1 -outline-offset-1 outline-white/15"
              loading="lazy"
            />
          </div>
        </div>
        {actions}
      </div>
    )
  }

  return (
    <div
      className={
        "flex items-start gap-1.5 " + (isSelf ? "flex-row-reverse" : "")
      }
    >
      {avatar}
      <div
        className={
          "max-w-[calc(100%-2.25rem)] min-w-0 mweb:flex mweb:flex-col " +
          (isSelf ? "items-end" : "items-start")
        }
      >
        <ChatMessageMeta message={message} isSelf={isSelf} />
        <div
          className={
            "overflow-hidden rounded-2xl px-3 py-2 shadow-[0_10px_24px_rgba(0,0,0,0.22)] " +
            (isSelf
              ? "rounded-br-md bg-white text-neutral-950"
              : "rounded-bl-md bg-white/[0.085] text-white/82 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.07),0_10px_24px_rgba(0,0,0,0.22)]")
          }
        >
          {replyPreview}
          {message.kind === "emoji" ? (
            <p className="text-3xl leading-none">{message.body}</p>
          ) : (
            <div className="text-sm text-pretty [overflow-wrap:anywhere]">
              <ChatMessageBody
                body={message.body}
                mentionPlayerIds={message.mentionPlayerIds}
                players={players}
                roomCode={roomCode}
                isSelf={isSelf}
              />
            </div>
          )}
        </div>
      </div>
      {actions}
    </div>
  )
}

function ChatMessageBody({
  body,
  mentionPlayerIds,
  players,
  roomCode,
  isSelf,
}: {
  body: string
  mentionPlayerIds: Array<string>
  players: Array<Player>
  roomCode: string
  isSelf: boolean
}) {
  // "@DJ ..." commands get the bot's name highlighted, unless a seated
  // player is actually called DJ and was the one mentioned.
  const djPrefixLength = djCommandPrefixLength(body)
  if (
    djPrefixLength > 0 &&
    !mentionPlayerIds.some(
      (id) =>
        players.find((player) => player.id === id)?.name.toLowerCase() === "dj"
    )
  ) {
    return (
      <span className="leading-relaxed">
        <DjMentionToken isSelf={isSelf} />
        {body.slice(djPrefixLength)}
      </span>
    )
  }

  const avatarUrls = avatarsByPlayerId(roomCode, players)
  const mentionedPlayers = mentionPlayerIds
    .map((playerId) => players.find((player) => player.id === playerId))
    .filter((player): player is Player => Boolean(player))
    .sort((a, b) => b.name.length - a.name.length)

  if (mentionedPlayers.length === 0) {
    return <span className="leading-relaxed">{body}</span>
  }

  const segments = tokenizeChatMentions(body, mentionedPlayers)
  const parts: Array<
    | { kind: "avatar"; player: Player; key: string }
    | { kind: "name"; player: Player; key: string }
    | { kind: "word"; value: string; key: string }
  > = []

  segments.forEach((segment, index) => {
    if (segment.kind === "text") {
      const words = segment.value.trim().split(/\s+/).filter(Boolean)
      words.forEach((word, wordIndex) => {
        parts.push({
          kind: "word",
          value: word,
          key: `w-${index}-${wordIndex}`,
        })
      })
      return
    }

    parts.push({
      kind: "avatar",
      player: segment.player,
      key: `a-${segment.player.id}-${index}`,
    })
    parts.push({
      kind: "name",
      player: segment.player,
      key: `n-${segment.player.id}-${index}`,
    })
  })

  return (
    <span className="inline-flex flex-wrap items-center gap-1 leading-5">
      {parts.map((part) => {
        if (part.kind === "word") {
          return (
            <span key={part.key} className="leading-5">
              {part.value}
            </span>
          )
        }

        if (part.kind === "avatar") {
          return (
            <img
              key={part.key}
              src={avatarUrls.get(part.player.id) ?? PLAYER_AVATARS[0]}
              alt=""
              className="size-3.5 shrink-0 rounded-full object-cover"
              draggable={false}
            />
          )
        }

        return (
          <span
            key={part.key}
            title={`@${part.player.name}`}
            className={
              "text-[13px] leading-5 font-semibold " +
              (isSelf ? "text-sky-600" : "text-sky-300")
            }
          >
            {part.player.name}
          </span>
        )
      })}
    </span>
  )
}

function tokenizeChatMentions(
  body: string,
  mentionedPlayers: Array<Player>
): Array<
  | { kind: "text"; value: string }
  | { kind: "mention"; player: Player; value: string }
> {
  if (!body || mentionedPlayers.length === 0) {
    return [{ kind: "text", value: body }]
  }

  const patterns = mentionedPlayers.map((player) => ({
    player,
    token: `@${player.name}`,
  }))

  const segments: Array<
    | { kind: "text"; value: string }
    | { kind: "mention"; player: Player; value: string }
  > = []
  let cursor = 0

  while (cursor < body.length) {
    let nextMatch: {
      index: number
      player: Player
      token: string
    } | null = null

    for (const pattern of patterns) {
      const index = body.indexOf(pattern.token, cursor)
      if (index < 0) continue
      if (
        !nextMatch ||
        index < nextMatch.index ||
        (index === nextMatch.index &&
          pattern.token.length > nextMatch.token.length)
      ) {
        nextMatch = {
          index,
          player: pattern.player,
          token: pattern.token,
        }
      }
    }

    if (!nextMatch) {
      segments.push({ kind: "text", value: body.slice(cursor) })
      break
    }

    if (nextMatch.index > cursor) {
      segments.push({
        kind: "text",
        value: body.slice(cursor, nextMatch.index),
      })
    }

    segments.push({
      kind: "mention",
      player: nextMatch.player,
      value: nextMatch.token,
    })
    cursor = nextMatch.index + nextMatch.token.length
  }

  return segments
}

function VoteKickPollBubble({
  poll,
  players,
  roomCode,
  selfPlayerId,
  onVote,
}: {
  poll: VoteKickPoll
  players: Array<Player>
  roomCode: string
  selfPlayerId: string
  onVote?: (voteKickId: string, choice: VoteKickChoice) => void
}) {
  const now = useSecondTick(poll.status === "open")
  const remainingSeconds = Math.max(
    0,
    Math.ceil((Date.parse(poll.closesAt) - now) / 1000)
  )
  const selectedChoice =
    poll.votes.find((vote) => vote.playerId === selfPlayerId)?.choice ?? null
  const canVote =
    poll.status === "open" &&
    remainingSeconds > 0 &&
    poll.eligibleVoterIds.includes(selfPlayerId)
  const avatarUrls = avatarsByPlayerId(roomCode, players)

  return (
    <div className="overflow-hidden rounded-2xl rounded-bl-md bg-white/[0.1] px-3 py-2.5 text-white shadow-[inset_0_0_0_1px_rgba(255,255,255,0.14),0_10px_24px_rgba(0,0,0,0.28)]">
      <div className="flex items-start justify-between gap-2.5">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-white/92">
            Kick {poll.targetPlayerName}?
          </p>
          <p className="mt-0.5 text-[11px] font-medium text-white/48">
            {poll.status === "open"
              ? `${remainingSeconds}s left`
              : poll.result === "kicked"
                ? "Kicked"
                : "Not kicked"}
          </p>
        </div>
        <span
          className={
            "shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold tracking-wide uppercase " +
            (poll.status === "passed"
              ? "border-red-200/25 bg-red-400/14 text-red-100"
              : poll.status === "failed"
                ? "border-white/12 bg-white/[0.05] text-white/55"
                : "border-white/16 bg-white/[0.06] text-white/68")
          }
        >
          {poll.status === "open" ? "Open" : poll.result}
        </span>
      </div>

      <div className="mt-2.5 space-y-1.5">
        <VoteKickOptionRow
          label="Yes"
          choice="yes"
          poll={poll}
          selected={selectedChoice === "yes"}
          disabled={!canVote}
          players={players}
          avatarUrls={avatarUrls}
          onVote={onVote}
        />
        <VoteKickOptionRow
          label="No"
          choice="no"
          poll={poll}
          selected={selectedChoice === "no"}
          disabled={!canVote}
          players={players}
          avatarUrls={avatarUrls}
          onVote={onVote}
        />
      </div>
    </div>
  )
}

function VoteKickOptionRow({
  label,
  choice,
  poll,
  selected,
  disabled,
  players,
  avatarUrls,
  onVote,
}: {
  label: string
  choice: VoteKickChoice
  poll: VoteKickPoll
  selected: boolean
  disabled: boolean
  players: Array<Player>
  avatarUrls: Map<string, string>
  onVote?: (voteKickId: string, choice: VoteKickChoice) => void
}) {
  const votes = poll.votes.filter((vote) => vote.choice === choice)
  const count = choice === "yes" ? poll.yesCount : poll.noCount
  const progress =
    poll.eligibleVoterIds.length > 0
      ? Math.min(100, (count / poll.eligibleVoterIds.length) * 100)
      : 0
  const visibleVotes = votes.slice(0, 6)
  const overflowCount = Math.max(0, votes.length - visibleVotes.length)

  return (
    <button
      type="button"
      disabled={disabled}
      onClick={() => onVote?.(poll.id, choice)}
      className="group w-full rounded-lg px-0.5 py-1 text-left transition-[background-color] duration-200 ease-[cubic-bezier(0.2,0,0,1)] outline-none group-enabled:hover:bg-white/[0.04] disabled:cursor-default"
    >
      <div className="flex items-start gap-2">
        <span
          className={
            "mt-0.5 grid size-[1.125rem] shrink-0 place-items-center rounded-full border transition-[border-color,background-color,color] duration-200 " +
            (selected
              ? "border-white bg-white text-neutral-950"
              : "border-white/28 text-transparent group-enabled:group-hover:border-white/48")
          }
        >
          {selected && <Check className="size-2.5" strokeWidth={3.25} />}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-white/84">
              {label}
            </span>
            <span className="text-[13px] font-semibold text-white/72 tabular-nums">
              {count}
            </span>
          </div>
          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/14">
            <div
              className={
                "h-full rounded-full transition-[width] duration-300 " +
                (choice === "yes" ? "bg-white/72" : "bg-white/42")
              }
              style={{ width: `${progress}%` }}
            />
          </div>
          {votes.length > 0 && (
            <div className="mt-1.5 flex items-center gap-1">
              <div className="flex -space-x-1">
                {visibleVotes.map((vote) => {
                  const voter = players.find(
                    (candidate) => candidate.id === vote.playerId
                  )
                  return (
                    <img
                      key={vote.playerId}
                      src={avatarUrls.get(vote.playerId) ?? PLAYER_AVATARS[0]}
                      alt={voter ? `${voter.name} avatar` : "Voter avatar"}
                      className="size-4 rounded-full border border-white/20 object-cover"
                      draggable={false}
                    />
                  )
                })}
              </div>
              {overflowCount > 0 && (
                <span className="text-[10px] font-medium text-white/52">
                  +{overflowCount}
                </span>
              )}
            </div>
          )}
        </div>
      </div>
    </button>
  )
}

function ChatMessageMeta({
  message,
  isSelf,
}: {
  message: ChatMessage
  isSelf: boolean
}) {
  return (
    <div
      className={
        "mb-1 flex items-center gap-1.5 px-1 text-[11px] font-medium text-white/60 mweb:h-4 mweb:px-0 mweb:leading-4 " +
        (isSelf ? "justify-end" : "justify-start")
      }
    >
      <span className="max-w-[9rem] truncate">
        {isSelf ? "You" : message.playerName}
      </span>
      <span className="tabular-nums">{formatChatTime(message.createdAt)}</span>
    </div>
  )
}

function formatChatTime(value: string) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return "--:--"
  return `${date.getHours().toString().padStart(2, "0")}:${date
    .getMinutes()
    .toString()
    .padStart(2, "0")}`
}

function useSecondTick(active: boolean) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!active) {
      setNow(Date.now())
      return
    }

    const intervalId = window.setInterval(() => setNow(Date.now()), 250)
    return () => window.clearInterval(intervalId)
  }, [active])
  return now
}

function FirstPlaceCelebration({
  playerName,
  player,
}: {
  playerName: string
  /** Desktop shows the winner's 3D face; the phone keeps the crown badge. */
  player?: Player
}) {
  // Centred on the table itself rather than the viewport — a win belongs over
  // the board, not floating somewhere above it.
  const [tableRect, setTableRect] = useState<{
    left: number
    top: number
    width: number
    height: number
  } | null>(null)

  useEffect(() => {
    function measure() {
      const table = document.querySelector<HTMLElement>(
        '[data-table-surface="true"]'
      )
      if (!table) return setTableRect(null)
      const rect = table.getBoundingClientRect()
      setTableRect({
        left: rect.left,
        top: rect.top,
        width: rect.width,
        height: rect.height,
      })
    }
    measure()
    window.addEventListener("resize", measure)
    return () => window.removeEventListener("resize", measure)
  }, [])

  return (
    <div className="pointer-events-none fixed inset-0 z-50 overflow-hidden">
      <SideCannonConfetti />
      <style>
        {`
          @keyframes uno-trophy-pop {
            0% { opacity: 0; transform: translateY(-8px) scale(0.78); }
            16% { opacity: 1; transform: translateY(0) scale(1.08); }
            28% { transform: translateY(0) scale(1); }
            82% { opacity: 1; transform: translateY(0) scale(1); }
            100% { opacity: 0; transform: translateY(-8px) scale(0.94); }
          }
        `}
      </style>

      <div
        className="absolute flex items-center justify-center p-4"
        style={
          tableRect
            ? {
                left: tableRect.left,
                top: tableRect.top,
                width: tableRect.width,
                height: tableRect.height,
              }
            : { inset: 0 }
        }
      >
        <div
          className="flex max-w-[calc(100vw-2rem)] min-w-[280px] items-center gap-4 rounded-2xl border border-amber-100/38 bg-neutral-950/86 px-5 py-4 shadow-[0_24px_80px_rgba(0,0,0,0.48),0_0_70px_rgba(251,191,36,0.22)] backdrop-blur-md mweb:min-w-[232px] mweb:flex-col mweb:gap-3 mweb:rounded-mw-xl mweb:border-0 mweb:bg-mw-surface-1/92 mweb:px-8 mweb:pt-7 mweb:pb-6 mweb:text-center mweb:shadow-[var(--mw-shadow-pop),0_0_80px_rgb(246_195_59/0.22)] mweb:ring-1 mweb:ring-mw-hairline min-[681px]:min-w-[300px] min-[681px]:flex-col min-[681px]:gap-4 min-[681px]:rounded-mw-xl min-[681px]:border-0 min-[681px]:bg-mw-surface-1/94 min-[681px]:px-12 min-[681px]:pt-9 min-[681px]:pb-8 min-[681px]:text-center min-[681px]:font-mw min-[681px]:shadow-[var(--mw-shadow-pop),0_0_96px_rgb(246_195_59/0.2)] min-[681px]:ring-1 min-[681px]:ring-mw-hairline"
          style={{
            animation:
              "uno-trophy-pop 3.4s cubic-bezier(0.16, 1, 0.3, 1) forwards",
          }}
        >
          <div
            className={
              "relative grid size-16 shrink-0 place-items-center" +
              (player ? " min-[681px]:hidden" : "")
            }
          >
            <CrownBadge className="size-16" />
            <span className="absolute -bottom-1 rounded-full border border-amber-100/50 bg-neutral-950 px-2 py-0.5 text-[11px] font-bold text-amber-100 mweb:border-0 mweb:bg-mw-yellow mweb:text-black min-[681px]:border-0 min-[681px]:bg-mw-yellow min-[681px]:text-black">
              #1
            </span>
          </div>
          {player && (
            <div className="relative hidden shrink-0 place-items-center pt-5 min-[681px]:grid">
              <PlacementCrown
                placement={1}
                className="absolute top-0 left-1/2 z-10 size-9 -translate-x-1/2 -rotate-6"
              />
              <PlayerFace player={player} size={112} />
              <span className="absolute -bottom-1 rounded-full bg-mw-yellow px-2.5 py-0.5 text-[13px] font-[800] text-black">
                #1
              </span>
            </div>
          )}
          <div className="min-w-0">
            <p className="text-xs font-semibold tracking-[0.16em] text-amber-100/70 uppercase mweb:text-[12px] mweb:tracking-[0.14em] mweb:text-mw-yellow min-[681px]:text-[13px] min-[681px]:font-[800] min-[681px]:tracking-[0.14em] min-[681px]:text-mw-yellow">
              First place
            </p>
            <p className="mt-1 truncate text-xl font-semibold text-white mweb:text-[26px] mweb:leading-8 mweb:tracking-[-0.02em] min-[681px]:text-[34px] min-[681px]:leading-10 min-[681px]:font-[800] min-[681px]:tracking-[-0.02em] min-[681px]:text-mw-text-1">
              {playerName}
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}

function SideCannonConfetti() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return

    const instance = confetti.create(canvas, {
      resize: true,
      useWorker: true,
    })
    const timeouts: Array<number> = []

    const defaults: ConfettiOptions = {
      colors: [
        "#fbbf24",
        "#f97316",
        "#ef4444",
        "#22c55e",
        "#38bdf8",
        "#ffffff",
      ],
      disableForReducedMotion: true,
      gravity: 0.95,
      scalar: 1.05,
      ticks: 230,
    }

    const fire = (particleRatio: number, options: ConfettiOptions) => {
      const particleCount = Math.floor(190 * particleRatio)
      void instance({
        ...defaults,
        ...options,
        particleCount,
      })
    }

    const bursts: Array<{
      delay: number
      ratio: number
      options: ConfettiOptions
    }> = [
      {
        delay: 0,
        ratio: 0.28,
        options: { spread: 28, startVelocity: 56 },
      },
      {
        delay: 110,
        ratio: 0.22,
        options: { spread: 44, startVelocity: 42 },
      },
      {
        delay: 220,
        ratio: 0.18,
        options: { spread: 64, startVelocity: 34, decay: 0.92, scalar: 0.9 },
      },
    ]

    for (const burst of bursts) {
      timeouts.push(
        window.setTimeout(() => {
          fire(burst.ratio, {
            ...burst.options,
            angle: 58,
            origin: { x: 0, y: 0.72 },
          })
          fire(burst.ratio, {
            ...burst.options,
            angle: 122,
            origin: { x: 1, y: 0.72 },
          })
        }, burst.delay)
      )
    }

    return () => {
      for (const timeout of timeouts) window.clearTimeout(timeout)
      instance.reset()
    }
  }, [])

  return (
    <canvas
      ref={canvasRef}
      className="absolute inset-0 size-full"
      aria-hidden="true"
    />
  )
}

function orderPlayersAroundSelf(players: Array<Player>, selfPlayerId: string) {
  const selfIndex = players.findIndex(
    (candidate) => candidate.id === selfPlayerId
  )
  if (selfIndex < 0) return players
  return [...players.slice(selfIndex), ...players.slice(0, selfIndex)]
}

function canPlayerStartVoteKick(
  room: RoomSnapshot | null,
  playerId: string
): boolean {
  if (!room || room.voteKick.activeVoteKickId) return false
  if (room.status !== "lobby" && room.status !== "playing") return false
  if (room.status === "lobby") {
    return !room.voteKick.lobbyVoteKickedPlayerIds.includes(playerId)
  }
  const state = room.game?.players.find(
    (candidate) => candidate.playerId === playerId
  )
  return Boolean(state && !state.voteKicked)
}

function voteKickTargetsForRoom(
  room: RoomSnapshot | null,
  selfPlayerId: string
): Array<VoteKickTarget> {
  if (!room) return []
  const cooldownsByTarget = new Map(
    room.voteKick.cooldowns.map((cooldown) => [
      cooldown.targetPlayerId,
      cooldown.expiresAt,
    ])
  )

  return room.players
    .filter((player) => {
      if (player.id === selfPlayerId) return false
      if (room.status === "lobby") {
        return !room.voteKick.lobbyVoteKickedPlayerIds.includes(player.id)
      }
      if (room.status !== "playing") return false
      const state = room.game?.players.find(
        (candidate) => candidate.playerId === player.id
      )
      return Boolean(
        state &&
        !state.eliminated &&
        !state.voteKicked &&
        !state.waiting &&
        !state.winnerPlacement
      )
    })
    .map((player) => ({
      player,
      cooldownExpiresAt: cooldownsByTarget.get(player.id) ?? null,
    }))
}

function tableSeatPosition(index: number, total: number, compact: boolean) {
  const count = Math.max(total, 1)
  const angle = Math.PI / 2 + (index * Math.PI * 2) / count
  const xRadius = compact ? 28 : 34
  const yRadius = compact ? 38 : 42

  return {
    left: 50 + Math.cos(angle) * xRadius,
    top: 50 + Math.sin(angle) * yRadius,
    angle,
  }
}

/**
 * A one-shot arc drawn between the seats, in turn order, when a player taps
 * the direction pill. Local to whoever tapped — it answers "which way is it
 * going?" without pushing anything to the rest of the table.
 */
function DirectionPulse({
  seats,
  direction,
  onDone,
}: {
  seats: Array<{ playerId: string; left: number; top: number }>
  direction: 1 | -1
  onDone: () => void
}) {
  useEffect(() => {
    const timer = window.setTimeout(onDone, 1600)
    return () => window.clearTimeout(timer)
  }, [onDone])

  if (seats.length < 2) return null

  const ordered = turnOrderFromSeating(seats, direction)
  const arcs = ordered.map((seat, index) => {
    const next = ordered[
      (index + 1) % ordered.length
    ] as (typeof ordered)[number]
    return { from: seat, to: next, index }
  })

  return (
    <div
      // z-40 puts it over the seats, which matters most at a full table.
      className="pointer-events-none absolute inset-0 z-40"
      aria-hidden="true"
    >
      <style>
        {`@keyframes uno-direction-arc {
            0% { opacity: 0; stroke-dashoffset: 100; }
            25% { opacity: 0.55; }
            70% { opacity: 0.55; stroke-dashoffset: 0; }
            100% { opacity: 0; stroke-dashoffset: 0; }
          }`}
      </style>
      <svg
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        className="size-full overflow-visible"
      >
        {arcs.map(({ from, to, index }) => (
          <line
            key={`${from.playerId}:${to.playerId}`}
            x1={from.left}
            y1={from.top}
            x2={to.left}
            y2={to.top}
            stroke="rgb(74 222 128)"
            strokeWidth={0.5}
            strokeLinecap="round"
            strokeDasharray="100"
            vectorEffect="non-scaling-stroke"
            style={{
              opacity: 0,
              animation: `uno-direction-arc 1.5s cubic-bezier(0.2,0,0,1) ${index * 110}ms forwards`,
            }}
          />
        ))}
        {arcs.map(({ from, to, index }) => {
          const midLeft = (from.left + to.left) / 2
          const midTop = (from.top + to.top) / 2
          const angle =
            (Math.atan2(to.top - from.top, to.left - from.left) * 180) / Math.PI
          return (
            <polygon
              key={`arrow:${from.playerId}:${to.playerId}`}
              points="-1.6,-1.4 1.8,0 -1.6,1.4"
              fill="rgb(74 222 128)"
              transform={`translate(${midLeft} ${midTop}) rotate(${angle})`}
              style={{
                opacity: 0,
                animation: `uno-direction-arc 1.5s cubic-bezier(0.2,0,0,1) ${index * 110 + 90}ms forwards`,
              }}
            />
          )
        })}
      </svg>
    </div>
  )
}

function FannedGameHand({
  cards,
  hidden = false,
  playableCardIds,
  selectedCardIds,
  hiddenCardIds,
  isMyTurn,
  drawStack,
  cardSize,
  onToggleCard,
  onDragStart,
  onDragMove,
  onDragEnd,
  onCancelDrag,
}: {
  cards: Array<Card>
  /** The match recap takes the tray over once a match ends. */
  hidden?: boolean
  playableCardIds: Array<string>
  selectedCardIds: Array<string>
  hiddenCardIds?: Array<string>
  isMyTurn: boolean
  drawStack: NonNullable<RoomSnapshot["game"]>["drawStack"]
  cardSize: ResponsiveCardSize
  onToggleCard: (card: Card) => void
  onDragStart: (cardId: string) => void
  onDragMove: (clientX: number, clientY: number) => void
  onDragEnd: (cardId: string, clientX: number, clientY: number) => void
  onCancelDrag: () => void
}) {
  type ActiveCardDrag = {
    cardId: string
    startX: number
    startY: number
    x: number
    y: number
    dx: number
    dy: number
    grabX: number
    grabY: number
    rotation: number
    dragging: boolean
  }

  const activeDragRef = useRef<ActiveCardDrag | null>(null)
  const [fanElement, setFanElement] = useState<HTMLDivElement | null>(null)
  const { width: fanWidth, height: fanHeight } = useElementSize(fanElement)
  const spreadFactor = useHandSpreadGesture(fanElement)
  const ignoreNextClickRef = useRef(false)
  const [activeDrag, setActiveDragState] = useState<ActiveCardDrag | null>(null)
  const [magnifyId, setMagnifyId] = useState<string | null>(null)
  const [page, setPage] = useState(0)
  const swipeStartRef = useRef<{ x: number; y: number } | null>(null)
  const haptic = useWebHaptics()

  function setActiveDrag(nextDrag: ActiveCardDrag | null) {
    activeDragRef.current = nextDrag
    setActiveDragState(nextDrag)
  }

  function swallowNextClick() {
    ignoreNextClickRef.current = true
    window.setTimeout(() => {
      ignoreNextClickRef.current = false
    }, 0)
  }

  const hiddenCardIdSet = new Set(hiddenCardIds ?? [])
  const selectedCards = cardsInIdOrder(cards, selectedCardIds)
  const discardSelectionActive = selectedCards[0]?.face.kind === "discard-color"
  const visibleCards = cards.filter(
    (card) =>
      !selectedCardIds.includes(card.id) && !hiddenCardIdSet.has(card.id)
  )
  const activeDragCard = activeDrag
    ? cards.find((card) => card.id === activeDrag.cardId)
    : null
  const compact = cardSize === "sm"

  if (hidden) return null

  if (!visibleCards.length) {
    return (
      <div className="mt-2 grid min-h-0 flex-1 place-items-center rounded-lg border border-dashed border-white/10 bg-black/10 text-sm text-white/38">
        {cards.length ? "Cards staged on the table" : "No cards in hand"}
      </div>
    )
  }

  const cardBaseWidth = compact ? 72 : 120
  const cardBaseHeight = compact ? 102 : 170
  const arcDepth = compact ? 20 : 34

  // The tray can be dragged to any height, so the fan is sized from the room
  // it actually has. Without this the cards kept their full size and spilled
  // over the table once the split was pulled down.
  const heightBudget = fanHeight > 0 ? fanHeight - FAN_BASELINE_OFFSET : 0
  const heightScale =
    heightBudget > 0
      ? Math.min(1, (heightBudget - arcDepth) / cardBaseHeight)
      : 1
  const usableWidth = Math.max(fanWidth - 24, cardBaseWidth * 0.5)

  // Once a hand is so wide that even the tightest fan fills the tray, spreading
  // further flips it into pages: a readable handful at a time that you swipe
  // through, and pinching back in returns to the whole hand.
  const approxCardWidth = cardBaseWidth * DESKTOP_HAND_CARD_SCALE * heightScale
  const crowded =
    visibleCards.length > 1 &&
    (usableWidth - approxCardWidth) / (visibleCards.length - 1) <
      approxCardWidth * 0.42
  const paged = crowded && spreadFactor >= PAGE_SPREAD_FACTOR
  const cardsPerPage = paged
    ? Math.max(
        4,
        Math.min(
          visibleCards.length,
          Math.floor(usableWidth / (approxCardWidth * 0.8))
        )
      )
    : visibleCards.length
  const pageCount = paged ? Math.ceil(visibleCards.length / cardsPerPage) : 1
  const safePage = Math.min(page, pageCount - 1)
  const laidOutCards = paged
    ? visibleCards.slice(safePage * cardsPerPage, (safePage + 1) * cardsPerPage)
    : visibleCards

  const half = (laidOutCards.length - 1) / 2
  const rotation =
    laidOutCards.length <= 8
      ? compact
        ? 5
        : 6
      : laidOutCards.length <= 14
        ? 4
        : 2.35
  const baseCrowdScale =
    !compact && laidOutCards.length > 22
      ? 0.9
      : !compact && laidOutCards.length > 18
        ? 0.95
        : DESKTOP_HAND_CARD_SCALE
  const cardScale = Math.max(
    MIN_HAND_CARD_SCALE,
    baseCrowdScale * Math.max(heightScale, MIN_HAND_CARD_SCALE)
  )

  // Three bounds, in priority order:
  //   fit   — the widest spread that still fits the tray, so the fan can never
  //           run past its container however hard it is pinched.
  //   loose — cards always keep some overlap; fully separated reads as a row
  //           of loose cards rather than a held hand.
  //   tight — never so bunched that the corner index is hidden.
  const visualCardWidth = cardBaseWidth * cardScale
  const tightSpread = visualCardWidth * 0.24
  const looseSpread = visualCardWidth * 0.72
  const fitSpread =
    laidOutCards.length > 1
      ? (usableWidth - visualCardWidth) / (laidOutCards.length - 1)
      : looseSpread
  const naturalSpread = Math.min(
    looseSpread,
    Math.max(tightSpread, fanWidth > 0 ? fitSpread : looseSpread)
  )
  const spread = paged
    ? Math.max(tightSpread, Math.min(looseSpread, fitSpread))
    : Math.max(
        tightSpread,
        Math.min(
          naturalSpread * spreadFactor,
          looseSpread,
          fanWidth > 0 ? Math.max(fitSpread, tightSpread) : looseSpread
        )
      )

  function canSelectCard(card: Card) {
    return canStageCardWithSelection(
      card,
      selectedCards,
      playableCardIds,
      isMyTurn,
      drawStack
    )
  }

  function canDragCard(card: Card) {
    return isMyTurn && canSelectCard(card)
  }

  function startPointerDrag(
    event: ReactPointerEvent<HTMLElement>,
    card: Card,
    cardRotation: number
  ) {
    if (event.button !== 0) return
    if (!canDragCard(card)) return
    const rect = event.currentTarget.getBoundingClientRect()
    event.currentTarget.setPointerCapture(event.pointerId)
    setActiveDrag({
      cardId: card.id,
      startX: event.clientX,
      startY: event.clientY,
      x: event.clientX,
      y: event.clientY,
      dx: 0,
      dy: 0,
      grabX: event.clientX - rect.left,
      grabY: event.clientY - rect.top,
      rotation: cardRotation,
      dragging: false,
    })
  }

  function movePointerDrag(event: ReactPointerEvent<HTMLElement>, card: Card) {
    const drag = activeDragRef.current
    if (drag?.cardId !== card.id) return

    const dx = event.clientX - drag.startX
    const dy = event.clientY - drag.startY
    // In paged mode a sideways drag is a page swipe, so only a clearly
    // vertical pull picks the card up.
    const dragging =
      drag.dragging ||
      (Math.hypot(dx, dy) > 8 && (!paged || Math.abs(dy) > Math.abs(dx)))

    if (dragging) event.preventDefault()
    if (dragging && !drag.dragging) onDragStart(card.id)
    if (dragging) onDragMove(event.clientX, event.clientY)

    setActiveDrag({
      ...drag,
      x: event.clientX,
      y: event.clientY,
      dx,
      dy,
      dragging,
    })
  }

  function endPointerDrag(event: ReactPointerEvent<HTMLElement>, card: Card) {
    const drag = activeDragRef.current
    if (drag?.cardId !== card.id) return

    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }

    if (drag.dragging) {
      swallowNextClick()
      onDragEnd(card.id, event.clientX, event.clientY)
    }

    setActiveDrag(null)
  }

  function changePage(delta: number) {
    setPage((current) => Math.max(0, Math.min(pageCount - 1, current + delta)))
    haptic.trigger("selection")
  }

  function handleCardClick(card: Card) {
    if (ignoreNextClickRef.current) {
      ignoreNextClickRef.current = false
      return
    }
    if (!canSelectCard(card)) {
      haptic.trigger("error")
      return
    }
    setMagnifyId(card.id)
    window.setTimeout(() => {
      onToggleCard(card)
      setMagnifyId((current) => (current === card.id ? null : current))
    }, 170)
  }

  function cancelPointerDrag(event: ReactPointerEvent<HTMLElement>) {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
    if (activeDragRef.current?.dragging) onCancelDrag()
    setActiveDrag(null)
  }

  return (
    <div
      ref={setFanElement}
      // touch-none so the two-finger spread gesture is not swallowed by the
      // browser's own pan handling.
      className={
        "mt-2 min-h-0 flex-1 touch-none overflow-visible pb-0 transition-opacity " +
        (isMyTurn ? "opacity-100" : "opacity-45")
      }
      onPointerDown={(event) => {
        if (!paged) return
        swipeStartRef.current = { x: event.clientX, y: event.clientY }
      }}
      onPointerUp={(event) => {
        const start = swipeStartRef.current
        swipeStartRef.current = null
        if (!paged || !start) return
        const dx = event.clientX - start.x
        const dy = event.clientY - start.y
        if (Math.abs(dx) < 48 || Math.abs(dx) <= Math.abs(dy)) return
        changePage(dx < 0 ? 1 : -1)
      }}
    >
      <div className="relative mx-auto h-full max-w-full">
        {/* The fan arcs downward from its baseline, so the baseline sits clear
            of the tray floor — otherwise the outermost cards get clipped. */}
        <div
          className="absolute inset-x-0 flex justify-center"
          style={{ bottom: Math.min(FAN_BASELINE_OFFSET, fanHeight * 0.24) }}
        >
          {laidOutCards.map((card, index) => {
            const offset = index - half
            const playable = playableCardIds.includes(card.id)
            const stageable = canSelectCard(card)
            const draggable = canDragCard(card)
            const highlighted = Boolean(
              isMyTurn && stageable && (discardSelectionActive || playable)
            )
            const muted = Boolean(
              isMyTurn && discardSelectionActive && !stageable
            )
            const activeDragForCard =
              activeDrag?.cardId === card.id ? activeDrag : null
            const dragging = Boolean(activeDragForCard?.dragging)
            const magnifying = magnifyId === card.id
            const rotate = magnifying ? 0 : offset * rotation
            const translateX = offset * spread + (activeDragForCard?.dx ?? 0)
            const translateY =
              (dragging
                ? compact
                  ? -54
                  : -90
                : magnifying
                  ? compact
                    ? -52
                    : -76
                  : Math.min(
                      Math.abs(offset) * (compact ? 3 : 5),
                      compact ? 20 : 34
                    )) + (activeDragForCard?.dy ?? 0)
            const scale = (dragging ? 1.05 : magnifying ? 1.26 : 1) * cardScale

            return (
              <div
                key={card.id}
                className={
                  "absolute bottom-0 z-[var(--card-layer)] has-[:focus-visible]:z-[100] " +
                  (draggable
                    ? "cursor-grab touch-none active:cursor-grabbing"
                    : "")
                }
                style={
                  {
                    transform: `translateX(${translateX}px) translateY(${translateY}px) rotate(${rotate}deg) scale(${scale})`,
                    transitionProperty: "transform",
                    transitionDuration: dragging
                      ? "0ms"
                      : magnifying
                        ? "150ms"
                        : "480ms",
                    transitionTimingFunction: magnifying
                      ? "cubic-bezier(0.22, 1.4, 0.36, 1)"
                      : "cubic-bezier(0.22, 0.9, 0.18, 1)",
                    "--card-layer": dragging || magnifying ? 90 : 10 + index,
                    willChange: "transform",
                    opacity: dragging ? 0 : muted ? 0.32 : 1,
                    filter: muted ? "saturate(0.55)" : undefined,
                  } as CSSProperties
                }
              >
                <UnoCard
                  card={card}
                  handCardId={card.id}
                  size={cardSize}
                  raised={dragging}
                  onPointerDown={(event) =>
                    startPointerDrag(event, card, rotate)
                  }
                  onPointerMove={(event) => movePointerDrag(event, card)}
                  onPointerUp={(event) => endPointerDrag(event, card)}
                  onPointerCancel={cancelPointerDrag}
                  onClick={draggable ? () => handleCardClick(card) : undefined}
                  className={
                    highlighted
                      ? "cursor-grab touch-none shadow-[0_0_0_2px_rgba(255,255,255,0.34),0_14px_30px_rgba(255,255,255,0.12)] active:cursor-grabbing"
                      : draggable
                        ? "cursor-grab touch-none active:cursor-grabbing"
                        : muted
                          ? "cursor-not-allowed touch-none"
                          : undefined
                  }
                />
              </div>
            )
          })}
        </div>

        {paged && pageCount > 1 && (
          <div className="absolute inset-x-0 bottom-0 flex items-center justify-center gap-2">
            <button
              type="button"
              aria-label="Previous cards"
              disabled={safePage === 0}
              onClick={() => changePage(-1)}
              className="grid size-6 place-items-center rounded-full border border-white/10 bg-black/40 text-white/70 disabled:opacity-25"
            >
              ‹
            </button>
            <div className="flex items-center gap-1">
              {Array.from({ length: pageCount }, (_, index) => (
                <span
                  key={index}
                  className={
                    "h-1 rounded-full transition-[width,background-color] " +
                    (index === safePage
                      ? "w-4 bg-white/75"
                      : "w-1.5 bg-white/25")
                  }
                />
              ))}
            </div>
            <button
              type="button"
              aria-label="More cards"
              disabled={safePage >= pageCount - 1}
              onClick={() => changePage(1)}
              className="grid size-6 place-items-center rounded-full border border-white/10 bg-black/40 text-white/70 disabled:opacity-25"
            >
              ›
            </button>
          </div>
        )}
      </div>
      {activeDrag?.dragging &&
        activeDragCard &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="pointer-events-none fixed"
            style={{
              left: activeDrag.x - activeDrag.grabX,
              top: activeDrag.y - activeDrag.grabY,
              zIndex: 9999,
              transform: `rotate(${activeDrag.rotation}deg) scale(1.06)`,
            }}
          >
            <UnoCard
              card={activeDragCard}
              size={cardSize}
              static
              style={{ boxShadow: "none" }}
            />
          </div>,
          document.body
        )}
    </div>
  )
}

async function copyTextToClipboard(value: string) {
  try {
    const clipboard = (
      window.navigator as unknown as {
        clipboard?: {
          writeText?: Clipboard["writeText"]
        }
      }
    ).clipboard
    if (window.isSecureContext && typeof clipboard?.writeText === "function") {
      await clipboard.writeText(value)
      return
    }
  } catch {
    // Fall back below for browsers that expose clipboard but reject the write.
  }

  const textarea = document.createElement("textarea")
  textarea.value = value
  textarea.setAttribute("readonly", "")
  textarea.style.position = "fixed"
  textarea.style.left = "-9999px"
  textarea.style.top = "0"
  document.body.appendChild(textarea)
  textarea.focus()
  textarea.select()

  try {
    const copied = document.execCommand("copy")
    if (!copied) throw new Error("Clipboard copy was rejected.")
  } finally {
    textarea.remove()
  }
}

const cardBackPlaceholder: Card = {
  id: "draw-pile",
  color: "wild",
  face: { kind: "wild" },
}

function getPlayerName(
  room: RoomSnapshot,
  playerId: string | null | undefined
): string {
  if (!playerId) return "Someone"
  return (
    room.players.find((player) => player.id === playerId)?.name ?? "Someone"
  )
}

const PLAYER_AVATARS = [
  "/avatars/bear.png",
  "/avatars/deer.png",
  "/avatars/fox.png",
  "/avatars/kola.png",
  "/avatars/lizard.png",
  "/avatars/panda.png",
  "/avatars/rabbit.png",
  "/avatars/racoon.png",
  "/avatars/tiger.png",
  "/avatars/wolf-blue.png",
]

/**
 * A rendered crown rather than a line icon — the flat glyph read as a sticker
 * on top of the seat instead of something the winner had earned.
 */
/**
 * The metaphor carries down the podium: gold for the win, silver for second,
 * bronze for third. Below that a placement is just a number, so no crown.
 */
const PLACEMENT_CROWNS: Record<number, { src: string; label: string }> = {
  1: { src: "/crown.png", label: "1st place" },
  2: { src: "/crown-silver.png", label: "2nd place" },
  3: { src: "/crown-bronze.png", label: "3rd place" },
}

function placementCrownFor(position: number | null | undefined) {
  if (!position) return null
  return position in PLACEMENT_CROWNS ? position : null
}

function PlacementCrown({
  placement,
  className,
  title,
}: {
  placement: number
  className?: string
  title?: string
}) {
  const crown = PLACEMENT_CROWNS[placement]
  if (!crown) return null

  return (
    <img
      src={crown.src}
      alt=""
      aria-hidden="true"
      draggable={false}
      title={title ?? crown.label}
      className={
        "pointer-events-none object-contain drop-shadow-[0_4px_10px_rgba(0,0,0,0.5)] select-none " +
        (className ?? "size-7")
      }
    />
  )
}

function CrownBadge({
  className,
  title,
}: {
  className?: string
  title?: string
}) {
  return <PlacementCrown placement={1} className={className} title={title} />
}

function PlayerAvatar({
  name,
  src,
  className,
  initialsClassName,
}: {
  name: string
  src: string
  className?: string
  initialsClassName?: string
}) {
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    setFailed(false)
  }, [src])

  if (failed) {
    return (
      <span
        aria-label={`${name} avatar`}
        className={
          "grid size-full place-items-center rounded-[inherit] bg-white/[0.09] font-semibold tracking-wide text-white/80 " +
          (initialsClassName ?? "text-[11px]")
        }
      >
        {playerInitials(name)}
      </span>
    )
  }

  return (
    <img
      src={src}
      alt={`${name} avatar`}
      draggable={false}
      onError={() => setFailed(true)}
      className={className}
    />
  )
}

function hashString(value: string): number {
  let hash = 0
  for (let index = 0; index < value.length; index++) {
    hash = (hash * 31 + value.charCodeAt(index)) | 0
  }
  return hash >>> 0
}

// Deterministic per-room assignment: the room code seeds a shuffle of the
// avatar pool, then players get avatars by seat order. Same link → same
// avatars on every client and across rematches; a new link reshuffles.
function avatarsByPlayerId(
  roomCode: string,
  players: Array<Player>
): Map<string, string> {
  let seed = hashString(roomCode)
  const random = () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  const shuffled = [...PLAYER_AVATARS]
  for (let index = shuffled.length - 1; index > 0; index--) {
    const swapIndex = Math.floor(random() * (index + 1))
    ;[shuffled[index], shuffled[swapIndex]] = [
      shuffled[swapIndex],
      shuffled[index],
    ]
  }
  const assignments = new Map<string, string>()
  players.forEach((player, index) => {
    assignments.set(player.id, shuffled[index % shuffled.length])
  })
  return assignments
}

function squadMemberIdsFor(
  room: RoomSnapshot,
  squadPlayerId: string | null | undefined
): Array<string> {
  if (!squadPlayerId) return []
  return [
    squadPlayerId,
    ...(room.game?.supportLinks
      .filter((link) => link.supportedPlayerId === squadPlayerId)
      .map((link) => link.supporterPlayerId) ?? []),
  ]
}

/** How much of its natural size a hand card keeps on a roomy desktop tray. */
const DESKTOP_HAND_CARD_SCALE = 0.82
const MIN_HAND_CARD_SCALE = 0.42
/** Space kept under the fan so the arc never touches the tray floor. */
const FAN_BASELINE_OFFSET = 44
const MIN_SPREAD_FACTOR = 0.6
const MAX_SPREAD_FACTOR = 2.6
/** Spreading past this on an already-full fan switches it into pages. */
const PAGE_SPREAD_FACTOR = 1.9

/**
 * Trackpad pinch on desktop, two-finger pinch on touch: widens or tightens the
 * gap between held cards. It only scales the gap the layout already computes,
 * so the fan still cannot grow past the width of its tray.
 */
function useHandSpreadGesture(element: HTMLElement | null) {
  const [spreadFactor, setSpreadFactor] = useState(1)
  const pinchStartRef = useRef<{ distance: number; factor: number } | null>(
    null
  )
  const pointersRef = useRef(new Map<number, { x: number; y: number }>())
  const spreadFactorRef = useRef(spreadFactor)

  useEffect(() => {
    spreadFactorRef.current = spreadFactor
  }, [spreadFactor])

  useEffect(() => {
    if (!element) return

    const clamp = (value: number) =>
      Math.min(MAX_SPREAD_FACTOR, Math.max(MIN_SPREAD_FACTOR, value))

    // Trackpad pinch arrives as a wheel event with ctrlKey set.
    function handleWheel(event: WheelEvent) {
      if (!event.ctrlKey) return
      event.preventDefault()
      setSpreadFactor((current) => clamp(current * (1 - event.deltaY * 0.01)))
    }

    function pinchDistance() {
      const [first, second] = [...pointersRef.current.values()]
      if (!first || !second) return null
      return Math.hypot(first.x - second.x, first.y - second.y)
    }

    function handlePointerDown(event: PointerEvent) {
      if (event.pointerType !== "touch") return
      pointersRef.current.set(event.pointerId, {
        x: event.clientX,
        y: event.clientY,
      })
      const distance = pinchDistance()
      if (distance) {
        pinchStartRef.current = { distance, factor: spreadFactorRef.current }
      }
    }

    function handlePointerMove(event: PointerEvent) {
      if (!pointersRef.current.has(event.pointerId)) return
      pointersRef.current.set(event.pointerId, {
        x: event.clientX,
        y: event.clientY,
      })
      const start = pinchStartRef.current
      const distance = pinchDistance()
      if (!start || !distance || start.distance === 0) return
      event.preventDefault()
      setSpreadFactor(clamp(start.factor * (distance / start.distance)))
    }

    function handlePointerUp(event: PointerEvent) {
      pointersRef.current.delete(event.pointerId)
      if (pointersRef.current.size < 2) pinchStartRef.current = null
    }

    element.addEventListener("wheel", handleWheel, { passive: false })
    element.addEventListener("pointerdown", handlePointerDown)
    element.addEventListener("pointermove", handlePointerMove, {
      passive: false,
    })
    window.addEventListener("pointerup", handlePointerUp)
    window.addEventListener("pointercancel", handlePointerUp)

    return () => {
      element.removeEventListener("wheel", handleWheel)
      element.removeEventListener("pointerdown", handlePointerDown)
      element.removeEventListener("pointermove", handlePointerMove)
      window.removeEventListener("pointerup", handlePointerUp)
      window.removeEventListener("pointercancel", handlePointerUp)
    }
  }, [element])

  return spreadFactor
}

function useElementSize(element: HTMLElement | null) {
  const [size, setSize] = useState({ width: 0, height: 0 })

  useEffect(() => {
    if (!element || typeof ResizeObserver === "undefined") return

    const rect = element.getBoundingClientRect()
    setSize({ width: rect.width, height: rect.height })
    const observer = new ResizeObserver((entries) => {
      const box = entries[0]?.contentRect
      if (!box) return
      setSize((current) =>
        Math.abs(current.width - box.width) < 1 &&
        Math.abs(current.height - box.height) < 1
          ? current
          : { width: box.width, height: box.height }
      )
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [element])

  return size
}

function useMediaQuery(query: string) {
  const [matches, setMatches] = useState(false)

  useEffect(() => {
    if (typeof window === "undefined") return

    const media = window.matchMedia(query)
    setMatches(media.matches)

    function handleChange(event: MediaQueryListEvent) {
      setMatches(event.matches)
    }

    media.addEventListener("change", handleChange)
    return () => media.removeEventListener("change", handleChange)
  }, [query])

  return matches
}

function LobbyWaitingRoom({
  socket,
  room,
  player,
  roomCode,
  connected,
  error,
  isHost,
  currentPlayerReady,
  onReady,
  onStart,
  onCopyInvite,
  onSendChatMessage,
  onStartVoteKick,
  onCastVoteKick,
  voice,
}: {
  socket?: GameSocket | null
  room: RoomSnapshot | null
  player: Player
  roomCode: string
  connected: boolean
  error: string | null
  isHost: boolean
  currentPlayerReady: boolean
  onReady: (ready: boolean) => void
  onStart: () => void
  onCopyInvite: () => Promise<void>
  onSendChatMessage: (input: SendChatMessageInput) => void | Promise<boolean>
  onStartVoteKick: (targetPlayerId: string) => void
  onCastVoteKick: (voteKickId: string, choice: VoteKickChoice) => void
  voice: RoomVoiceController
}) {
  return (
    <DesktopLobby
      room={room}
      player={player}
      roomCode={roomCode}
      connected={connected}
      error={error}
      isHost={isHost}
      currentPlayerReady={currentPlayerReady}
      onReady={onReady}
      onStart={onStart}
      onCopyInvite={onCopyInvite}
      voice={voice}
      renderSidePanel={(control) => (
        <DesktopChatColumn
          socket={socket}
          messages={room?.chatMessages ?? []}
          players={room?.players ?? []}
          selfPlayerId={player.id}
          error={error ?? voice.error}
          onSendMessage={onSendChatMessage}
          onStartVoteKick={onStartVoteKick}
          onCastVoteKick={onCastVoteKick}
          room={room}
          voice={voice}
          tab={control.tab}
          onTabChange={control.onTabChange}
          collapsed={control.collapsed}
          onCollapsedChange={control.onCollapsedChange}
          floating={control.floating}
        />
      )}
    />
  )
}

function GameStartIntro({
  room,
  selfPlayerId,
  phase,
  onPhaseChange,
  onFinish,
}: {
  room: RoomSnapshot
  selfPlayerId: string
  phase: "idle" | "lights" | "shuffle" | "deal" | "done"
  onPhaseChange: (
    phase: "idle" | "lights" | "shuffle" | "deal" | "done"
  ) => void
  onFinish: () => void
}) {
  const compact = useMediaQuery("(max-width: 680px)")
  const [dealtTokens, setDealtTokens] = useState<
    Array<{ id: number; left: number; top: number; delay: number }>
  >([])
  const [viewport, setViewport] = useState(() => ({
    width: typeof window === "undefined" ? 1200 : window.innerWidth,
    height: typeof window === "undefined" ? 800 : window.innerHeight,
  }))
  const playedShuffleRef = useRef(false)
  const playedDealRef = useRef(false)

  const orderedPlayers = useMemo(
    () => orderPlayersAroundSelf(room.players, selfPlayerId),
    [room.players, selfPlayerId]
  )
  const handSize = room.houseRules.startingHandSize

  useEffect(() => {
    if (typeof window === "undefined") return
    function update() {
      setViewport({ width: window.innerWidth, height: window.innerHeight })
    }
    update()
    window.addEventListener("resize", update)
    return () => window.removeEventListener("resize", update)
  }, [])

  useEffect(() => {
    if (phase !== "lights") return
    const timer = window.setTimeout(() => onPhaseChange("shuffle"), 520)
    return () => window.clearTimeout(timer)
  }, [phase, onPhaseChange])

  useEffect(() => {
    if (phase !== "shuffle") return
    if (!playedShuffleRef.current) {
      playedShuffleRef.current = true
      playShuffleSound()
    }
    const timer = window.setTimeout(() => onPhaseChange("deal"), 720)
    return () => window.clearTimeout(timer)
  }, [phase, onPhaseChange])

  useEffect(() => {
    if (phase !== "deal") return
    const tokens: Array<{
      id: number
      left: number
      top: number
      delay: number
    }> = []
    let nextId = 0
    // A full deal at a full table is 56 tokens, which is what made the intro
    // stutter. Three passes still read as "everyone is being dealt in", and
    // keep the whole thing under a second.
    const visualRounds = Math.min(handSize, DEAL_VISUAL_ROUNDS)
    for (let round = 0; round < visualRounds; round += 1) {
      orderedPlayers.forEach((candidate, seatIndex) => {
        // Deal to where the seats really are on screen.
        const seatNode = document.querySelector<HTMLElement>(
          `[data-seat-player-id="${CSS.escape(candidate.id)}"]`
        )
        const rect = seatNode?.getBoundingClientRect()
        const seat = rect
          ? {
              left: ((rect.left + rect.width / 2) / window.innerWidth) * 100,
              top: ((rect.top + 40) / window.innerHeight) * 100,
            }
          : tableSeatPosition(seatIndex, orderedPlayers.length, compact)
        tokens.push({
          id: nextId++,
          left: seat.left,
          top: seat.top,
          delay: round * 96 + seatIndex * 22,
        })
      })
    }
    setDealtTokens(tokens)

    if (!playedDealRef.current) {
      playedDealRef.current = true
      const dealSoundCount = Math.min(tokens.length, 5)
      for (let index = 0; index < dealSoundCount; index += 1) {
        window.setTimeout(() => playCardSound("draw", 1), index * 110)
      }
    }

    const total = tokens.length
    const longest = total > 0 ? tokens[total - 1].delay + 420 : 520
    const timer = window.setTimeout(() => {
      onPhaseChange("done")
      onFinish()
    }, longest)
    return () => window.clearTimeout(timer)
  }, [phase, handSize, orderedPlayers, compact, onPhaseChange, onFinish])

  if (phase === "idle" || phase === "done") return null

  return (
    <div
      className="pointer-events-none fixed inset-0 z-40 overflow-hidden"
      aria-hidden="true"
    >
      <style>
        {`
          @keyframes uno-intro-lights {
            0% { opacity: 0.86; }
            100% { opacity: 0; }
          }
          @keyframes uno-intro-shuffle-a {
            0%, 100% { transform: translate(0, 0) rotate(0deg); }
            25% { transform: translate(-46px, -10px) rotate(-12deg); }
            50% { transform: translate(38px, -8px) rotate(10deg); }
            75% { transform: translate(-22px, 6px) rotate(-6deg); }
          }
          @keyframes uno-intro-shuffle-b {
            0%, 100% { transform: translate(0, 0) rotate(0deg); }
            25% { transform: translate(48px, -6px) rotate(14deg); }
            50% { transform: translate(-44px, 8px) rotate(-11deg); }
            75% { transform: translate(20px, -4px) rotate(7deg); }
          }
          @keyframes uno-intro-deal {
            0% { opacity: 0; transform: translate(-50%, -50%) scale(0.65) rotate(-12deg); }
            12% { opacity: 1; }
            70% { opacity: 1; }
            100% { opacity: 0; transform: translate(calc(-50% + var(--uno-dx)), calc(-50% + var(--uno-dy))) scale(0.9) rotate(8deg); }
          }
        `}
      </style>

      {phase === "lights" && (
        <div
          className="absolute inset-0 bg-black"
          style={{ animation: "uno-intro-lights 520ms ease-out forwards" }}
        />
      )}

      {phase === "shuffle" && compact && (
        <div className="absolute inset-0 flex items-center justify-center">
          <div className="relative h-[102px] w-[72px]">
            {(["uno-intro-shuffle-a", "uno-intro-shuffle-b", "uno-intro-shuffle-a"] as const).map(
              (animation, index) => (
                <div
                  key={index}
                  className="absolute inset-0"
                  style={{
                    animation: `${animation} 720ms ease-in-out`,
                    animationDelay: `${[0, 80, 140][index]}ms`,
                  }}
                >
                  <UnoCard card={cardBackPlaceholder} faceDown size="sm" static />
                </div>
              )
            )}
          </div>
        </div>
      )}

      {phase === "shuffle" && !compact && (
        <div className="absolute inset-0 flex items-center justify-center">
          <div className="relative h-[170px] w-[120px]">
            {(
              [
                "uno-intro-shuffle-a",
                "uno-intro-shuffle-b",
                "uno-intro-shuffle-a",
              ] as const
            ).map((animation, index) => (
              <div
                key={index}
                className="absolute inset-0"
                style={{
                  animation: `${animation} 720ms ease-in-out`,
                  animationDelay: `${[0, 80, 140][index]}ms`,
                }}
              >
                <UnoCard card={cardBackPlaceholder} faceDown size="md" static />
              </div>
            ))}
          </div>
        </div>
      )}

      {phase === "deal" && (
        <>
          {dealtTokens.map((token) => {
            const dx = ((token.left - 50) * viewport.width) / 100
            const dy = ((token.top - 50) * viewport.height) / 100
            return (
              <div
                key={token.id}
                className="absolute top-1/2 left-1/2"
                style={{
                  width: compact ? 56 : 76,
                  height: compact ? 80 : 108,
                  marginLeft: compact ? -28 : -38,
                  marginTop: compact ? -40 : -54,
                  borderRadius: 10,
                  // Flat fill and a hairline instead of a large blurred
                  // shadow: a drop shadow on two dozen moving elements is
                  // repainted every frame and is what dropped the frame rate.
                  background: "#1c1c1c",
                  outline: "1px solid rgba(255,255,255,0.07)",
                  outlineOffset: "-1px",
                  ["--uno-dx" as string]: `${dx}px`,
                  ["--uno-dy" as string]: `${dy}px`,
                  animation: `uno-intro-deal 420ms cubic-bezier(0.22, 0.9, 0.18, 1) ${token.delay}ms forwards`,
                  opacity: 0,
                  zIndex: 30 + token.id,
                  willChange: "transform, opacity",
                  contain: "layout paint",
                }}
              />
            )
          })}
        </>
      )}
    </div>
  )
}

function RouletteFlyToHand({
  cards,
  targetPlayerId,
  isSelfTarget,
  startDelayMs = 0,
  onFlightStart,
  onDone,
}: {
  cards: Array<Card>
  targetPlayerId: string
  isSelfTarget: boolean
  startDelayMs?: number
  onFlightStart?: () => void
  onDone: () => void
}) {
  const [layout, setLayout] = useState<{
    source: { left: number; top: number; width: number; height: number }
    dest: { left: number; top: number }
  } | null>(null)

  useEffect(() => {
    if (typeof window === "undefined") return
    if (cards.length === 0) {
      onDone()
      return
    }

    const timer = window.setTimeout(() => {
      const sourceEl = document.querySelector<HTMLElement>(
        "[data-roulette-source='true']"
      )
      const handEl = isSelfTarget
        ? document.querySelector<HTMLElement>("[data-self-hand='true']")
        : null
      const destEl =
        handEl ??
        document.querySelector<HTMLElement>(
          `[data-seat-player-id="${CSS.escape(targetPlayerId)}"]`
        )

      const sourceRect = sourceEl?.getBoundingClientRect()
      const destRect = destEl?.getBoundingClientRect()

      const fallbackSource = {
        left: window.innerWidth / 2 - 160,
        top: window.innerHeight / 2 - 60,
        width: 320,
        height: 120,
      }
      const fallbackDest = isSelfTarget
        ? { left: window.innerWidth / 2, top: window.innerHeight - 120 }
        : { left: window.innerWidth / 2, top: window.innerHeight * 0.18 }

      setLayout({
        source: sourceRect
          ? {
              left: sourceRect.left,
              top: sourceRect.top,
              width: sourceRect.width,
              height: sourceRect.height,
            }
          : fallbackSource,
        dest: destRect
          ? {
              left: destRect.left + destRect.width / 2,
              top: isSelfTarget
                ? destRect.bottom - Math.min(destRect.height * 0.32, 72)
                : destRect.top + destRect.height / 2,
            }
          : fallbackDest,
      })
      onFlightStart?.()
    }, startDelayMs)

    return () => window.clearTimeout(timer)
  }, [cards, targetPlayerId, isSelfTarget, startDelayMs, onFlightStart, onDone])

  useEffect(() => {
    if (!layout) return
    if (cards.length === 0) return

    const stagger = 70
    const flightDuration = 520
    const totalMs = (cards.length - 1) * stagger + flightDuration + 60

    const timer = window.setTimeout(onDone, totalMs)
    return () => window.clearTimeout(timer)
  }, [layout, cards, onDone])

  if (!layout) return null

  const half = (cards.length - 1) / 2
  const cardWidth = 84
  const cardHeight = 118
  const gap = Math.min(
    38,
    Math.max(22, layout.source.width / Math.max(cards.length, 1))
  )
  const stagger = 70

  return (
    <div
      className="pointer-events-none fixed inset-0 z-[60]"
      aria-hidden="true"
    >
      <style>
        {`
          @keyframes uno-roulette-fly {
            0% {
              opacity: 1;
              transform: translate(-50%, -50%) translate(var(--uno-roulette-from-x), var(--uno-roulette-from-y)) rotate(var(--uno-roulette-from-rot)) scale(1);
            }
            18% {
              transform: translate(-50%, -50%) translate(var(--uno-roulette-from-x), calc(var(--uno-roulette-from-y) - 22px)) rotate(var(--uno-roulette-from-rot)) scale(1.04);
            }
            65% {
              opacity: 1;
            }
            100% {
              opacity: 0.05;
              transform: translate(-50%, -50%) translate(var(--uno-roulette-to-x), var(--uno-roulette-to-y)) rotate(var(--uno-roulette-to-rot)) scale(0.42);
            }
          }
        `}
      </style>

      {cards.map((card, index) => {
        const offset = index - half
        const fromX =
          layout.source.left + layout.source.width / 2 + offset * gap
        const fromY = layout.source.top + layout.source.height / 2
        const fromRot = offset * 4
        const toX = layout.dest.left
        const toY = layout.dest.top
        const toRot = (offset > 0 ? 12 : -12) + offset * 2
        const delay = index * stagger

        return (
          <div
            key={card.id}
            className="absolute top-0 left-0"
            style={{
              width: cardWidth,
              height: cardHeight,
              ["--uno-roulette-from-x" as string]: `${fromX}px`,
              ["--uno-roulette-from-y" as string]: `${fromY}px`,
              ["--uno-roulette-from-rot" as string]: `${fromRot}deg`,
              ["--uno-roulette-to-x" as string]: `${toX}px`,
              ["--uno-roulette-to-y" as string]: `${toY}px`,
              ["--uno-roulette-to-rot" as string]: `${toRot}deg`,
              animation: `uno-roulette-fly 520ms cubic-bezier(0.32, 0.72, 0.24, 1) ${delay}ms forwards`,
              opacity: 0,
              zIndex: 60 + index,
              willChange: "transform, opacity",
              contain: "layout paint",
            }}
          >
            <UnoCard card={card} size="sm" static />
          </div>
        )
      })}
    </div>
  )
}

/**
 * A flat stand-in for a face-down card, used only by the flight animations.
 *
 * `UnoCard` renders layered SVG art; mounting a dozen of them mid-deal was
 * what made dealing and drawing stutter. Nothing of the real card is legible
 * at flight speed, so these are plain painted divs that the compositor can
 * move without touching layout or the SVG rasteriser.
 */
function FlyingCardBack({ width, height }: { width: number; height: number }) {
  return (
    <div
      style={{
        width,
        height,
        borderRadius: Math.round(width * 0.11),
        background:
          "linear-gradient(140deg, #1d1d1d, #2b2b2b 42%, #0b0b0b), radial-gradient(circle at 50% 50%, #d81f26 0 38%, transparent 39%)",
        backgroundBlendMode: "screen",
        boxShadow: "inset 0 0 0 1px rgba(255,255,255,0.08)",
      }}
    />
  )
}

/**
 * A +10 penalty does not need ten separate cards in the air to read as "a lot"
 * — six do, and they animate without dropping frames.
 */
const DRAW_FLIGHT_STAGGER_MS = 42
/** Visual passes in the opening deal, regardless of the real hand size. */
const DEAL_VISUAL_ROUNDS = 3
function drawFlightCardCount(cardCount: number) {
  return Math.min(Math.max(cardCount, 1), 6)
}

function DeckDrawFlight({
  targetPlayerId,
  cardCount,
  onDone,
}: {
  targetPlayerId: string
  cardCount: number
  onDone: () => void
}) {
  const [layout, setLayout] = useState<{
    source: { left: number; top: number }
    dest: { left: number; top: number }
  } | null>(null)

  useEffect(() => {
    if (typeof window === "undefined") return

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const timer = window.setTimeout(onDone, 180)
      return () => window.clearTimeout(timer)
    }

    const sourceEl = document.querySelector<HTMLElement>(
      "[data-draw-pile='true']"
    )
    const destEl = document.querySelector<HTMLElement>(
      `[data-seat-player-id="${CSS.escape(targetPlayerId)}"]`
    )
    const sourceRect = sourceEl?.getBoundingClientRect()
    const destRect = destEl?.getBoundingClientRect()

    setLayout({
      source: sourceRect
        ? {
            left: sourceRect.left + sourceRect.width / 2,
            top: sourceRect.top + Math.min(sourceRect.height * 0.34, 70),
          }
        : {
            left: window.innerWidth / 2 - 90,
            top: window.innerHeight / 2,
          },
      dest: destRect
        ? {
            left: destRect.left + destRect.width / 2,
            top: destRect.top + destRect.height / 2,
          }
        : {
            left: window.innerWidth / 2,
            top: window.innerHeight * 0.18,
          },
    })
  }, [targetPlayerId, onDone])

  useEffect(() => {
    if (!layout) return
    const visibleCount = drawFlightCardCount(cardCount)
    const stagger = DRAW_FLIGHT_STAGGER_MS
    const timer = window.setTimeout(onDone, (visibleCount - 1) * stagger + 520)
    return () => window.clearTimeout(timer)
  }, [layout, cardCount, onDone])

  if (!layout) return null

  const visibleCount = drawFlightCardCount(cardCount)
  const stagger = DRAW_FLIGHT_STAGGER_MS

  return (
    <div
      className="pointer-events-none fixed inset-0 z-[58]"
      aria-hidden="true"
    >
      <style>
        {`
          @keyframes uno-deck-draw-flight {
            0% {
              opacity: 0;
              transform: translate(-50%, -50%) translate(var(--uno-draw-from-x), var(--uno-draw-from-y)) rotate(var(--uno-draw-rot-start)) scale(0.72);
            }
            12% {
              opacity: 1;
              transform: translate(-50%, -50%) translate(var(--uno-draw-from-x), calc(var(--uno-draw-from-y) - 18px)) rotate(var(--uno-draw-rot-start)) scale(0.9);
            }
            70% {
              opacity: 1;
            }
            100% {
              opacity: 0;
              transform: translate(-50%, -50%) translate(var(--uno-draw-to-x), var(--uno-draw-to-y)) rotate(var(--uno-draw-rot-end)) scale(0.28);
            }
          }
        `}
      </style>

      {Array.from({ length: visibleCount }, (_, index) => {
        const offset = index - (visibleCount - 1) / 2
        return (
          <div
            key={index}
            className="absolute top-0 left-0"
            style={{
              ["--uno-draw-from-x" as string]: `${layout.source.left + offset * 2}px`,
              ["--uno-draw-from-y" as string]: `${layout.source.top + offset * -1}px`,
              ["--uno-draw-to-x" as string]: `${layout.dest.left}px`,
              ["--uno-draw-to-y" as string]: `${layout.dest.top}px`,
              ["--uno-draw-rot-start" as string]: `${offset * 3}deg`,
              ["--uno-draw-rot-end" as string]: `${offset > 0 ? 14 : -14}deg`,
              animation: `uno-deck-draw-flight 440ms cubic-bezier(0.3, 0.72, 0.18, 1) ${
                index * stagger
              }ms forwards`,
              opacity: 0,
              zIndex: 58 + index,
              willChange: "transform, opacity",
              contain: "layout paint",
            }}
          >
            <FlyingCardBack width={58} height={82} />
          </div>
        )
      })}
    </div>
  )
}
