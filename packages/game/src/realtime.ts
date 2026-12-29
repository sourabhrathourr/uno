import type {
  OfferBlindTradeInput,
  RespondBlindTradeInput,
  CancelBlindTradeInput,
  ResolveLastGiftInput,
  CatchUnoInput,
  Direction,
  PlayerGameSnapshot,
  PlayCardsInput,
  SendAvatarEmojiReactionInput,
  StageCardsInput,
} from "./game"
import type { VoteKickChoice } from "./chat"

export type SpectatePlayerInput = {
  targetPlayerId: string
}
export type SupportPlayerInput = {
  supportedPlayerId: string
}
export type KickSupporterInput = {
  supporterPlayerId: string
}
export type RequestSupportInput = {
  supportedPlayerId: string
}
export type RespondSupportRequestInput = {
  supporterPlayerId: string
  approve: boolean
}
export type SetSeatOrderInput = {
  /** Every seated player id, in the seating order they should take. */
  playerOrder: string[]
  direction: Direction
}
export type StartVoteKickInput = {
  targetPlayerId: string
}
export type CastVoteKickInput = {
  voteKickId: string
  choice: VoteKickChoice
}
import type {
  PlayerSocialSnapshot,
  SendChatMessageInput,
  ReactToChatMessageInput,
  ChatTypingPlayer,
  SetChatTypingInput,
} from "./chat"
import type { HouseRules, Player, RoomSnapshot } from "./rooms"
import type {
  MusicControlInput,
  MusicEnqueueInput,
  MusicLikeInput,
  MusicRemoveInput,
  MusicSeekInput,
  MusicTrackReportInput,
  RoomMusicSnapshot,
} from "./music"
import type {
  WorldLeftEvent,
  WorldMoveInput,
  WorldMovedEvent,
  WorldTempo,
  WorldTempoGetInput,
  WorldTempoTapInput,
} from "./world"
import type {
  DjBlastEvent,
  DjBooth,
  DjSignalEvent,
  DjSignalInput,
  DjStatusInput,
} from "./dj"

export type GameError = {
  code: string
  message: string
}

export type CommandResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: GameError }

export type CreateRoomRequest = {
  playerName: string
  sessionId: string
  houseRules?: Partial<HouseRules>
}

export type CreateRoomResponse = {
  room: RoomSnapshot
  player: Player
}

/**
 * A room opened on someone else's behalf, such as by a chat assistant sharing
 * a link. It starts empty, and the first player to join becomes the host.
 */
export type CreateInviteRoomResponse = {
  room: RoomSnapshot
}

export type JoinRoomInput = {
  code: string
  playerName: string
  sessionId: string
}

export type JoinRoomResponse = {
  room: RoomSnapshot
  player: Player
  isNewPlayer: boolean
  playerGame?: PlayerGameSnapshot | null
  playerSocial?: PlayerSocialSnapshot | null
  chatTyping?: ChatTypingPlayer[]
}

export type ReadyInput = {
  ready: boolean
}

export type VoiceSignal = { exchangeId?: string } & (
  | {
      type: "offer"
      sdp: string
    }
  | {
      type: "answer"
      sdp: string
    }
  | {
      type: "ice-candidate"
      candidate: unknown
    }
  | {
      type: "leave"
    }
)

export type VoiceSignalInput = {
  targetSessionId?: string
  targetPlayerId: string
  signal: VoiceSignal
}

export type VoiceSignalEvent = VoiceSignalInput & {
  fromSessionId?: string
  fromPlayerId: string
}

export type VoiceStateInput = {
  voiceSessionId?: string
  enabled: boolean
  muted: boolean
  speaking: boolean
}

export type VoiceStateEvent = VoiceStateInput & {
  voiceSessionId?: string
  playerId: string
}

export type RoomEvent =
  | {
      type: "player-joined"
      playerId: string
      playerName: string
    }
  | {
      type: "player-left"
      playerId: string
    }
  | {
      type: "player-ready-changed"
      playerId: string
      ready: boolean
    }
  | {
      type: "room-started"
    }
  | {
      type: "room-restarted"
    }
  | {
      type: "seating-changed"
      playerId: string
    }
  | {
      type: "game-updated"
    }

