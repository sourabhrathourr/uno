import { useEffect, useRef } from "react"
import { MWEB_AVATARS, getMwebAvatar } from "../avatars"
import type { CSSProperties, PointerEvent as ReactPointerEvent } from "react"


/**
 * A honeycomb of faces that drifts gently and fades out toward the edges.
 * Everything is sized in container-height units (cqh), so the cloud shrinks
 * as one piece on short screens. Layout is deterministic (SSR-safe).
 *
 * - `lattice="hex"` (mobile): a true hex lattice, symmetric around the centre
 *   face on both axes. The default keeps the original layout (desktop).
 * - `draggable` (mobile): faces follow a finger or mouse, neighbours ease out
 *   of the way, and on release everything springs back to its slot.
 *   Transform-only, driven by one rAF loop that sleeps when settled. Off under
 *   reduced motion (the cloud stays static).
 */

type Face = {
  id: string
  /** Centre offset from the middle, in cqh. */
  x: number
  y: number
  /** Diameter in cqh. */
  size: number
  /** 0 at the centre, 1 at the rim. */
  depth: number
}

// Alternate the two sets so neighbours differ, starting with a female face.
const ORDER = (() => {
  const male = MWEB_AVATARS.filter((avatar) => avatar.gender === "male")
  const female = MWEB_AVATARS.filter((avatar) => avatar.gender === "female")
  const mixed: Array<string> = []
  for (let index = 0; index < Math.max(male.length, female.length); index++) {
    if (female[index]) mixed.push(female[index].id)
    if (male[index]) mixed.push(male[index].id)
  }
  return mixed
})()

function withIds(cells: Array<Omit<Face, "id">>): ReadonlyArray<Face> {
  // Centre first, so the hero face gets the first id; rim last.
  cells.sort((a, b) => a.depth - b.depth || a.y - b.y || a.x - b.x)
  // Spread ids so the same face never sits next to its neighbour in order.
  return cells.map((cell, index) => ({
    ...cell,
    id: ORDER[(index * 7) % ORDER.length],
  }))
}

/** The original layout (desktop uses it as is). */
const LEGACY_FACES: ReadonlyArray<Face> = (() => {
  const COLUMN = 20.5
  const ROW = 16
  const RADIUS_X = 72
  const RADIUS_Y = 47
  const HERO = 22
  const cells: Array<Omit<Face, "id">> = []
  for (let row = -3; row <= 3; row++) {
    const offset = Math.abs(row) % 2 === 1 ? COLUMN / 2 : 0
    for (let column = -4; column <= 4; column++) {
      const x = column * COLUMN + offset
      const y = row * ROW
      const depth = Math.sqrt((x / RADIUS_X) ** 2 + (y / RADIUS_Y) ** 2)
      if (depth > 1.18) continue
      const size = depth < 0.1 ? HERO : 21.5 - depth * 8.5
      cells.push({ x, y, depth, size })
    }
  }
  // Same order as before (stable sort by depth only).
  cells.sort((a, b) => a.depth - b.depth)
  return cells.map((cell, index) => ({
    ...cell,
    id: ORDER[(index * 7) % ORDER.length],
  }))
})()

/**
 * True hex lattice: every face sits one pitch from its six neighbours. Odd
 * rows sit on half-columns, so each row is mirrored around x = 0 and the
 * whole cloud is symmetric around the centre face.
 */
const PITCH = 20
const HEX_ROW = (PITCH * Math.sqrt(3)) / 2
const HERO_SIZE = PITCH * 1.08
const HEX_FACES: ReadonlyArray<Face> = (() => {
  const RADIUS_X = 74
  const RADIUS_Y = 50
  const cells: Array<Omit<Face, "id">> = []
  for (let row = -3; row <= 3; row++) {
    const half = Math.abs(row) % 2 === 1 ? 0.5 : 0
    for (let column = -6; column <= 6; column++) {
      const x = (column + half) * PITCH
      if (Math.abs(x) > 6 * PITCH) continue
      const y = row * HEX_ROW
      const depth = Math.sqrt((x / RADIUS_X) ** 2 + (y / RADIUS_Y) ** 2)
      if (depth > 1.16) continue
      const size = depth === 0 ? HERO_SIZE : PITCH * (1.02 - depth * 0.4)
      cells.push({ x, y, depth, size })
    }
  }
  return withIds(cells)
})()

