/**
 * Where each seat's face centre sits on the mobile table, as percentages of
 * the stadium-shaped table (0 = left/top rim, 100 = right/bottom rim).
 *
 * Index 0 is you, at the bottom centre. The others go clockwise from your
 * left, hand-placed per table size so 2–7 players all look balanced at
 * 360–430px: on the straight sides first, then across the top.
 * Shared with the direction pulse so its arcs land on the real seats.
 */
const OTHERS: Partial<Record<number, Array<[number, number] | undefined>>> = {
  1: [[50, 5]],
  2: [
    [6, 30],
    [94, 30],
  ],
  3: [
    [4, 50],
    [50, 5],
    [96, 50],
  ],
  4: [
    [4, 62],
    [12, 16],
    [88, 16],
    [96, 62],
  ],
  5: [
    [4, 68],
    [4, 36],
    [50, 5],
    [96, 36],
    [96, 68],
  ],
  6: [
    [4, 76],
    [4, 42],
    [20, 8],
    [80, 8],
    [96, 42],
    [96, 76],
  ],
}

export const SELF_SEAT = { left: 50, top: 79 } as const

export function mobileTableSeatPosition(index: number, total: number) {
  if (index === 0) return { left: SELF_SEAT.left, top: SELF_SEAT.top }
  const others = Math.max(1, Math.min(total - 1, 6))
  const spot = OTHERS[others]?.[index - 1]
  if (spot) return { left: spot[0], top: spot[1] }
  // More than Uno's seven: fall back to an even spread round the rim.
  const angle = Math.PI / 2 + (index * Math.PI * 2) / total
  return { left: 50 + Math.cos(angle) * 46, top: 50 + Math.sin(angle) * 44 }
}
