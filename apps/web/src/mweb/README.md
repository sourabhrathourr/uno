# Mobile web (mweb)

The phone layout of `apps/web`. Desktop JSX stays untouched: each screen gets
its own mobile component here, and shares logic, sockets and child components
with desktop.

## The switch

| What                                                     | Where                                | Use                                                                                                                                                                                      |
| -------------------------------------------------------- | ------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `useIsMobileWeb()`                                       | `use-is-mobile-web.ts`               | `true` at `max-width: 680px`. SSR-safe (`false` on the server and during hydration, then the real value).                                                                                |
| `<MobileWebSwitch desktop={() => …} mobile={() => …} />` | `mobile-web-switch.tsx`              | Picks a tree with no flash: before hydration both trees are in the HTML and CSS shows the right one; after hydration only one stays mounted. The desktop wrapper is `display: contents`. |
| `mweb:` Tailwind variant                                 | `packages/ui/src/styles/globals.css` | `@media (max-width: 680px)`. Same breakpoint as the hook.                                                                                                                                |

## Tokens

CSS variables on `:root`, prefixed `--mw-*` (defined in
`packages/ui/src/styles/globals.css`). Only mweb components read them, so
desktop never changes. They are on `:root` rather than a wrapper so portalled
sheets see them. The app is dark-only today (no theme toggle exists), so these
are dark values.

Tailwind utilities are mapped for the common ones: `bg-mw-*`, `text-mw-*`,
`border-mw-*`, `rounded-mw-*`, `shadow-mw-*`, `ease-mw-*`.

| Group                      | Tokens                                                                                                                                                                                                                                                                                                                                                          |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Font                       | `--mw-font` / `font-mw`: **Figtree** (variable, 300–900; use 500 / 700 / 800 / 900), falling back to system-ui. Put `font-mw` on every mobile screen root; `TopBar`, `PillButton` and `BottomSheet` set it themselves. Self-hosted at `apps/web/public/fonts/figtree/` (SIL Open Font License 1.1, `OFL.txt` there), so it can be committed to the public repo. |
| Background                 | `--mw-bg` #0d0b09 (warm near-black, from the old app) |
| Surfaces                   | `--mw-surface-1` #171411 (deep: sheets, popovers) · `-2` #241b15 (raised: dark pills, icon discs, inputs, chips) · `-3` #30241b (pressed, selected). Warm browns; no cool greys or blue surfaces. |
| Lines                      | `--mw-hairline` warm white 8% · `--mw-hairline-strong` #4a3a2d (empty seat rings, focus) |
| Text                       | `--mw-text-1` #f7f0e7 · `-2` #c2b3a3 (muted) · `-3` #a39383 (labels, "Host", helper lines; 5.7:1 on surface-2) · `-4` #6f6255 (placeholders) |
| Primary pill (Uno red)     | `--mw-primary` #d81f26 · `--mw-primary-hover` #c71b22 · `--mw-primary-press` #b0161c · `--mw-on-primary` white (5.1:1 and up) |
| Selected / on (light)      | `--mw-selected` #f7f0e7 · `--mw-selected-press` · `--mw-on-selected`: toggles, segmented picks, mic on, pressed chips. A state, not an action. |
| Secondary pill (dark)      | `--mw-secondary` #241b15 · `--mw-secondary-press` · `--mw-on-secondary` |
| Uno accents (accents only) | `--mw-red` #e0262d · `--mw-yellow` #fbbf24 · `--mw-green` #22c55e · `--mw-blue` #38bdf8 · `--mw-orange` #f97316, each with a dark `-tint`. Use them for the wordmark, turn glow, colour in play and the Uno call, not for surfaces. |
| Status                     | `--mw-danger`, `--mw-scrim`                                                                                                                                                                                                                                                                                                                                     |
| Radii                      | `--mw-radius-sm` 12 · `-md` 16 · `-lg` 22 · `-xl` 28 · `-sheet` 28 · `-pill` 999                                                                                                                                                                                                                                                                                |
| Sizes                      | `--mw-gutter` 20px (screen sides) · `--mw-gutter-wide` 23px (full-width pill stacks) · `--mw-top-inset` 14px · `--mw-icon-button` 44px · `--mw-pill-height` 54px · `--mw-pill-height-sm` 45px (bottom action bar) · `--mw-pill-width-hero` 210px (centred intro pills)                                                                                          |
| Type scale                 | page title ~44 / 800 · sheet title 28 / 800 · pill label 17 / 800 (bar pills 16) · seat name 15–16 / 700 · secondary 13–14 / 500                                                                                                                                                                                                                                |
| Spacing                    | Tailwind's 4px grid: 1, 2, 3, 4, 5, 6, 8, 10, 14 (4 → 56px)                                                                                                                                                                                                                                                                                                     |
| Shadows                    | `--mw-shadow-pop` (popovers) · `--mw-shadow-sheet`                                                                                                                                                                                                                                                                                                              |
| Motion                     | `--mw-dur-fast` 140ms · `-base` 220ms · `-slow` 380ms (all 1ms under reduced motion) · `--mw-ease-out` · `--mw-ease-in-out` · `--mw-ease-spring`                                                                                                                                                                                                                |
| Safe areas                 | `--mw-safe-top/right/bottom/left` (`env(safe-area-inset-*)`; the viewport meta has `viewport-fit=cover`)                                                                                                                                                                                                                                                        |