export function AvatarCloud({
  heroId,
  className,
  lattice = "legacy",
  draggable = false,
}: {
  /** Face shown in the middle (for example the one the player will get). */
  heroId?: string | null
  className?: string
  /** "hex": symmetric hex lattice (mobile). Default: the original layout. */
  lattice?: "legacy" | "hex"
  /** Let the faces be dragged around (mobile intro). */
  draggable?: boolean
}) {
  const faces = lattice === "hex" ? HEX_FACES : LEGACY_FACES
  const { containerRef, faceRef, onPointerDown } = useCloudPhysics(
    faces,
    draggable
  )

  return (
    <div
      ref={containerRef}
      aria-hidden
      data-mw-cloud=""
      className={
        "[container-type:size] pointer-events-none relative overflow-hidden " +
        (className ?? "")
      }
      style={{
        maskImage:
          "radial-gradient(ellipse 52% 48% at 50% 50%, #000 60%, transparent 100%)",
        WebkitMaskImage:
          "radial-gradient(ellipse 52% 48% at 50% 50%, #000 60%, transparent 100%)",
      }}
    >
      {faces.map((face, index) => {
        const hero = index === 0
        const id = hero && heroId ? heroId : face.id
        const avatar = getMwebAvatar(id)
        if (!avatar) return null
        // Faces soften and fade toward the rim, like a shallow depth of field.
        const blur = Math.max(0, face.depth - 0.62) * 7
        const opacity = Math.max(0.12, 1 - Math.max(0, face.depth - 0.55) * 1.6)
        const body = (
          <span
            data-mw-motion
            className={
              "block size-full " +
              (hero
                ? ""
                : "animate-[mw-float_var(--float-duration)_ease-in-out_infinite]")
            }
            style={
              {
                "--float-duration": `${5.2 + ((index * 37) % 23) / 10}s`,
                animationDelay: `${-((index * 53) % 40) / 10}s`,
                filter: blur > 0 ? `blur(${blur.toFixed(2)}px)` : undefined,
              } as CSSProperties
            }
          >
            {hero ? (
              // Your face: a quiet disc marks it as the one you'll get.
              <span className="grid size-full place-items-center rounded-full bg-mw-surface-2">
                <img
                  key={id}
                  src={avatar.src}
                  alt=""
                  draggable={false}
                  decoding="async"
                  data-mw-motion
                  className="size-[92%] animate-[mw-pop-in_var(--mw-dur-slow)_var(--mw-ease-spring)_both] object-contain"
                />
              </span>
            ) : (
              <img
                src={avatar.src}
                alt=""
                draggable={false}
                decoding="async"
                className="size-full object-contain"
              />
            )}
          </span>
        )
        const place: CSSProperties = {
          left: `calc(50% + ${face.x - face.size / 2}cqh)`,
          top: `calc(50% + ${face.y - face.size / 2}cqh)`,
          width: `${face.size}cqh`,
          height: `${face.size}cqh`,
        }

        if (!draggable) {
          return (
            <span
              key={index}
              data-mw-motion
              className="absolute animate-[mw-pop-in_520ms_var(--mw-ease-spring)_both]"
              style={{
                ...place,
                animationDelay: `${Math.round(face.depth * 420)}ms`,
                opacity,
              }}
            >
              {body}
            </span>
          )
        }

        // Draggable: the outer span carries the drag transform (set from the
        // physics loop), so it never fights the pop-in / float keyframes.
        return (
          <span
            key={index}
            ref={(node) => faceRef(index, node)}
            className="pointer-events-auto absolute cursor-grab touch-none select-none [-webkit-touch-callout:none] active:cursor-grabbing"
            style={{ ...place, opacity, willChange: "transform" }}
            onPointerDown={(event) => onPointerDown(index, event)}
          >
            <span
              data-mw-motion
              className="block size-full animate-[mw-pop-in_520ms_var(--mw-ease-spring)_both]"
              style={{ animationDelay: `${Math.round(face.depth * 420)}ms` }}
            >
              {body}
            </span>
          </span>
        )
      })}
    </div>
  )
}

