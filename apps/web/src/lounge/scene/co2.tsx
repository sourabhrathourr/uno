import { useEffect, useMemo, useRef } from "react"
import { useFrame, useThree } from "@react-three/fiber"
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  NormalBlending,
  ShaderMaterial,
  Vector2,
} from "three"

import { ROOM, STAGE } from "../layout"
import { useBeat } from "./beat-context"

/**
 * CO2 cannons along the front of the stage, like at a concert: while the DJ
 * holds the button, white jets shoot up to the ceiling and billow out, and a
 * low haze rolls over the dance floor after. Everyone sees the same blast
 * (the DJ's button is relayed to the room).
 */

/** Live cannon state; written by the DJ button or the room relay. */
export const co2 = {
  on: false,
  /** When the button was last pressed (ms), so a lost release can't stick. */
  pressedAt: 0,
}

/** A blast can't run longer than this, even if the release never arrives. */
export const MAX_BLAST_MS = 6_000

export function setCo2(on: boolean) {
  co2.on = on
  if (on) co2.pressedAt = performance.now()
}

const CANNONS = [-5.6, -3.1, 3.1, 5.6].map((x) => ({
  x,
  y: STAGE.top + 0.32,
  z: STAGE.maxZ - 0.35,
}))
const POOL = 1_400
const JET_RATE = 95
const SPILL_RATE = 18

export function Co2Cannons() {
  return (
    <group>
      {CANNONS.map((cannon) => (
        <group key={cannon.x} position={[cannon.x, STAGE.top, cannon.z]}>
          <mesh position={[0, 0.12, 0]}>
            <boxGeometry args={[0.42, 0.24, 0.42]} />
            <meshStandardMaterial
              color="#16151b"
              roughness={0.5}
              metalness={0.6}
            />
          </mesh>
          <mesh position={[0, 0.3, 0]}>
            <cylinderGeometry args={[0.07, 0.1, 0.16, 12]} />
            <meshStandardMaterial
              color="#2a2932"
              roughness={0.35}
              metalness={0.8}
            />
          </mesh>
        </group>
      ))}
      <Co2Plumes />
    </group>
  )
}

type Particle = {
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
  age: number
  life: number
  /** Size at birth and at death (metres). */
  from: number
  to: number
  peak: number
  spill: boolean
}