Keyframes: `mw-float` (gentle drift), `mw-pop-in`, `mw-rise-in`. Put
`data-mw-motion` on anything animated with them; reduced motion switches it off.

Rules: 44px minimum touch targets, safe-area padding on edge-hugging bars, no
horizontal scroll at 360–430px, one light primary pill per screen.

## Primitives (`./ui`)

```tsx
import {
  BottomSheet,
  IconButton,
  PillButton,
  SoundIconButton,
  TopBar,
} from "@/mweb/ui"
```

- **`PillButton`** `variant="primary" | "secondary" | "destructive"`, `size="lg" (54px) | "md" (45px)`,
  `block`, `leading`, `trailing`, `loading`, plus normal button props.
  Three levels, no text-link buttons on mobile:
  - **primary**: the Uno red pill with white text; one per screen;
  - **secondary**: the dark surface pill, for every other action;
  - **destructive**: Uno red at 16% with `--mw-danger` text (about 6:1), for Leave and Leave game.
  `ghost` (plain text) is deprecated; don't use it for actions.
- **`IconButton`** round. Requires `aria-label`. `variant="surface" | "ghost" | "primary"`,
  `size="md"` (44px disc) or `"sm"` (36px disc, 44px hit area), `active` (light
  `selected` disc + `aria-pressed`, e.g. mic on), `badge` (red dot).
- **`TopBar`** `left`, `center`, `right` slots. The center stays centred. Pads for
  the top safe area.
- **`BottomSheet`** `open`, `onOpenChange`, `title`, optional `tabs`
  (`{ id, label, badge? }[]`) with `activeTab` / `onTabChange` (segmented control,
  arrow keys work), `footer` (pinned, gets the bottom safe area, good for a
  composer), `height="auto" | "tall"`. Built on vaul: drag to dismiss, focus
  trap, scroll lock. Reduced motion makes it instant.
- **`SoundIconButton`** round sound-effects toggle (same stored setting as the
  desktop `SoundToggle`). Does not preload the sound system on mount.
- **`IconButtonGroup`** `label`: related `IconButton`s sharing one 44px pill
  (sound + music + menu in a top bar). The buttons inside drop their own disc.
- **`Toast`** `message`, `tone="danger" | "neutral"`: a small notice under
  the top bar for errors that should not push the layout (shows each new
  message ~4.5s; tap to hide).

Shared pieces for identity screens (`./identity`, `./brand`):

- **`Wordmark`** heavy lowercase "uno"; the "o" is a ring of four quarter arcs
  in the wild-card colours. Scales with `font-size`.