export type ClientToServerEvents = {
  "room:join": (
    input: JoinRoomInput,
    ack: (result: CommandResult<JoinRoomResponse>) => void
  ) => void
  "room:setReady": (
    input: ReadyInput,
    ack: (result: CommandResult<RoomSnapshot>) => void
  ) => void
  "room:start": (ack: (result: CommandResult<RoomSnapshot>) => void) => void
  "room:restart": (ack: (result: CommandResult<RoomSnapshot>) => void) => void
  "room:setSeatOrder": (
    input: SetSeatOrderInput,
    ack: (result: CommandResult<RoomSnapshot>) => void
  ) => void
  "room:sendChatMessage": (
    input: SendChatMessageInput,
    ack: (result: CommandResult<RoomSnapshot>) => void
  ) => void
  "room:reactToChatMessage": (
    input: ReactToChatMessageInput,
    ack: (result: CommandResult<RoomSnapshot>) => void
  ) => void
  "room:getChatTyping": (
    ack: (result: CommandResult<ChatTypingPlayer[]>) => void
  ) => void
  "room:setChatTyping": (
    input: SetChatTypingInput,
    ack: (result: CommandResult<null>) => void
  ) => void
  "room:startVoteKick": (
    input: StartVoteKickInput,
    ack: (result: CommandResult<RoomSnapshot>) => void
  ) => void
  "room:castVoteKick": (
    input: CastVoteKickInput,
    ack: (result: CommandResult<RoomSnapshot>) => void
  ) => void
  "music:get": (ack: (result: CommandResult<RoomMusicSnapshot>) => void) => void
  "music:enqueue": (
    input: MusicEnqueueInput,
    ack: (result: CommandResult<RoomMusicSnapshot>) => void
  ) => void
  "music:control": (
    input: MusicControlInput,
    ack: (result: CommandResult<RoomMusicSnapshot>) => void
  ) => void
  "music:remove": (
    input: MusicRemoveInput,
    ack: (result: CommandResult<RoomMusicSnapshot>) => void
  ) => void
  /** Moves the current song to a position, for everyone. */
  "music:seek": (
    input: MusicSeekInput,
    ack: (result: CommandResult<RoomMusicSnapshot>) => void
  ) => void
  /** Likes or unlikes a song for this room, so others see who liked it. */
  "music:like": (
    input: MusicLikeInput,
    ack: (result: CommandResult<RoomMusicSnapshot>) => void
  ) => void
  /** A client's player reached the end of the current track. */
  "music:ended": (input: MusicTrackReportInput) => void
  /** A client's player cannot play the current track (blocked embed, removed). */
  "music:unplayable": (input: MusicTrackReportInput) => void
  /** Where this player's lounge avatar is. Relayed to the room, not stored. */
  "world:move": (input: WorldMoveInput) => void
  /** This player closed the lounge. */
  "world:leave": () => void
  /** Sets the room's beat grid for a song from someone tapping along. */
  "world:tapTempo": (input: WorldTempoTapInput) => void
  /** The best known beat grid for a song: tapped, looked up, or none. */
  "world:getTempo": (
    input: WorldTempoGetInput,
    ack: (result: CommandResult<WorldTempo | null>) => void
  ) => void
  /** Who is on the lounge decks, if anyone. */
  "dj:getBooth": (ack: (result: CommandResult<DjBooth | null>) => void) => void
  /** Take the free decks. */
  "dj:take": (ack: (result: CommandResult<DjBooth>) => void) => void
  /** Step off the decks. */
  "dj:leave": () => void
  /** The DJ's decks started, stopped or changed song. */
  "dj:status": (input: DjStatusInput) => void
  /** WebRTC handshake between the DJ and one listener (by socket). */
  "dj:signal": (input: DjSignalInput) => void
  /** The DJ fires (or stops) the stage's CO2 cannons. */
  "dj:blast": (input: DjBlastEvent) => void
  "voice:join": (
    ack: (
      result: CommandResult<{ sessionId: string; states: VoiceStateEvent[] }>
    ) => void
  ) => void
  "voice:requestStates": () => void
  "voice:setState": (input: VoiceStateInput) => void
  "voice:signal": (input: VoiceSignalInput) => void
  "game:offerBlindTrade": (
    input: OfferBlindTradeInput,
    ack: (result: CommandResult<RoomSnapshot>) => void
  ) => void
  "game:respondBlindTrade": (
    input: RespondBlindTradeInput,
    ack: (result: CommandResult<RoomSnapshot>) => void
  ) => void
  "game:cancelBlindTrade": (
    input: CancelBlindTradeInput,
    ack: (result: CommandResult<RoomSnapshot>) => void
  ) => void
  "game:resolveLastGift": (
    input: ResolveLastGiftInput,
    ack: (result: CommandResult<RoomSnapshot>) => void
  ) => void
  "game:playCards": (
    input: PlayCardsInput,
    ack: (result: CommandResult<RoomSnapshot>) => void
  ) => void
  "game:stageCards": (
    input: StageCardsInput,
    ack: (result: CommandResult<RoomSnapshot>) => void
  ) => void
  "game:drawOne": (ack: (result: CommandResult<RoomSnapshot>) => void) => void
  "game:endTurn": (ack: (result: CommandResult<RoomSnapshot>) => void) => void
  "game:takeDrawPenalty": (
    ack: (result: CommandResult<RoomSnapshot>) => void
  ) => void
  "game:drawRouletteCard": (
    ack: (result: CommandResult<RoomSnapshot>) => void
  ) => void
  "game:catchUno": (
    input: CatchUnoInput,
    ack: (result: CommandResult<RoomSnapshot>) => void
  ) => void
  "game:supportPlayer": (
    input: SupportPlayerInput,
    ack: (result: CommandResult<RoomSnapshot>) => void
  ) => void
  "game:kickSupporter": (
    input: KickSupporterInput,
    ack: (result: CommandResult<RoomSnapshot>) => void
  ) => void
  "game:requestSupport": (
    input: RequestSupportInput,
    ack: (result: CommandResult<RoomSnapshot>) => void
  ) => void
  "game:respondSupportRequest": (
    input: RespondSupportRequestInput,
    ack: (result: CommandResult<RoomSnapshot>) => void
  ) => void
  "game:sendAvatarEmojiReaction": (
    input: SendAvatarEmojiReactionInput,
    ack: (result: CommandResult<RoomSnapshot>) => void
  ) => void
  "game:getSupportView": (
    ack: (result: CommandResult<PlayerGameSnapshot | null>) => void
  ) => void
  "game:spectatePlayer": (
    input: SpectatePlayerInput,
    ack: (result: CommandResult<PlayerGameSnapshot | null>) => void
  ) => void
}

