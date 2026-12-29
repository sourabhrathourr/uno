import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from "node:http"

import { createReadStream } from "node:fs"
import { Server } from "socket.io"

import type {
  ClientToServerEvents,
  CreateRoomRequest,
  InterServerEvents,
  RoomSnapshot,
  ServerToClientEvents,
  SocketData,
} from "@workspace/game"

import { RoomVoice } from "./room-voice"
import { registerPartyHandlers } from "./party-handlers"
import { GiphyService } from "./giphy"
import { MusicController } from "./dj-bot"
import { RoomMusic } from "./room-music"
import { YouTubeService } from "./youtube"
import { Lounge, TempoLookup } from "./lounge"
import { DjAudio, DjAudioError, DjBooths } from "./dj-booth"
import { ROOM_MEMORY_CLEANUP_INTERVAL_MS, RoomManager } from "./room-manager"

type IceServerConfig = {
  urls: string | string[]
  username?: string
  credential?: string
  credentialType?: "password" | "oauth"
}

const port = Number.parseInt(process.env.PORT ?? "4001", 10)
const allowedOrigins = (process.env.CORS_ORIGIN ?? "http://localhost:3000")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean)
const voiceIceServers = getConfiguredIceServers()

const gifs = new GiphyService({
  apiKey: process.env.GIPHY_API_KEY,
  countryCode: process.env.GIPHY_COUNTRY_CODE ?? "US",
  maxRequestsPerHour: Number.parseInt(
    process.env.GIPHY_REQUESTS_PER_HOUR ?? "90",
    10
  ),
  maxRequestsPerRequesterPerHour: Number.parseInt(
    process.env.GIPHY_REQUESTS_PER_PLAYER_PER_HOUR ?? "30",
    10
  ),
})
const rooms = new RoomManager({
  resolveGif: (provider, id) =>
    provider === "giphy" ? gifs.resolveApprovedGif(id) : null,
  onRoomUpdated: (code, room) => {
    void emitRoomState(code, room)
  },
  onRoomExpired: clearExpiredRoomRuntimeState,
  onChatTypingUpdated: (code, players) =>
    io.to(code).emit("room:chatTyping", players),
  onPlayerEvicted: ({ code, playerId, socketIds, reason, message }) => {
    for (const socketId of socketIds) {
      const targetSocket = io.sockets.sockets.get(socketId)
      if (!targetSocket) continue
      voice.release(targetSocket)
      booths.release(targetSocket)
      targetSocket.emit("room:evicted", {
        roomCode: code,
        reason,
        message,
      })
      targetSocket.leave(code)
      targetSocket.data.roomCode = undefined
      targetSocket.data.playerId = undefined
    }
    io.to(code).emit("world:left", { playerId })
    io.to(code).emit("room:event", {
      type: "player-left",
      playerId,
    })
  },
})

const youtube = new YouTubeService({
  apiKey: process.env.YOUTUBE_API_KEY,
  regionCode: process.env.YOUTUBE_REGION_CODE ?? process.env.GIPHY_COUNTRY_CODE,
  maxSearchesPerDay: Number.parseInt(
    process.env.YOUTUBE_SEARCHES_PER_DAY ?? "95",
    10
  ),
  maxSearchesPerRequesterPerHour: Number.parseInt(
    process.env.YOUTUBE_SEARCHES_PER_PLAYER_PER_HOUR ?? "20",
    10
  ),
})
const roomMusic = new RoomMusic({
  searchAvailable: () => youtube.configured,
  onStateChanged: (code) => emitMusicState(code),
})
const music = new MusicController({
  rooms,
  music: roomMusic,
  youtube,
  emitMusic: (code) => emitMusicState(code),
  emitRoom: (code, room) => {
    void emitRoomState(code, room)
  },
})

const lounge = new Lounge({
  tempoLookup: new TempoLookup(),
  nowPlaying: (code) => roomMusic.snapshot(code).nowPlaying,
  playerName: (code, playerId) => {
    const room = rooms.getRoom(code)
    return room.ok
      ? (room.data.players.find((player) => player.id === playerId)?.name ??
          null)
      : null
  },
})

const djAudio = new DjAudio({ binary: process.env.YT_DLP_PATH })

