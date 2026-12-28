import type { SupportRequest } from "./game"
import type { GifProvider } from "./gifs"
import type { MusicTrack } from "./music"

/** `bot` messages come only from the server (the room DJ). */
export type ChatMessageKind =
  | "text"
  | "emoji"
  | "gif"
  | "preset"
  | "vote-kick"
  | "bot"
export type ChatChannel = "public" | "squad"
export type VoteKickKind = "soft" | "full"
export type VoteKickChoice = "yes" | "no"
export type VoteKickStatus = "open" | "passed" | "failed"
export type VoteKickResult = "kicked" | "full-kicked" | "not-kicked"

export type SendChatMessageInput = {
  channel?: ChatChannel
  kind: ChatMessageKind
  body: string
  gifProvider?: GifProvider
  mentionPlayerIds?: string[]
  replyToMessageId?: string
}

export type ChatMessage = {
  id: string
  playerId: string
  playerName: string
  channel: ChatChannel
  squadPlayerId?: string
  matchId?: string
  kind: ChatMessageKind
  body: string
  mentionPlayerIds: string[]
  replyToMessageId?: string
  reactions?: ChatReaction[]
  label?: string
  voteKick?: VoteKickPoll
  /** The song a DJ message is about, rendered as a track card. */
  track?: MusicTrack
  /**
   * A DJ skip: the song that was cut. `track` is then the song playing now
   * (absent when the queue ran out). `byName` is who skipped, when the
   * message is not already a reply to them.
   */
  skipped?: { track: MusicTrack; byName?: string }
  createdAt: string
}

export type VoteKickVote = {
  playerId: string
  choice: VoteKickChoice
  votedAt: string
}

export type VoteKickPoll = {
  id: string
  kind?: VoteKickKind
  initiatorPlayerId: string
  initiatorPlayerName: string
  targetPlayerId: string
  targetPlayerName: string
  status: VoteKickStatus
  result: VoteKickResult | null
  eligibleVoterIds: string[]
  votes: VoteKickVote[]
  yesCount: number
  noCount: number
  createdAt: string
  closesAt: string
  resolvedAt: string | null
}

export type PlayerSocialSnapshot = {
  squadPlayerId: string | null
  squadChatMessages: ChatMessage[]
  blockedSupportedPlayerIds: string[]
  /** Requests waiting on this player's approval, oldest first. */
  incomingSupportRequests: SupportRequest[]
  /** The request this player is currently waiting on, if any. */
  outgoingSupportRequest: SupportRequest | null
}

export type ChatGifPreset = {
  label: string
  url: string
}

export const CHAT_EMOJIS = [
  "😂",
  "😈",
  "😭",
  "🔥",
  "👀",
  "💀",
  "🤝",
  "🚫",
  "🔁",
  "🏆",
  "😬",
  "🫡",
] as const

export const CHAT_PRESETS = [
  "No mercy.",
  "That was personal.",
  "Stack it if you dare.",
  "I am definitely not holding +10.",
  "Someone check the deck.",
  "UNO energy detected.",
  "This table is cursed.",
  "I forgive nothing.",
  "Reverse psychology.",
  "+10 is a lifestyle.",
  "Caught you slipping.",
  "I respect the chaos.",
] as const

export const CHAT_GIFS = [
  {
    label: "Applause",
    url: "https://media.giphy.com/media/3o6Zt481isNVuQI1l6/giphy.gif",
  },
  {
    label: "Waiting",
    url: "https://media.giphy.com/media/l0HlBO7eyXzSZkJri/giphy.gif",
  },
  {
    label: "Mind blown",
    url: "https://media.giphy.com/media/26ufdipQqU2lhNA4g/giphy.gif",
  },
  {
    label: "Laughing",
    url: "https://media.giphy.com/media/3oEjHI8WJv4x6UPDB6/giphy.gif",
  },
  {
    label: "No way",
    url: "https://media.giphy.com/media/12XDYvMJNcmLgQ/giphy.gif",
  },
  {
    label: "Nice",
    url: "https://media.giphy.com/media/111ebonMs90YLu/giphy.gif",
  },
] as const satisfies readonly ChatGifPreset[]

export const CHAT_REACTIONS = ["👍", "❤️", "😂", "🔥", "😮", "😢"] as const
export type ChatReaction = { emoji: string; playerIds: string[] }
export type ReactToChatMessageInput = {
  messageId: string
  emoji: string
  active: boolean
}
export type ChatTypingPlayer = { playerId: string; expiresAt: number }
export type SetChatTypingInput = { typing: boolean }
