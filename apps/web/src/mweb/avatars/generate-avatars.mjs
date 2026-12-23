// Builds the mobile-web avatar set (15 male + 15 female) from our own
// generated source heads (1024px transparent PNGs, m01–m15 / f01–f15).
//
// Every head gets the same framing: the sources share one composition, with
// the neck ending on a common baseline (y=931), so each is cropped with the
// same square window, centred on its neck: same scale, same chin baseline.
// A short fade at the bottom softens the neck cut. Output: 256px WebP in
// ./faces. The files are committed; nothing is fetched at runtime.
//
// Re-run only to change the set (needs `sharp`):
//
//   node <repo>/apps/web/src/mweb/avatars/generate-avatars.mjs \
//     <dir with sharp in node_modules> <dir with m01.png … f15.png>
import { createRequire } from "node:module"
import { mkdirSync, readdirSync, rmSync } from "node:fs"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"

const depsRoot = resolve(process.argv[2] ?? process.cwd())
const sourceDir = resolve(process.argv[3] ?? "raw")
const require = createRequire(join(depsRoot, "package.json"))
const sharp = require("sharp")

const SOURCE = 1024
const BASELINE = 931 // where the neck ends in the sources
const WINDOW = 820 // square crop, in source pixels: the head fills the box
// The window stops 60px above the neck end, so only a short neck shows; the
// fade below dissolves it. The tallest hair in the set starts at y≈61.
const TOP = BASELINE - 60 - WINDOW
const NECK_PROBE = 880 // a row through the neck, below any hair
const OUT = 256
const FADE_FROM = 0.86 // bottom fade starts at 86% of the height

const outDir = join(dirname(fileURLToPath(import.meta.url)), "faces")
mkdirSync(outDir, { recursive: true })
for (const file of readdirSync(outDir)) rmSync(join(outDir, file))

/** Horizontal centre of the neck: the widest opaque run on the probe row
 * that touches the image centre column band. */
function neckCentre(data, width) {
  const row = NECK_PROBE * width * 4
  let best = { start: 0, end: width - 1, length: 0 }
  let start = -1
  for (let x = 0; x <= width; x++) {
    const opaque = x < width && data[row + x * 4 + 3] > 128
    if (opaque && start < 0) start = x
    if (!opaque && start >= 0) {
      const length = x - start
      const centre = (start + x) / 2
      if (Math.abs(centre - width / 2) < 260 && length > best.length) {
        best = { start, end: x - 1, length }
      }
      start = -1
    }
  }
  return best.length > 0 ? Math.round((best.start + best.end) / 2) : width / 2
}

/** Leftmost and rightmost columns with clearly opaque pixels (alpha > 32). */
function opaqueColumns(data, width, height) {
  let minX = width
  let maxX = -1
  for (let y = 0; y < height; y++) {
    const row = y * width * 4
    for (let x = 0; x < width; x++) {
      if (data[row + x * 4 + 3] > 32) {
        if (x < minX) minX = x
        if (x > maxX) maxX = x
      }
    }
  }
  return [minX, maxX]
}

const fadeMask = Buffer.from(
  `<svg xmlns="http://www.w3.org/2000/svg" width="${OUT}" height="${OUT}">
    <defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1">
      <stop offset="${FADE_FROM}" stop-color="#fff" stop-opacity="1"/>
      <stop offset="0.985" stop-color="#fff" stop-opacity="0"/>
    </linearGradient></defs>
    <rect width="100%" height="100%" fill="url(#g)"/>
  </svg>`
)

async function build(id) {
  const input = join(sourceDir, `${id}.png`)
  const { data, info } = await sharp(input)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })
  if (info.width !== SOURCE || info.height !== SOURCE) {
    throw new Error(`${id}: expected ${SOURCE}px, got ${info.width}`)
  }
  const cx = neckCentre(data, info.width)
  // Nudge sideways (never up or down) so big hair is not clipped by the box.
  const [minX, maxX] = opaqueColumns(data, info.width, info.height)
  let left = Math.round(cx - WINDOW / 2)
  if (maxX - minX + 1 > WINDOW) left = Math.round((minX + maxX - WINDOW) / 2)
  else left = Math.min(Math.max(left, maxX + 1 - WINDOW), minX)

  // Pad first so the crop window may extend past the source edges.
  // (sharp runs extract before extend in one pipeline, so two passes.)
  const pad = WINDOW
  const extended = await sharp(input)
    .ensureAlpha()
    .extend({
      top: pad,
      bottom: pad,
      left: pad,
      right: pad,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    })
    .png()
    .toBuffer()
  const padded = await sharp(extended)
    .extract({
      left: left + pad,
      top: TOP + pad,
      width: WINDOW,
      height: WINDOW,
    })
    .resize(OUT, OUT, { kernel: "lanczos3" })
    .png()
    .toBuffer()

  await sharp(padded)
    .composite([{ input: fadeMask, blend: "dest-in" }])
    .webp({ quality: 82, alphaQuality: 90, effort: 6, smartSubsample: true })
    .toFile(join(outDir, `${id}.webp`))
}

const ids = [
  ...Array.from({ length: 15 }, (_, i) => `m${String(i + 1).padStart(2, "0")}`),
  ...Array.from({ length: 15 }, (_, i) => `f${String(i + 1).padStart(2, "0")}`),
]
await Promise.all(ids.map(build))
console.log(`wrote ${ids.length} faces to ${outDir}`)