const httpServer = createServer(async (req, res) => {
  setCorsHeaders(req, res)

  if (req.method === "OPTIONS") {
    res.writeHead(204)
    res.end()
    return
  }

  const url = new URL(
    req.url ?? "/",
    `http://${req.headers.host ?? "localhost"}`
  )

  if (req.method === "GET" && url.pathname === "/health") {
    sendJson(req, res, 200, { ok: true })
    return
  }

  if (req.method === "GET" && url.pathname === "/voice/ice-servers") {
    sendJson(req, res, 200, { iceServers: voiceIceServers })
    return
  }

  if (req.method === "GET" && url.pathname === "/analysis/rooms") {
    sendJson(req, res, 200, { ok: true, data: rooms.getAnalysisRooms() })
    return
  }

  if (req.method === "GET" && url.pathname === "/gifs/search") {
    const roomCode = firstHeader(req.headers["x-room-code"])
    const sessionId = firstHeader(req.headers["x-player-session-id"])
    if (!rooms.hasPlayerSession(roomCode, sessionId)) {
      sendJson(req, res, 401, {
        error: {
          code: "gif-search-unauthorized",
          message: "Join the room before searching for GIFs.",
        },
      })
      return
    }
    const query = url.searchParams.get("q") ?? ""
    const offset = Number.parseInt(url.searchParams.get("offset") ?? "0", 10)
    try {
      const result = await gifs.search({
        query,
        offset,
        requesterId: sessionId,
      })
      sendJson(req, res, 200, result)
    } catch (cause) {
      console.error("GIF search failed", cause)
      sendJson(req, res, 502, {
        error: {
          code: "gif-search-unavailable",
          message: "GIF search is temporarily unavailable.",
        },
      })
    }
    return
  }

  if (req.method === "GET" && url.pathname === "/music/search") {
    const roomCode = firstHeader(req.headers["x-room-code"])
    const sessionId = firstHeader(req.headers["x-player-session-id"])
    if (!rooms.hasPlayerSession(roomCode, sessionId)) {
      sendJson(req, res, 401, {
        error: {
          code: "music-search-unauthorized",
          message: "Join the room before searching for music.",
        },
      })
      return
    }
    try {
      const results = await music.search(
        url.searchParams.get("q") ?? "",
        sessionId
      )
      sendJson(req, res, 200, { results })
    } catch (cause) {
      const message =
        cause instanceof Error
          ? cause.message
          : "Music search is temporarily unavailable."
      if (!(cause instanceof Error && "code" in cause))
        console.error("Music search failed", cause)
      sendJson(req, res, 502, {
        error: { code: "music-search-unavailable", message },
      })
    }
    return
  }

  if (req.method === "GET" && url.pathname === "/dj/audio") {
    const roomCode = firstHeader(req.headers["x-room-code"])
    const sessionId = firstHeader(req.headers["x-player-session-id"])
    if (
      !rooms.hasPlayerSession(roomCode, sessionId) ||
      !booths.isDj(roomCode, sessionId)
    ) {
      sendJson(req, res, 403, {
        error: {
          code: "dj-audio-forbidden",
          message: "Take the decks before loading songs.",
        },
      })
      return
    }
    try {
      const file = await djAudio.fileFor(url.searchParams.get("v") ?? "")
      res.writeHead(200, {
        "Content-Type": file.contentType,
        "Content-Length": file.size,
        "Cache-Control": "private, max-age=3600",
      })
      createReadStream(file.path).pipe(res)
    } catch (cause) {
      const known = cause instanceof DjAudioError
      if (!known) console.error("DJ audio failed", cause)
      sendJson(req, res, known && cause.code === "unavailable" ? 503 : 502, {
        error: {
          code: "dj-audio-failed",
          message: known
            ? cause.message
            : "Couldn't get that song. Try another.",
        },
      })
    }
    return
  }

  const roomMatch = url.pathname.match(/^\/rooms\/([A-Za-z0-9]{6})$/)
  if (req.method === "GET" && roomMatch) {
    const result = rooms.getRoom(roomMatch[1] ?? "")
    sendJson(req, res, result.ok ? 200 : 404, result)
    return
  }

  if (req.method === "POST" && url.pathname === "/rooms/invite") {
    sendJson(req, res, 201, rooms.createInviteRoom())
    return
  }

  if (req.method === "POST" && url.pathname === "/rooms") {
    const body = await readJson<CreateRoomRequest>(req)
    if (!body.ok) {
      sendJson(req, res, 400, {
        ok: false,
        error: {
          code: "invalid-json",
          message: "Request body must be valid JSON.",
        },
      })
      return
    }

    const result = rooms.createRoom(body.data)
    sendJson(req, res, result.ok ? 201 : 400, result)
    return
  }

  sendJson(req, res, 404, {
    ok: false,
    error: { code: "not-found", message: "Route not found." },
  })
})

