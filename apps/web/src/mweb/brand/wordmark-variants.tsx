import {
  LETTER,
  LETTERS,
  LETTER_GAP,
  LogoFrame,
  letterPath,
  letterStyle,
} from "./glyphs"
import type { WordmarkProps } from "./glyphs"

// Alternate logos. Same props as `Wordmark`; switch in ./wordmark.tsx.

/* ------------------------------------------------------------------------ */
/* Option 2: tiles. Each letter printed on its own tilted card.             */
/* ------------------------------------------------------------------------ */

const TILES = [
  { letter: "u", color: "var(--mw-red)", angle: -8, dy: 8 },
  { letter: "n", color: "var(--mw-yellow)", angle: 5, dy: -2 },
  { letter: "o", color: "var(--mw-blue)", angle: -4, dy: 8 },
] as const
const TILE_W = 128
const TILE_H = 150
const TILE_STEP = 124

export function WordmarkTiles(props: WordmarkProps) {
  return (
    <LogoFrame {...props} viewBox={[-12, -12, 400, 186]}>
      {TILES.map((tile, index) => {
        const x = index * TILE_STEP
        const cx = x + TILE_W / 2
        const cy = tile.dy + TILE_H / 2
        return (
          <g key={tile.letter} transform={`rotate(${tile.angle} ${cx} ${cy})`}>
            <rect
              x={x}
              y={tile.dy}
              width={TILE_W}
              height={TILE_H}
              rx={20}
              style={{
                fill: tile.color,
                stroke: "var(--mw-bg)",
                strokeWidth: 7,
                paintOrder: "stroke",
              }}
            />
            <path
              d={letterPath(tile.letter, cx - LETTER / 2, cy - LETTER / 2 + 4)}
              style={letterStyle("#1a100a")}
            />
          </g>
        )
      })}
    </LogoFrame>
  )
}

/* ------------------------------------------------------------------------ */
/* Option 3: stamp. A bouncy word with a red "No Mercy" ink stamp.          */
/* ------------------------------------------------------------------------ */

const BOUNCE = [
  { angle: -6, dy: 4 },
  { angle: 5, dy: -6 },
  { angle: -3, dy: 2 },
]

export function WordmarkStamp(props: WordmarkProps) {
  return (
    <LogoFrame {...props} viewBox={[-10, -16, 534, 160]}>
      {LETTERS.map((letter, index) => {
        const x = index * (LETTER + LETTER_GAP)
        const { angle, dy } = BOUNCE[index]
        return (
          <path
            key={letter}
            transform={`rotate(${angle} ${x + LETTER / 2} ${dy + LETTER / 2})`}
            d={letterPath(letter, x, dy)}
            style={letterStyle("var(--mw-text-1)")}
          />
        )
      })}
      <g transform="rotate(-9 438 66)">
        <rect
          x={370}
          y={22}
          width={136}
          height={88}
          rx={10}
          style={{ fill: "none", stroke: "var(--mw-red)", strokeWidth: 6 }}
        />
        <text
          x={438}
          textAnchor="middle"
          style={{
            fill: "var(--mw-red)",
            fontFamily: "var(--mw-font)",
            fontWeight: 900,
            fontSize: 33,
            letterSpacing: 1.5,
          }}
        >
          <tspan x={438} y={60}>
            NO
          </tspan>
          <tspan x={438} y={94}>
            MERCY
          </tspan>
        </text>
      </g>
    </LogoFrame>
  )
}
