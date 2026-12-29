import { act } from "react"
import { createRoot } from "react-dom/client"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import {
  createDefaultHouseRules,
  createGame,
  projectPlayerGame,
  projectPublicGame,
  voteKickPlayer,
} from "@workspace/game"
import { Route } from "../routes/room.$roomCode"
import {
  EvictedFromRoomScreen,
  VoteKickPollBubble,
  VoteKickTargetTray,
  voteKickTargetsForRoom,
} from "./vote-kick"
import type { Root } from "react-dom/client"
import type { Player, RoomSnapshot, VoteKickPoll } from "@workspace/game"

const socketHandlers = vi.hoisted(
  () => new Map<string, Set<(...args: Array<unknown>) => void>>()
)
const fixture = vi.hoisted(() => ({
  roomCode: "KICK01",
  join: {} as object,
  joinError: null as { code: string; message: string } | null,
}))

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: object) => ({
    ...options,
    useParams: () => ({ roomCode: fixture.roomCode }),
  }),
}))
vi.mock("@/lib/realtime", () => {
  const socket = {
    connected: true,
    id: "kick-socket",
    connect: vi.fn(),
    on: vi.fn((event: string, fn: (...args: Array<unknown>) => void) => {
      const set = socketHandlers.get(event) ?? new Set()
      set.add(fn)
      socketHandlers.set(event, set)
    }),
    off: vi.fn((event: string, fn: (...args: Array<unknown>) => void) => {
      socketHandlers.get(event)?.delete(fn)
    }),
    emit: vi.fn((event: string, ...args: Array<unknown>) => {
      const ack = args.at(-1)
      if (typeof ack !== "function") return
      if (event === "room:join") {
        if (fixture.joinError) {
          ack({ ok: false, error: fixture.joinError })
        } else {
          ack({ ok: true, data: fixture.join })
        }
      }
    }),
    timeout: () => ({ volatile: { emit: vi.fn() } }),
    volatile: { emit: vi.fn() },
  }
  return {
    getGameSocket: () => socket,
    getRoomPreview: () => new Promise(() => {}),
    searchGifs: vi.fn(),
  }
})
vi.mock("@/lib/use-room-voice", () => ({
  useRoomVoice: () => ({
    enabled: false,
    connecting: false,
    muted: false,
    error: null,
    voiceStates: {},
    remoteStreamsByPlayerId: {},
    connectionIssues: {},
  }),
  logRoomVoiceDebug: vi.fn(),
}))
vi.mock("@/lib/sound", () => ({
  playFx: vi.fn(),
  playCardSound: vi.fn(),
  playShuffleSound: vi.fn(),
  playTurnAlert: vi.fn(),
  playWinnerSound: vi.fn(),
  isSfxEnabled: () => false,
  setSfxEnabled: vi.fn(),
  startSoundSystem: vi.fn(),
}))
vi.mock("@/components/voice-filter-picker", () => ({
  VoiceFilterPicker: () => null,
}))

function makePlayers(names: Array<string>): Array<Player> {
  return names.map((name, index) => ({
    id: name.toLowerCase(),
    name,
    seat: index + 1,
    ready: true,
    connected: true,
    joinedAt: "2026-12-29T00:00:00.000Z",
    lastSeenAt: "2026-12-29T00:00:00.000Z",
  }))
}

function makeRoom(overrides?: Partial<RoomSnapshot>): RoomSnapshot {
  const players = overrides?.players ?? makePlayers(["Alice", "Bob", "Cara", "Dan"])
  return {
    code: "KICK01",
    status: "lobby",
    hostPlayerId: players[0]?.id ?? null,
    crownPlayerId: null,
    nextMatchDirection: 1,
    players,
    chatMessages: [],
    voteKick: {
      activeVoteKickId: null,
      lobbyVoteKickedPlayerIds: [],
      cooldowns: [],
    },
    houseRules: createDefaultHouseRules(),
    game: null,
    version: 1,
    createdAt: "2026-12-29T00:00:00.000Z",
    updatedAt: "2026-12-29T00:00:00.000Z",
    ...overrides,
  }
}