const io = new Server<
  ClientToServerEvents,
  ServerToClientEvents,
  InterServerEvents,
  SocketData
>(httpServer, {
  cors: {
    origin: allowedOrigins,
    methods: ["GET", "POST"],
  },
})

const voice = new RoomVoice(io)
const booths = new DjBooths(io, (roomCode, playerId) => {
  const room = rooms.getRoom(roomCode)
  return room.ok
    ? (room.data.players.find((player) => player.id === playerId)?.name ?? null)
    : null
})

io.on("connection", (socket) => {
  voice.attach(socket)
  lounge.attach(socket)
  booths.attach(socket)
  registerPartyHandlers(socket, rooms, (code, room) => {
    void emitRoomState(code, room)
  })
  socket.on("room:join", (input, ack) => {
    const result = rooms.joinRoom(input)
    if (!result.ok) {
      ack(result)
      return
    }

    const previousRoomCode = socket.data.roomCode
    const previousPlayerId = socket.data.playerId
    const changedSeat =
      previousRoomCode &&
      previousPlayerId &&
      (previousRoomCode !== result.data.room.code ||
        previousPlayerId !== result.data.player.id)

    if (changedSeat) {
      voice.release(socket)
      booths.release(socket)
      const previousSnapshot = rooms.unregisterConnection(
        previousRoomCode,
        previousPlayerId,
        socket.id
      )
      if (previousRoomCode !== result.data.room.code)
        socket.leave(previousRoomCode)
      if (previousSnapshot)
        void emitRoomState(previousRoomCode, previousSnapshot)
    }

    socket.data.roomCode = result.data.room.code
    socket.data.playerId = result.data.player.id
    socket.data.sessionId = input.sessionId
    socket.join(result.data.room.code)

    const snapshot = rooms.registerConnection(
      result.data.room.code,
      result.data.player.id,
      socket.id
    )

    const room = snapshot ?? result.data.room
    const playerGame = rooms.getPlayerGame(room.code, result.data.player.id)
    const playerSocial = rooms.getPlayerSocial(room.code, result.data.player.id)
    voice.sendStates(socket)
    ack({
      ok: true,
      data: {
        room,
        player: result.data.player,
        isNewPlayer: result.data.isNewPlayer,
        playerGame,
        playerSocial,
        chatTyping: rooms.getChatTyping(room.code),
      },
    })
    socket.emit("room:chatTyping", rooms.getChatTyping(room.code))
    socket.emit("music:state", music.snapshot(room.code))
    void emitRoomState(room.code, room)

    if (result.data.isNewPlayer) {
      io.to(room.code).emit("room:event", {
        type: "player-joined",
        playerId: result.data.player.id,
        playerName: result.data.player.name,
      })
    }
  })

  socket.on("room:setReady", (input, ack) => {
    const roomCode = socket.data.roomCode
    const playerId = socket.data.playerId
    if (!roomCode || !playerId) {
      ack({
        ok: false,
        error: {
          code: "not-joined",
          message: "Join a room before changing readiness.",
        },
      })
      return
    }

    const result = rooms.setReady(roomCode, playerId, input.ready)
    ack(result)
    if (result.ok) {
      void emitRoomState(roomCode, result.data)
      io.to(roomCode).emit("room:event", {
        type: "player-ready-changed",
        playerId,
        ready: input.ready,
      })
    }
  })

  socket.on("room:start", (ack) => {
    const roomCode = socket.data.roomCode
    const playerId = socket.data.playerId
    if (!roomCode || !playerId) {
      ack({
        ok: false,
        error: { code: "not-joined", message: "Join a room before starting." },
      })
      return
    }

    const result = rooms.startRoom(roomCode, playerId)
    ack(result)
    if (result.ok) {
      void emitRoomState(roomCode, result.data)
      io.to(roomCode).emit("room:event", { type: "room-started" })
    }
  })

  socket.on("room:restart", (ack) => {
    const roomCode = socket.data.roomCode
    const playerId = socket.data.playerId
    if (!roomCode || !playerId) {
      ack({
        ok: false,
        error: {
          code: "not-joined",
          message: "Join a room before restarting.",
        },
      })
      return
    }

    const result = rooms.restartRoom(roomCode, playerId)
    ack(result)
    if (result.ok) {
      void emitRoomState(roomCode, result.data)
      io.to(roomCode).emit("room:event", { type: "room-restarted" })
    }
  })

  socket.on("room:setSeatOrder", (input, ack) => {
    const roomCode = socket.data.roomCode
    const playerId = socket.data.playerId
    const result = withJoinedPlayer(socket.data, (code, id) =>
      rooms.setSeatOrder(code, id, input)
    )
    ack(result)
    if (result.ok && roomCode && playerId) {
      void emitRoomState(result.data.code, result.data)
      io.to(roomCode).emit("room:event", { type: "seating-changed", playerId })
    }
  })

  socket.on("room:sendChatMessage", (input, ack) => {
    const result = withJoinedPlayer(socket.data, (roomCode, playerId) =>
      rooms.sendChatMessage(roomCode, playerId, input)
    )
    ack(result)
    if (!result.ok) return
    void emitRoomState(result.data.code, result.data)

    // A public text message that starts with @DJ is a music command. Public
    // messages are appended last, so the sender's message is the final one.
    const playerId = socket.data.playerId
    const sent = result.data.chatMessages.at(-1)
    if (
      (input.channel ?? "public") === "public" &&
      input.kind === "text" &&
      playerId &&
      sent?.playerId === playerId &&
      sent.kind === "text"
    ) {
      void music
        .handleChatMessage(
          result.data.code,
          playerId,
          sent,
          result.data.players
        )
        .catch((cause) => console.error("DJ command failed", cause))
    }
  })

  socket.on("music:get", (ack) => {
    const { roomCode, playerId } = socket.data
    if (!roomCode || !playerId) {
      ack({
        ok: false,
        error: { code: "not-joined", message: "Join a room first." },
      })
      return
    }
    ack({ ok: true, data: music.snapshot(roomCode) })
  })

  socket.on("music:enqueue", (input, ack) => {
    const actor = joinedActor(socket.data)
    if (!actor) return ack(notJoinedResult())
    if (!input || typeof input.videoId !== "string") {
      return ack({
        ok: false,
        error: { code: "music-invalid", message: "Choose a song first." },
      })
    }
    void music
      .enqueueVideo(
        actor,
        input.videoId,
        input.playNow ? "now" : input.playNext ? "next" : "end"
      )
      .then(ack)
      .catch((cause) => {
        console.error("Music enqueue failed", cause)
        ack({
          ok: false,
          error: { code: "music-failed", message: "Couldn't queue that song." },
        })
      })
  })

  socket.on("music:control", (input, ack) => {
    const actor = joinedActor(socket.data)
    if (!actor) return ack(notJoinedResult())
    ack(music.control(actor, input?.action))
  })

  socket.on("music:seek", (input, ack) => {
    const actor = joinedActor(socket.data)
    if (!actor) return ack(notJoinedResult())
    ack(music.seek(actor, Number(input?.positionSec)))
  })

  socket.on("music:like", (input, ack) => {
    const actor = joinedActor(socket.data)
    if (!actor) return ack(notJoinedResult())
    ack(music.like(actor, String(input?.videoId ?? ""), input?.liked === true))
  })

  socket.on("music:remove", (input, ack) => {
    const actor = joinedActor(socket.data)
    if (!actor) return ack(notJoinedResult())
    ack(music.remove(actor, String(input?.queueId ?? "")))
  })

  socket.on("music:ended", (input) => {
    const actor = joinedActor(socket.data)
    if (actor && typeof input?.queueId === "string")
      music.reportEnded(actor, input.queueId)
  })

  socket.on("music:unplayable", (input) => {
    const actor = joinedActor(socket.data)
    if (actor && typeof input?.queueId === "string")
      music.reportUnplayable(actor, input.queueId)
  })

  socket.on("room:reactToChatMessage", (input, ack) => {
    const result = withJoinedPlayer(socket.data, (code, playerId) =>
      rooms.reactToChatMessage(code, playerId, input)
    )
    ack(result)
    if (result.ok) void emitRoomState(result.data.code, result.data)
  })
  socket.on("room:getChatTyping", (ack) => {
    const { roomCode, playerId } = socket.data
    if (!roomCode || !playerId) {
      ack({
        ok: false,
        error: { code: "not-joined", message: "Join a room first." },
      })
      return
    }
    ack({ ok: true, data: rooms.getChatTyping(roomCode) })
  })
  socket.on("room:setChatTyping", (input, ack) => {
    const { roomCode, playerId } = socket.data
    if (!roomCode || !playerId) {
      ack({
        ok: false,
        error: { code: "not-joined", message: "Join a room first." },
      })
      return
    }
    ack(rooms.setChatTyping(roomCode, playerId, input?.typing))
  })

  socket.on("room:startVoteKick", (input, ack) => {
    const result = withJoinedPlayer(socket.data, (roomCode, playerId) =>
      rooms.startVoteKick(roomCode, playerId, input.targetPlayerId)
    )
    ack(result)
    if (result.ok) void emitRoomState(result.data.code, result.data)
  })

  socket.on("room:castVoteKick", (input, ack) => {
    const result = withJoinedPlayer(socket.data, (roomCode, playerId) =>
      rooms.castVoteKick(roomCode, playerId, input.voteKickId, input.choice)
    )
    ack(result)
    if (result.ok) void emitRoomState(result.data.code, result.data)
  })

  socket.on("game:playCards", (input, ack) => {
    const result = withJoinedPlayer(socket.data, (roomCode, playerId) =>
      rooms.playCards(roomCode, playerId, input)
    )
    ack(result)
    if (result.ok) void emitRoomState(result.data.code, result.data)
  })

  socket.on("game:stageCards", (input, ack) => {
    const result = withJoinedPlayer(socket.data, (roomCode, playerId) =>
      rooms.stageCards(roomCode, playerId, input)
    )
    ack(result)
    if (result.ok) void emitRoomState(result.data.code, result.data)
  })

  socket.on("game:drawOne", (ack) => {
    const result = withJoinedPlayer(socket.data, (roomCode, playerId) =>
      rooms.drawOne(roomCode, playerId)
    )
    ack(result)
    if (result.ok) void emitRoomState(result.data.code, result.data)
  })

  socket.on("game:endTurn", (ack) => {
    const result = withJoinedPlayer(socket.data, (roomCode, playerId) =>
      rooms.endTurn(roomCode, playerId)
    )
    ack(result)
    if (result.ok) void emitRoomState(result.data.code, result.data)
  })

  socket.on("game:takeDrawPenalty", (ack) => {
    const result = withJoinedPlayer(socket.data, (roomCode, playerId) =>
      rooms.takeDrawPenalty(roomCode, playerId)
    )
    ack(result)
    if (result.ok) void emitRoomState(result.data.code, result.data)
  })

  socket.on("game:drawRouletteCard", (ack) => {
    const result = withJoinedPlayer(socket.data, (roomCode, playerId) =>
      rooms.drawRouletteCard(roomCode, playerId)
    )
    ack(result)
    if (result.ok) void emitRoomState(result.data.code, result.data)
  })

  socket.on("game:catchUno", (input, ack) => {
    const result = withJoinedPlayer(socket.data, (roomCode, playerId) =>
      rooms.catchUno(roomCode, playerId, input)
    )
    ack(result)
    if (result.ok) void emitRoomState(result.data.code, result.data)
  })

  socket.on("game:supportPlayer", (input, ack) => {
    const result = withJoinedPlayer(socket.data, (roomCode, playerId) =>
      rooms.supportPlayer(roomCode, playerId, input.supportedPlayerId)
    )
    ack(result)
    if (result.ok) void emitRoomState(result.data.code, result.data)
  })

  socket.on("game:kickSupporter", (input, ack) => {
    const result = withJoinedPlayer(socket.data, (roomCode, playerId) =>
      rooms.kickSupporter(roomCode, playerId, input.supporterPlayerId)
    )
    ack(result)
    if (result.ok) void emitRoomState(result.data.code, result.data)
  })

  socket.on("game:requestSupport", (input, ack) => {
    const result = withJoinedPlayer(socket.data, (roomCode, playerId) =>
      rooms.requestSupport(roomCode, playerId, input.supportedPlayerId)
    )
    ack(result)
    if (result.ok) void emitRoomState(result.data.code, result.data)
  })

  socket.on("game:respondSupportRequest", (input, ack) => {
    const result = withJoinedPlayer(socket.data, (roomCode, playerId) =>
      rooms.respondToSupportRequest(
        roomCode,
        playerId,
        input.supporterPlayerId,
        Boolean(input.approve)
      )
    )
    ack(result)
    if (result.ok) void emitRoomState(result.data.code, result.data)
  })

  socket.on("game:sendAvatarEmojiReaction", (input, ack) => {
    const result = withJoinedPlayer(socket.data, (roomCode, playerId) =>
      rooms.sendAvatarEmojiReaction(roomCode, playerId, input)
    )
    ack(result)
    if (result.ok) void emitRoomState(result.data.code, result.data)
  })

  socket.on("game:getSupportView", (ack) => {
    const roomCode = socket.data.roomCode
    const playerId = socket.data.playerId
    if (!roomCode || !playerId) {
      ack({
        ok: false,
        error: { code: "not-joined", message: "Join a room first." },
      })
      return
    }
    ack({ ok: true, data: rooms.getSupportView(roomCode, playerId) })
  })

  socket.on("game:spectatePlayer", (input, ack) => {
    const roomCode = socket.data.roomCode
    const playerId = socket.data.playerId
    if (!roomCode || !playerId) {
      ack({
        ok: false,
        error: { code: "not-joined", message: "Join a room first." },
      })
      return
    }

    ack({
      ok: true,
      data: rooms.getSpectatorView(roomCode, playerId, input.targetPlayerId),
    })
  })

  socket.on("disconnect", () => {
    const roomCode = socket.data.roomCode
    const playerId = socket.data.playerId
    if (!roomCode || !playerId) return

    const snapshot = rooms.unregisterConnection(roomCode, playerId, socket.id)
    if (snapshot) {
      void emitRoomState(roomCode, snapshot)
    }
  })
})