// Soft spring (damping ratio ~0.6): one small overshoot, then rest.
const STIFFNESS = 190
const DAMPING = 17
/** Neighbours within this many pitches of the dragged face move aside. */
const PUSH_RADIUS = 1.8
/** How far they give way, as a share of the overlap. */
const PUSH_STRENGTH = 0.6
const LIFT_SCALE = 1.1

type Body = { x: number; y: number; vx: number; vy: number; scale: number }

function useCloudPhysics(faces: ReadonlyArray<Face>, enabled: boolean) {
  const containerRef = useRef<HTMLDivElement>(null)
  const nodes = useRef<Array<HTMLElement | null>>([])
  const bodies = useRef<Array<Body>>([])
  const drag = useRef<{
    index: number
    pointerId: number
    startX: number
    startY: number
    lastX: number
    lastY: number
    lastT: number
    vx: number
    vy: number
  } | null>(null)
  /** Container height / 100 in px (1cqh), measured when a drag starts. */
  const unit = useRef(1)
  const frame = useRef<number | null>(null)
  const lastTick = useRef(0)

  if (bodies.current.length !== faces.length) {
    bodies.current = faces.map(() => ({ x: 0, y: 0, vx: 0, vy: 0, scale: 1 }))
  }

  useEffect(
    () => () => {
      if (frame.current !== null) cancelAnimationFrame(frame.current)
    },
    []
  )

  function write(index: number, body: Body) {
    const node = nodes.current[index]
    if (!node) return
    const rest =
      Math.abs(body.x) < 0.05 &&
      Math.abs(body.y) < 0.05 &&
      Math.abs(body.scale - 1) < 0.001
    node.style.transform = rest
      ? ""
      : `translate3d(${body.x.toFixed(2)}px, ${body.y.toFixed(2)}px, 0) scale(${body.scale.toFixed(4)})`
  }

  function tick(now: number) {
    const dt = Math.min(Math.max((now - lastTick.current) / 1000, 0), 1 / 30)
    lastTick.current = now
    const active = drag.current
    const px = unit.current
    const pitch = PITCH * px
    const radius = PUSH_RADIUS * pitch
    let moving = active !== null

    // Where the dragged face is now, in px from the cloud centre.
    const dragged = active ? faces[active.index] : null
    const dragX = dragged ? dragged.x * px + bodies.current[active!.index].x : 0
    const dragY = dragged ? dragged.y * px + bodies.current[active!.index].y : 0

    for (let index = 0; index < faces.length; index++) {
      const body = bodies.current[index]
      if (active && index === active.index) {
        body.scale += (LIFT_SCALE - body.scale) * Math.min(1, dt * 16)
        write(index, body)
        continue
      }
      let targetX = 0
      let targetY = 0
      if (dragged) {
        const slotX = faces[index].x * px
        const slotY = faces[index].y * px
        let dx = slotX - dragX
        let dy = slotY - dragY
        let distance = Math.hypot(dx, dy)
        if (distance < radius) {
          if (distance < 0.5) {
            // Right on top of it: move out along the original direction.
            dx = slotX - dragged.x * px
            dy = slotY - dragged.y * px
            distance = Math.hypot(dx, dy) || 1
          }
          const push = (radius - Math.min(distance, radius)) * PUSH_STRENGTH
          targetX = (dx / distance) * push
          targetY = (dy / distance) * push
        }
      }
      const ax = STIFFNESS * (targetX - body.x) - DAMPING * body.vx
      const ay = STIFFNESS * (targetY - body.y) - DAMPING * body.vy
      body.vx += ax * dt
      body.vy += ay * dt
      body.x += body.vx * dt
      body.y += body.vy * dt
      body.scale += (1 - body.scale) * Math.min(1, dt * 12)
      const settled =
        Math.abs(body.x - targetX) < 0.05 &&
        Math.abs(body.y - targetY) < 0.05 &&
        Math.abs(body.vx) < 0.5 &&
        Math.abs(body.vy) < 0.5 &&
        Math.abs(body.scale - 1) < 0.001
      if (settled && !active) {
        body.x = targetX
        body.y = targetY
        body.vx = 0
        body.vy = 0
        body.scale = 1
        const node = nodes.current[index]
        if (node) node.style.zIndex = ""
      } else {
        moving = true
      }
      write(index, body)
    }

    frame.current = moving ? requestAnimationFrame(tick) : null
  }

  function wake() {
    if (frame.current !== null) return
    lastTick.current = performance.now()
    frame.current = requestAnimationFrame(tick)
  }

  function onPointerDown(index: number, event: ReactPointerEvent<HTMLElement>) {
    if (!enabled || drag.current) return
    if (event.pointerType === "mouse" && event.button !== 0) return
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return
    const node = event.currentTarget
    const box = containerRef.current?.getBoundingClientRect()
    if (box && box.height > 0) unit.current = box.height / 100
    node.setPointerCapture(event.pointerId)
    node.style.zIndex = "2"
    const body = bodies.current[index]
    drag.current = {
      index,
      pointerId: event.pointerId,
      // Grab the face where it is now (it may still be springing back).
      startX: event.clientX - body.x,
      startY: event.clientY - body.y,
      lastX: event.clientX,
      lastY: event.clientY,
      lastT: event.timeStamp,
      vx: 0,
      vy: 0,
    }
    body.vx = 0
    body.vy = 0

    const move = (next: PointerEvent) => {
      const current = drag.current
      if (!current || next.pointerId !== current.pointerId) return
      const held = bodies.current[current.index]
      held.x = next.clientX - current.startX
      held.y = next.clientY - current.startY
      const elapsed = next.timeStamp - current.lastT
      if (elapsed > 0) {
        // Smoothed finger velocity, handed to the spring on release.
        const blend = Math.min(1, elapsed / 50)
        current.vx +=
          ((next.clientX - current.lastX) / (elapsed / 1000) - current.vx) *
          blend
        current.vy +=
          ((next.clientY - current.lastY) / (elapsed / 1000) - current.vy) *
          blend
      }
      current.lastX = next.clientX
      current.lastY = next.clientY
      current.lastT = next.timeStamp
      wake()
    }
    const end = (next: PointerEvent) => {
      const current = drag.current
      if (!current || next.pointerId !== current.pointerId) return
      const held = bodies.current[current.index]
      const limit = 1600
      held.vx = Math.max(-limit, Math.min(limit, current.vx))
      held.vy = Math.max(-limit, Math.min(limit, current.vy))
      drag.current = null
      node.removeEventListener("pointermove", move)
      node.removeEventListener("pointerup", end)
      node.removeEventListener("pointercancel", end)
      if (node.hasPointerCapture(next.pointerId)) {
        node.releasePointerCapture(next.pointerId)
      }
      wake()
    }
    node.addEventListener("pointermove", move)
    node.addEventListener("pointerup", end)
    node.addEventListener("pointercancel", end)
    wake()
  }

  return {
    containerRef,
    faceRef: (index: number, node: HTMLElement | null) => {
      nodes.current[index] = node
    },
    onPointerDown,
  }
}