describe("voteKickTargetsForRoom", () => {
  it("puts vote-kicked players at the bottom in lobby", () => {
    const room = makeRoom({
      voteKick: {
        activeVoteKickId: null,
        lobbyVoteKickedPlayerIds: ["bob"],
        cooldowns: [],
      },
    })
    const targets = voteKickTargetsForRoom(room, "alice")
    expect(targets.map((t) => [t.player.id, t.isVoteKicked])).toEqual([
      ["cara", false],
      ["dan", false],
      ["bob", true],
    ])
  })

  it("includes vote-kicked players last during a match and hides eliminated/waiting/winner players", () => {
    const players = makePlayers(["Alice", "Bob", "Cara", "Dan", "Eve"])
    const context = { players, houseRules: createDefaultHouseRules() }
    const game = createGame(context)
    voteKickPlayer(game, context, "bob")
    game.eliminatedPlayerIds.push("cara")
    game.waitingPlayerIds.push("eve")
    const room = makeRoom({
      status: "playing",
      players,
      game: projectPublicGame(game, context),
    })

    const targets = voteKickTargetsForRoom(room, "alice")
    expect(targets.map((t) => [t.player.id, t.isVoteKicked])).toEqual([
      ["dan", false],
      ["bob", true],
    ])
  })
})