const roomCleanupInterval = setInterval(() => {
  rooms.pruneExpiredRooms()
}, ROOM_MEMORY_CLEANUP_INTERVAL_MS)
roomCleanupInterval.unref()

httpServer.listen(port, () => {
  console.log(`UNO No Mercy server listening on http://localhost:${port}`)
})

function setCorsHeaders(req: IncomingMessage, res: ServerResponse) {
  const origin = req.headers.origin
  const allowedOrigin =
    origin && allowedOrigins.includes(origin) ? origin : allowedOrigins[0]

  res.setHeader(
    "Access-Control-Allow-Origin",
    allowedOrigin ?? "http://localhost:3000"
  )
  res.setHeader("Vary", "Origin")
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS")
  res.setHeader(
    "Access-Control-Allow-Headers",
    "Content-Type, X-Room-Code, X-Player-Session-Id"
  )
}

function firstHeader(value: string | Array<string> | undefined): string {
  return Array.isArray(value) ? (value[0] ?? "") : (value ?? "")
}

function clearExpiredRoomRuntimeState(roomCode: string) {
  voice.clearRoom(roomCode)
  roomMusic.clearRoom(roomCode)
  lounge.clearRoom(roomCode)
  booths.clearRoom(roomCode)
  io.to(roomCode).emit("room:error", {
    code: "room-expired",
    message: "This room expired after 7 days of inactivity.",
  })
  io.in(roomCode).socketsLeave(roomCode)
}