- **`NamePill`** centred name input in a 52px dark pill (`invalid` prop).
- **`GenderChoice`** Male / Female segmented radio group (`value`, `onChange`, `invalid`).
- **`AvatarShuffle`** your face, large, with a round shuffle button; an empty
  dashed seat until a face exists.
- **`FormError`** one reserved line for inline errors (`role="alert"`).

## Screens built here

| Screen                                               | File                                                  | Wired in                                                                 |
| ---------------------------------------------------- | ----------------------------------------------------- | ------------------------------------------------------------------------ |
| Intro + start options (`/`)                          | `intro/mweb-landing.tsx` (+ `intro/avatar-cloud.tsx`: `lattice="hex"` symmetric hex grid, `draggable` faces with spring physics; defaults keep the desktop layout) | `routes/index.tsx` via `MobileWebSwitch`                                 |
| Invite / join (`/room/$code` before you have a seat) | `invite/mweb-invite-join.tsx`                         | `routes/room.$roomCode.tsx`, the `!player` branch, via `MobileWebSwitch` |

Start options keep exactly the flows that exist: **Host a game** (`POST /rooms`)
and **Join a friend** by code (checks `GET /rooms/:code`, then opens the room
page, which seats a saved name automatically). There is no bot-player feature,
so there is no "Play with bots".

## Avatars (`./avatars`)

30 bundled 3D faces: 15 young men (`m01`–`m15`) and 15 young women
(`f01`–`f15`). Original artwork made for this project (our own
assets; see `avatars/LICENSE.md`). Each is a transparent 256px WebP head
cut-out with the same scale and chin baseline, a soft fade over the neck cut,
and **no disc behind it**.
Built by `avatars/generate-avatars.mjs` from the 1024px sources; no runtime
third-party calls. Retired ids from older sets (`m16`+, `f16`+) are dropped by
the server and drawn with `faceForPlayer` on the client.

```tsx
import {
  Avatar,
  PlayerFace,
  avatarForPlayer,
  pickRandomAvatar,
} from "@/mweb/avatars"

<Avatar id="f07" size={64} name="Maya" />      // one 3D head cut-out
<PlayerFace player={player} size={56} dimmed />  // folded / out: greyscale, 50%
pickRandomAvatar("female", [currentId])        // → "f12"
avatarForPlayer(player)                        // → { id, gender, src, tone } | null
faceForPlayer(player)                          // → always a face (stable pick from player.id)
```

- `MwebAvatarId` is a string id; `MWEB_AVATARS` is the typed registry
  (`id`, `gender`, `src`, `tone`).
- **Render any player:** use `PlayerFace`. It shows the synced avatar
  (`player.avatarId`). Players without one (older clients, desktop joins) get
  a stable 3D face picked from their player id (`faceForPlayer`), the same on
  every client. `fallbackSrc` is still accepted but ignored (deprecated).
- **Unique within a room.** The server re-rolls a requested face that another
  player already has (same set first, then any free face; `uniqueAvatarId` in
  `packages/game`). On the client, `useRoomFaces(room?.players)` (called once
  in the room page) assigns every player a face with `assignRoomFaces`: synced
  avatars first in join order, then players without one get the next free face
  from their id hash. `PlayerFace` reads that assignment, so lobby, table,
  sheets and invite always agree and never repeat a face.
- **Sync:** `Player.avatarId?: string` in `packages/game` (`rooms.ts`).
  `POST /rooms` and `room:join` accept an optional `avatarId`; the server keeps
  it only if it is a known id (`cleanAvatarId`) and updates it on rejoin.
  The id list and `randomAvatarId(gender, exclude)` live in
  `packages/game/src/avatars.ts`, so server code can pick a face for any
  seat that joins without one.
- **Desktop:** desktop screens still draw the per-room animal faces; nothing
  there reads `avatarId` yet.
- **Persistence:** `getSavedAvatarId` / `saveAvatarId` /
  `getSavedAvatarGender` / `saveAvatarGender` (localStorage, next to the
  player name). `avatarJoinFields()` returns `{ avatarId }` to spread into
  join/create payloads (empty when none was ever picked).