describe("vote-kick UI components", () => {
  let root: Root
  let container: HTMLDivElement

  beforeEach(() => {
    vi.useFakeTimers()
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
    socketHandlers.clear()
    fixture.roomCode = "KICK01"
    fixture.joinError = null
    container = document.createElement("div")
    document.body.append(container)
    root = createRoot(container)
  })

  afterEach(async () => {
    await act(() => root.unmount())
    container.remove()
    localStorage.clear()
    vi.restoreAllMocks()
    vi.useRealTimers()
  })

  it("renders vote-kicked players last with red names and Full kick badge in VoteKickTargetTray", async () => {
    const room = makeRoom({
      voteKick: {
        activeVoteKickId: null,
        lobbyVoteKickedPlayerIds: ["bob"],
        cooldowns: [],
      },
    })
    const targets = voteKickTargetsForRoom(room, "alice")
    const onSelect = vi.fn()

    await act(() =>
      root.render(
        <VoteKickTargetTray
          targets={targets}
          avatarUrls={new Map()}
          fallbackAvatarUrl="/avatar.png"
          onSelect={onSelect}
        />
      )
    )

    const buttons = Array.from(container.querySelectorAll("button"))
    expect(buttons.map((b) => b.textContent)).toEqual([
      "Cara",
      "Dan",
      "BobFull kick",
    ])
    const bobName = buttons[2]?.querySelector("span")
    expect(bobName?.className).toContain("text-red-")

    await act(() => buttons[2]?.click())
    expect(onSelect).toHaveBeenCalledWith("bob")
  })

  it("renders Full kick title and Full kicked result in VoteKickPollBubble", async () => {
    const poll: VoteKickPoll = {
      id: "poll-1",
      kind: "full",
      initiatorPlayerId: "alice",
      initiatorPlayerName: "Alice",
      targetPlayerId: "bob",
      targetPlayerName: "Bob",
      status: "passed",
      result: "full-kicked",
      eligibleVoterIds: ["alice", "cara"],
      votes: [
        { playerId: "alice", choice: "yes", votedAt: "2026-12-29T00:00:00.000Z" },
        { playerId: "cara", choice: "yes", votedAt: "2026-12-29T00:00:01.000Z" },
      ],
      yesCount: 2,
      noCount: 0,
      createdAt: "2026-12-29T00:00:00.000Z",
      closesAt: "2026-12-29T00:00:25.000Z",
      resolvedAt: "2026-12-29T00:00:25.000Z",
    }

    await act(() =>
      root.render(
        <VoteKickPollBubble
          poll={poll}
          players={makePlayers(["Alice", "Cara"])}
          avatarUrls={new Map()}
          fallbackAvatarUrl="/avatar.png"
          selfPlayerId="alice"
        />
      )
    )

    expect(container.textContent).toContain("Full kick Bob?")
    expect(container.textContent).toContain("Full kicked")
  })

  it("renders EvictedFromRoomScreen with Back to Home link and Try rejoining action", async () => {
    const onTryRejoin = vi.fn()
    await act(() =>
      root.render(
        <EvictedFromRoomScreen
          roomCode="KICK01"
          message="You were removed from this room for this match. You can rejoin after this match ends."
          onTryRejoin={onTryRejoin}
        />
      )
    )

    expect(container.textContent).toContain("Removed from room")
    expect(container.querySelector('a[href="/"]')?.textContent).toContain(
      "Back to Home"
    )
    const rejoinBtn = Array.from(container.querySelectorAll("button")).find(
      (btn) => btn.textContent.includes("Try rejoining")
    )
    expect(rejoinBtn).toBeTruthy()
    await act(() => rejoinBtn!.click())
    expect(onTryRejoin).toHaveBeenCalledTimes(1)
  })

  async function renderAndEvictRoomPage() {
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        disconnect() {}
      }
    )
    vi.stubGlobal("matchMedia", () => ({
      matches: false,
      addEventListener() {},
      removeEventListener() {},
    }))
    localStorage.setItem("uno-no-mercy:player-name", "Alice")
    localStorage.setItem("uno-no-mercy:active-room-code", "KICK01")

    const players = makePlayers(["Alice", "Bob", "Cara"])
    const context = { players, houseRules: createDefaultHouseRules() }
    const game = createGame(context)
    fixture.join = {
      player: players[0],
      playerGame: { ...projectPlayerGame(game, context, "alice"), roomVersion: 1 },
      playerSocial: null,
      room: makeRoom({
        status: "playing",
        players,
        game: projectPublicGame(game, context),
      }),
    }

    const Component = (Route as unknown as { component: () => React.ReactNode })
      .component
    await act(() => root.render(<Component />))

    const handlers = socketHandlers.get("room:evicted")
    expect(handlers?.size).toBeGreaterThan(0)
    await act(() => {
      for (const fn of handlers ?? []) {
        fn({
          roomCode: "KICK01",
          reason: "full-kicked",
          message:
            "You were removed from this room for this match. You can rejoin after this match ends.",
        })
      }
    })
  }

  it("switches RoomPage to the Removed from room notice when room:evicted arrives", async () => {
    await renderAndEvictRoomPage()

    expect(container.textContent).toContain("Removed from room")
    expect(container.textContent).toContain(
      "You were removed from this room for this match."
    )
    expect(localStorage.getItem("uno-no-mercy:active-room-code")).toBe("")
  })

  it("keeps RoomPage on Removed from room when Try rejoining returns full-kicked-player", async () => {
    await renderAndEvictRoomPage()

    fixture.joinError = {
      code: "full-kicked-player",
      message: "Still blocked until the match ends.",
    }
    const rejoinBtn = Array.from(container.querySelectorAll("button")).find(
      (btn) => btn.textContent.includes("Try rejoining")
    )
    expect(rejoinBtn).toBeTruthy()
    await act(() => rejoinBtn!.click())

    expect(container.textContent).toContain("Removed from room")
    expect(container.textContent).toContain(
      "Still blocked until the match ends."
    )
  })

  it("exits Removed from room and shows non-eviction rejoin errors on InviteJoinScreen", async () => {
    await renderAndEvictRoomPage()

    fixture.joinError = {
      code: "room-full",
      message: "Room is full.",
    }
    const rejoinBtn = Array.from(container.querySelectorAll("button")).find(
      (btn) => btn.textContent.includes("Try rejoining")
    )
    expect(rejoinBtn).toBeTruthy()
    await act(() => rejoinBtn!.click())

    expect(container.textContent).not.toContain("Removed from room")
    expect(container.textContent).toContain("Room is full.")
  })

  it("clears evictedNotice and stale error when navigating to a different roomCode", async () => {
    await renderAndEvictRoomPage()
    expect(container.textContent).toContain("Removed from room")

    fixture.roomCode = "NEXT02"
    const Component = (Route as unknown as { component: () => React.ReactNode })
      .component
    await act(() => root.render(<Component />))

    expect(container.textContent).not.toContain("Removed from room")
    expect(container.textContent).toContain("NEXT02")
  })

  it("clears stale room error when room:evicted arrives", async () => {
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        disconnect() {}
      }
    )
    vi.stubGlobal("matchMedia", () => ({
      matches: false,
      addEventListener() {},
      removeEventListener() {},
    }))

    const Component = (Route as unknown as { component: () => React.ReactNode })
      .component
    await act(() => root.render(<Component />))

    await act(() => {
      for (const fn of socketHandlers.get("room:error") ?? []) {
        fn({ code: "not-ready", message: "Stale pre-eviction error" })
      }
    })
    expect(container.textContent).toContain("Stale pre-eviction error")

    await act(() => {
      for (const fn of socketHandlers.get("room:evicted") ?? []) {
        fn({
          roomCode: "KICK01",
          reason: "full-kicked",
          message: "You were removed from this room for this match.",
        })
      }
    })
    expect(container.textContent).toContain("Removed from room")

    // With no saved player name, Try rejoining clears evictedNotice and returns
    // directly to InviteJoinScreen without calling joinRoom — the stale error must stay cleared.
    const rejoinBtn = Array.from(container.querySelectorAll("button")).find(
      (btn) => btn.textContent.includes("Try rejoining")
    )
    expect(rejoinBtn).toBeTruthy()
    await act(() => rejoinBtn!.click())
    expect(container.textContent).not.toContain("Removed from room")
    expect(container.textContent).not.toContain("Stale pre-eviction error")
  })
})