function sendJson(
  req: IncomingMessage,
  res: ServerResponse,
  statusCode: number,
  data: unknown
) {
  setCorsHeaders(req, res)
  res.writeHead(statusCode, { "Content-Type": "application/json" })
  res.end(JSON.stringify(data))
}

async function readJson<T>(req: IncomingMessage): Promise<
  | {
      ok: true
      data: T
    }
  | {
      ok: false
    }
> {
  try {
    const chunks: Buffer[] = []
    for await (const chunk of req) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
    }

    const raw = Buffer.concat(chunks).toString("utf8")
    return {
      ok: true,
      data: raw ? (JSON.parse(raw) as T) : ({} as T),
    }
  } catch {
    return { ok: false }
  }
}

async function emitRoomState(roomCode: string, room?: RoomSnapshot) {
  const snapshot = room ?? rooms.getRoom(roomCode)
  if ("ok" in snapshot && !snapshot.ok) return

  const roomSnapshot = "ok" in snapshot ? snapshot.data : snapshot
  io.to(roomCode).emit("room:snapshot", roomSnapshot)

  const sockets = await io.in(roomCode).fetchSockets()
  for (const client of sockets) {
    const playerId = client.data.playerId
    if (!playerId) continue

    const playerGame = rooms.getPlayerGame(roomCode, playerId)
    if (playerGame) client.emit("game:playerState", playerGame)
    const playerSocial = rooms.getPlayerSocial(roomCode, playerId)
    if (playerSocial) client.emit("room:playerSocial", playerSocial)
  }
}

