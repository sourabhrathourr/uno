/**
 * Seats round the desktop table. The table is a wide stadium (round ends,
 * flat top and bottom) whose proportions follow the window, so seats are
 * placed by angle and then pushed out to just inside the rim, wherever the
 * rim happens to be. Index 0 is you at the bottom centre; the others go
 * clockwise from your left, up the left end, across the top, down the right.
 *
 * Returns percentages of the table box, like the phone layout, so the seats,
 * the bubble lanes and the direction pulse can all share it.
 */

/** Screen angles in degrees: 180 = left, 270 = top, 360 = right. */
const ANGLES: Partial<Record<number, Array<number>>> = {
  1: [270],
  2: [196, 344],
  3: [186, 270, 354],
  4: [180, 238, 302, 360],
  5: [174, 212, 270, 328, 366],
  6: [170, 202, 244, 296, 338, 370],
}

/** You, at the bottom centre, just clear of your hand. */
export function desktopSelfSeatTop(height: number, clearance: number) {
  return Math.min(76, ((height - clearance) / height) * 100)
}

/**
 * @param width  table width in px
 * @param height table height in px
 * @param inset  how far inside the rim the face centre sits, in px
 * @param selfClearance  table bottom to your face centre, in px
 */
export function desktopSeatPositions(
  width: number,
  height: number,
  inset: number,
  selfClearance: number
) {
  if (!(width > 0) || !(height > 0)) {
    width = 900
    height = 560
  }
  return (index: number, total: number) => {
    if (index === 0)
      return { left: 50, top: desktopSelfSeatTop(height, selfClearance) }
    const others = Math.max(1, Math.min(total - 1, 6))
    const angle =
      ANGLES[others]?.[index - 1] ?? 180 + ((index - 1) * 180) / (total - 2)
    return seatOnRim(width, height, inset, angle)
  }
}

function seatOnRim(
  width: number,
  height: number,
  inset: number,
  degrees: number
) {
  const a = width / 2
  const b = height / 2
  // Half length of the flat top and bottom; the ends are half circles.
  const flat = Math.max(0, a - b)
  const radians = (degrees * Math.PI) / 180
  const dx = Math.cos(radians)
  const dy = Math.sin(radians)
  const inside = (x: number, y: number) => {
    const over = Math.max(Math.abs(x) - flat, 0)
    return over * over + y * y <= b * b
  }
  // Walk out along the ray until we leave the stadium.
  let lo = 0
  let hi = a + b
  for (let step = 0; step < 32; step++) {
    const mid = (lo + hi) / 2
    if (inside(mid * dx, mid * dy)) lo = mid
    else hi = mid
  }
  const reach = Math.max(0, lo - inset)
  return {
    left: 50 + ((reach * dx) / width) * 100,
    top: 50 + ((reach * dy) / height) * 100,
  }
}
