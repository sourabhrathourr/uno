import {
  LETTER,
  LETTERS,
  LETTER_GAP,
  LogoFrame,
  letterPath,
  letterStyle,
} from "./glyphs"
import { WordmarkStamp, WordmarkTiles } from "./wordmark-variants"
import type { WordmarkProps } from "./glyphs"

/*
 * The mobile-web logo. Our own mark (not the official card-game logo): a
 * small fanned hand of three cards and a heavy round-ended "uno" drawn from
 * strokes. Sized by font-size: the whole logo is 1em tall, so the callers'
 * `text-[30px]` / `text-[66px]` / `text-[96px]` classes keep working.
 *
 * Three options live here; to switch logos everywhere, change the last line
 * to `WordmarkTiles` or `WordmarkStamp` (see ./wordmark-variants.tsx).
 */

/* ------------------------------------------------------------------------ */
/* Option 1: fan. A tiny hand of three tilted cards, then the word.         */
/* ------------------------------------------------------------------------ */

const FAN_CARDS = [
  { color: "var(--mw-blue)", angle: -18 },
  { color: "var(--mw-yellow)", angle: 0 },
  { color: "var(--mw-red)", angle: 18 },
]
const CARD_W = 62
const CARD_H = 98
const FAN_X = 66 // centre of the hand
const FAN_PIVOT_Y = 210 // below the cards, so they spread at the top
const CARD_BOTTOM = 122 // a touch above the baseline: the tilted corners land on it
const WORD_X = 162

export function WordmarkFan(props: WordmarkProps) {
  return (
    <LogoFrame {...props} viewBox={[-21, 19, 520, 120]}>
      <g>
        {FAN_CARDS.map((card) => (
          <g
            key={card.color}
            transform={`rotate(${card.angle} ${FAN_X} ${FAN_PIVOT_Y})`}
          >
            <rect
              x={FAN_X - CARD_W / 2}
              y={CARD_BOTTOM - CARD_H}
              width={CARD_W}
              height={CARD_H}
              rx={12}
              style={{
                fill: card.color,
                stroke: "var(--mw-bg)",
                strokeWidth: 6,
                paintOrder: "stroke",
              }}
            />
            <rect
              x={FAN_X - CARD_W / 2 + 8}
              y={CARD_BOTTOM - CARD_H + 8}
              width={CARD_W - 16}
              height={CARD_H - 16}
              rx={7}
              style={{
                fill: "none",
                stroke: "rgb(255 255 255 / 0.55)",
                strokeWidth: 3,
              }}
            />
          </g>
        ))}
      </g>
      {LETTERS.map((letter, index) => (
        <path
          key={letter}
          d={letterPath(letter, WORD_X + index * (LETTER + LETTER_GAP), 30)}
          style={letterStyle("var(--mw-text-1)")}
        />
      ))}
    </LogoFrame>
  )
}

export { WordmarkStamp, WordmarkTiles }

export const Wordmark = WordmarkFan