## Table sheet (`./sheet`) — Chat · Voice · Music

One bottom sheet for everything social at a mobile table or lobby, so the play
screen stays clean. Built on `BottomSheet` (tall, 28/800 title, segmented tabs).

```tsx
import { TableSheet } from "@/mweb/sheet"
import type { TableSheetTab } from "@/mweb/sheet"
```

- **`TableSheet`** `open` / `onOpenChange`, `tab` / `onTabChange`
  (`"chat" | "voice" | "music" | "more"`), `chat` (the message list body),
  `chatFooter` (pinned: quick emoji, quick phrases, composer), `chatUnread`,
  `chatMentioned`, `voice` (`RoomVoiceController`), `players`, `selfPlayerId`,
  `fallbackAvatarFor`, optional `more` (rows for a More tab; omit to hide it).
- **Voice tab** (`VoicePanel`): your mic, everyone's speaking / muted state,
  the voice filters and the private test clip (what used to be the separate
  voice-filter sheet).
- **Music tab** (`MusicSheetPanel`): a live DJ card when someone is on the
  decks, the room music library (`MusicLibrary` from
  `components/music-player`, the same body the desktop panel uses), and the
  way into the 3D lounge DJ booth. While a mobile screen is mounted, anything
  that opens the shared music panel should land here instead (see
  `MobileGameTable`).
- **Chat parts**: `QuickEmojiRow`, `QuickPhraseRow` (44px chips),
  `ChatChannelSwitch` (Table / Squad, only when in a squad),
  `ChatEmptyState`. They only use what exists: `CHAT_EMOJIS`, `CHAT_PRESETS`.
- **Room wiring**: the chat state lives in the room route. Render the room's
  `MobileChatSheet` with `sheet={control}` and `voice={voice}`; it then draws
  `TableSheet` with the room's message list (bubbles with faces, yours light
  on the right) and the `ChatComposer variant="mweb"` input pill (GIF and
  kick-vote tools, mentions, round send). `control` is a `ChatSheetControl`
  (`open`, `onOpenChange`, `tab`, `onTabChange`, `more`, `onUnreadChange` so
  your top bar can badge the chat button).
- `TableMorePanel` + `SheetRow` / `SheetSection`: settings-style rows
  (sound effects switch, how to play, 3D lounge) if a screen wants a More tab.

## Game table (`./table`)

`MobileGameTable` is the in-game screen at ≤680px. The room route keeps all
game logic, sockets and the shared children (`FannedGameHand`,
`MatchRecapPanel`, flights, dialogs) and passes them in as props / slots; this
module only lays them out. Desktop JSX is untouched.

- **Top bar**: chat (unread count) + mic on the left, a status pill (whose
  turn, the winner), music + sound grouped in one pill, then the menu.
- **Menu** (`TableMenu`): Leave game (client-side, like the lobby: clears the
  active room and goes home; the seat shows as Away), Sound effects and Music
  switches, Voice and filters, How to play, 3D lounge.
- **Table**: a tall stadium in the shared Uno wood (`.uno-wood-table`). Seats from
  `mobileTableSeatPosition(index, total)` (hand-placed for 2–7 players; index
  0 is you at the bottom centre; also used by the direction pulse). Each seat:
  a muted status line above (Next, UNO!, +4 coming, 1st, Away…; a caret in the
  colour in play for whose turn it is), the face (`dimmed` when out), the name
  in bold, the card count under it. Reactions and chat lines float as bubbles
  beside or above the seat for a few seconds.
- **Middle**: deck (tap to draw) and discard, one chip for colour in play +
  direction (tap to show the turn order), staged cards, then short-lived turn
  options (Trade, Cycle, Swap, Catch, chosen colour).
- **Hand** overlaps the bottom rim; the colour picker, swap-target picker and
  reaction picker rise over it.
- **Actions**: three equal 45px pills (Draw / Take +N · UNO · Play / Pass).
  After a match the recap replaces the hand and the bar becomes "Set up next
  match" (or who starts it).