function Co2Plumes() {
  const beat = useBeat()
  const { gl, camera } = useThree()
  const particles = useRef<Array<Particle>>([])
  const carry = useRef({ jet: 0, spill: 0 })
  const buffer = useMemo(() => new Vector2(), [])

  const { geometry, material } = useMemo(() => {
    const plumes = new BufferGeometry()
    plumes.setAttribute(
      "position",
      new BufferAttribute(new Float32Array(POOL * 3), 3)
    )
    plumes.setAttribute("aSize", new BufferAttribute(new Float32Array(POOL), 1))
    plumes.setAttribute(
      "aAlpha",
      new BufferAttribute(new Float32Array(POOL), 1)
    )
    plumes.setAttribute("aSeed", new BufferAttribute(new Float32Array(POOL), 1))
    plumes.setDrawRange(0, 0)
    const puff = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: NormalBlending,
      uniforms: {
        uScale: { value: 400 },
        uTint: { value: new Color("#ffffff") },
        uFlash: { value: 0 },
      },
      vertexShader: /* glsl */ `
        attribute float aSize;
        attribute float aAlpha;
        attribute float aSeed;
        uniform float uScale;
        varying float vAlpha;
        varying float vSeed;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = min(900.0, aSize * uScale / max(0.1, -mv.z));
          vAlpha = aAlpha;
          vSeed = aSeed;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uTint;
        uniform float uFlash;
        varying float vAlpha;
        varying float vSeed;
        void main() {
          vec2 p = gl_PointCoord * 2.0 - 1.0;
          float r = dot(p, p);
          if (r > 1.0) discard;
          // Soft, slightly lumpy puff so overlapping ones look like smoke.
          float lump = 0.82 + 0.18 * sin(atan(p.y, p.x) * 3.0 + vSeed * 6.283);
          float a = smoothstep(1.0, 0.0, r / lump) * vAlpha;
          vec3 color = mix(vec3(0.93, 0.95, 1.0), uTint, 0.22) * (0.85 + uFlash * 0.4);
          gl_FragColor = vec4(color, a);
        }
      `,
    })
    return { geometry: plumes, material: puff }
  }, [])

  useEffect(
    () => () => {
      geometry.dispose()
      material.dispose()
    },
    [geometry, material]
  )

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05)
    const now = performance.now()
    if (co2.on && now - co2.pressedAt > MAX_BLAST_MS) co2.on = false
    const list = particles.current

    if (co2.on) {
      carry.current.jet += JET_RATE * dt
      carry.current.spill += SPILL_RATE * dt
      while (carry.current.jet >= 1 && list.length < POOL) {
        carry.current.jet -= 1
        for (const cannon of CANNONS) {
          if (list.length >= POOL) break
          const speed = 10.5 + Math.random() * 3
          list.push({
            x: cannon.x + (Math.random() - 0.5) * 0.08,
            y: cannon.y,
            z: cannon.z + (Math.random() - 0.5) * 0.08,
            vx: (Math.random() - 0.5) * 0.9,
            vy: speed,
            vz: 0.35 + (Math.random() - 0.5) * 0.9,
            age: 0,
            life: 1.5 + Math.random() * 1.1,
            from: 0.12,
            to: 2.1 + Math.random() * 1.2,
            peak: 0.55 + Math.random() * 0.2,
            spill: false,
          })
        }
      }
      while (carry.current.spill >= 1 && list.length < POOL) {
        carry.current.spill -= 1
        for (const cannon of CANNONS) {
          if (list.length >= POOL) break
          const angle = Math.PI * (0.15 + Math.random() * 0.7)
          const speed = 0.8 + Math.random() * 1.4
          list.push({
            x: cannon.x,
            y: cannon.y - 0.1,
            z: cannon.z + 0.2,
            vx: Math.cos(angle) * speed * (Math.random() < 0.5 ? -1 : 1),
            vy: 0.15,
            vz: Math.sin(angle) * speed + 0.6,
            age: 0,
            life: 3.5 + Math.random() * 2.5,
            from: 0.6,
            to: 3.2 + Math.random() * 1.5,
            peak: 0.16 + Math.random() * 0.08,
            spill: true,
          })
        }
      }
    } else {
      carry.current.jet = 0
      carry.current.spill = 0
    }

    // Step and pack the live ones.
    const position = geometry.getAttribute("position") as BufferAttribute
    const size = geometry.getAttribute("aSize") as BufferAttribute
    const alpha = geometry.getAttribute("aAlpha") as BufferAttribute
    const seed = geometry.getAttribute("aSeed") as BufferAttribute
    const ceiling = ROOM.height - 0.5
    let live = 0
    for (let i = 0; i < list.length; i++) {
      const p = list[i]
      p.age += dt
      const t = p.age / p.life
      if (t >= 1) continue
      // Jets slow hard as they hit still air, then drift and spread.
      const drag = Math.exp(-dt * (p.spill ? 0.6 : 2.4))
      p.vx *= drag
      p.vy = p.vy * drag + (p.spill ? -0.05 : 0.25) * dt
      p.vz *= drag
      p.x += p.vx * dt
      p.y += p.vy * dt
      p.z += p.vz * dt
      if (p.y > ceiling) {
        p.y = ceiling
        p.vy = 0
      }
      if (p.spill && p.y < 0.25) p.y = 0.25
      if (p.spill && p.y > STAGE.top + 0.4 && p.z > STAGE.maxZ) p.vy -= 0.6 * dt
      list[live] = p
      position.setXYZ(live, p.x, p.y, p.z)
      size.setX(live, p.from + (p.to - p.from) * Math.sqrt(t))
      const fadeIn = Math.min(1, t / (p.spill ? 0.15 : 0.06))
      alpha.setX(live, p.peak * fadeIn * Math.pow(1 - t, 1.4))
      seed.setX(live, (i * 0.6180339) % 1)
      live++
    }
    list.length = live
    geometry.setDrawRange(0, live)
    if (live) {
      position.needsUpdate = true
      size.needsUpdate = true
      alpha.needsUpdate = true
      seed.needsUpdate = true
    }

    // Point size in pixels per metre at distance 1.
    gl.getDrawingBufferSize(buffer)
    material.uniforms.uScale.value =
      camera.projectionMatrix.elements[5] * buffer.y * 0.5
    ;(material.uniforms.uTint.value as Color).copy(beat.colors[0])
    material.uniforms.uFlash.value = beat.kick
  })

  return (
    <points geometry={geometry} frustumCulled={false} renderOrder={5}>
      <primitive object={material} attach="material" />
    </points>
  )
}