function emitMusicState(roomCode: string) {
  io.to(roomCode).emit("music:state", music.snapshot(roomCode))
}

function joinedActor(data: SocketData) {
  const { roomCode, playerId, sessionId } = data
  return roomCode && playerId ? { code: roomCode, playerId, sessionId } : null
}

function notJoinedResult() {
  return {
    ok: false as const,
    error: { code: "not-joined", message: "Join a room first." },
  }
}

function getConfiguredIceServers(): IceServerConfig[] {
  const rawServers = (
    process.env.RTC_ICE_SERVERS ?? process.env.VITE_RTC_ICE_SERVERS
  )?.trim()
  if (rawServers) {
    try {
      const parsedServers = normalizeIceServers(JSON.parse(rawServers))
      if (parsedServers.length > 0) return parsedServers
    } catch (cause) {
      console.error("Invalid RTC_ICE_SERVERS value", cause)
    }
  }

  const meteredUsername = process.env.METERED_TURN_USERNAME?.trim()
  const meteredCredential = process.env.METERED_TURN_CREDENTIAL?.trim()
  if (meteredUsername && meteredCredential) {
    const host = (
      process.env.METERED_TURN_HOST ?? "global.relay.metered.ca"
    ).trim()
    return [
      { urls: "stun:stun.relay.metered.ca:80" },
      {
        urls: `turn:${host}:80`,
        username: meteredUsername,
        credential: meteredCredential,
      },
      {
        urls: `turn:${host}:80?transport=tcp`,
        username: meteredUsername,
        credential: meteredCredential,
      },
      {
        urls: `turn:${host}:443`,
        username: meteredUsername,
        credential: meteredCredential,
      },
      {
        urls: `turns:${host}:443?transport=tcp`,
        username: meteredUsername,
        credential: meteredCredential,
      },
    ]
  }

  return [{ urls: "stun:stun.l.google.com:19302" }]
}