export type RoomEvictedEvent = {
  roomCode: string
  reason: "full-kicked"
  message: string
}

export type ServerToClientEvents = {
  "room:snapshot": (snapshot: RoomSnapshot) => void
  "game:playerState": (snapshot: PlayerGameSnapshot) => void
  "room:chatTyping": (players: ChatTypingPlayer[]) => void
  "room:playerSocial": (snapshot: PlayerSocialSnapshot) => void
  "room:event": (event: RoomEvent) => void
  "room:evicted": (event: RoomEvictedEvent) => void
  "voice:unavailable": (error: GameError) => void
  "voice:state": (event: VoiceStateEvent) => void
  "voice:signal": (event: VoiceSignalEvent) => void
  "room:error": (error: GameError) => void
  "music:state": (snapshot: RoomMusicSnapshot) => void
  "world:moved": (event: WorldMovedEvent) => void
  "world:left": (event: WorldLeftEvent) => void
  "world:tempo": (tempo: WorldTempo) => void
  "dj:booth": (booth: DjBooth | null) => void
  "dj:signal": (event: DjSignalEvent) => void
  "dj:blast": (event: DjBlastEvent) => void
}

export type InterServerEvents = Record<string, never>

export type SocketData = {
  roomCode?: string
  playerId?: string
  sessionId?: string
}