function normalizeIceServers(value: unknown): IceServerConfig[] {
  if (!Array.isArray(value)) return []

  return value.flatMap((server) => {
    if (!server || typeof server !== "object" || !("urls" in server)) return []

    const urls = server.urls
    const normalizedUrls =
      typeof urls === "string"
        ? urls
        : Array.isArray(urls) && urls.every((url) => typeof url === "string")
          ? urls
          : null
    if (!normalizedUrls) return []

    const username =
      "username" in server && typeof server.username === "string"
        ? server.username
        : undefined
    const credential =
      "credential" in server && typeof server.credential === "string"
        ? server.credential
        : undefined
    const credentialType =
      "credentialType" in server &&
      (server.credentialType === "password" ||
        server.credentialType === "oauth")
        ? server.credentialType
        : undefined

    return [{ urls: normalizedUrls, username, credential, credentialType }]
  })
}

function withJoinedPlayer<T>(
  data: SocketData,
  command: (roomCode: string, playerId: string) => T
): T | { ok: false; error: { code: string; message: string } } {
  const roomCode = data.roomCode
  const playerId = data.playerId
  if (!roomCode || !playerId) {
    return {
      ok: false,
      error: { code: "not-joined", message: "Join a room first." },
    }
  }

  return command(roomCode, playerId)
}
