import { useEffect, useState } from "react"

import { playerInitials } from "@workspace/game"
import { cn } from "@workspace/ui/lib/utils"

import { faceForPlayer, getMwebAvatar } from "./registry"
import { useRoomFace } from "./room-faces"
import type { CSSProperties } from "react"

const dimmedClass = "opacity-50 grayscale"
const boxBase = "relative inline-block shrink-0 select-none"

type AvatarProps = {
  /** Avatar id ("m01" … "f15"). Unknown or missing ids show initials. */
  id: string | null | undefined
  /** Width and height in px. */
  size?: number
  /** Accessible name. Pass `alt=""` when the name is printed next to it. */
  alt?: string
  /** Used for the initials fallback. */
  name?: string
  /** Folded / out players: greyscale at 50%. */
  dimmed?: boolean
  className?: string
  style?: CSSProperties
}

/**
 * One 3D face from the bundled set: a transparent head cut-out, no disc
 * behind it. Folded or out players pass `dimmed`.
 */
export function Avatar({
  id,
  size = 48,
  alt,
  name,
  dimmed = false,
  className,
  style,
}: AvatarProps) {
  const avatar = getMwebAvatar(id)
  const [failed, setFailed] = useState(false)

  useEffect(() => setFailed(false), [avatar?.src])

  if (!avatar || failed) {
    return (
      <InitialsDisc
        name={name ?? ""}
        size={size}
        dimmed={dimmed}
        className={className}
        style={style}
        alt={alt}
      />
    )
  }

  return (
    <span
      className={cn(boxBase, className)}
      style={{ width: size, height: size, ...style }}
    >
      <img
        src={avatar.src}
        alt={alt ?? (name ? `${name}'s avatar` : "Avatar")}
        width={size}
        height={size}
        draggable={false}
        decoding="async"
        onError={() => setFailed(true)}
        className={cn(
          "size-full object-contain transition-[opacity,filter] duration-(--mw-dur-base)",
          dimmed && dimmedClass
        )}
      />
    </span>
  )
}

function InitialsDisc({
  name,
  size,
  dimmed,
  className,
  style,
  alt,
}: {
  name: string
  size: number
  dimmed?: boolean
  className?: string
  style?: CSSProperties
  alt?: string
}) {
  // Slightly smaller than the box so it sits like a head, not a full tile.
  const disc = Math.round(size * 0.86)
  return (
    <span
      className={cn(boxBase, "grid place-items-center", className)}
      style={{ width: size, height: size, ...style }}
    >
      <span
        role="img"
        aria-label={alt ?? (name ? `${name}'s avatar` : "Avatar")}
        className={cn(
          "grid place-items-center rounded-full bg-mw-surface-3 font-bold tracking-wide text-mw-text-2",
          dimmed && dimmedClass
        )}
        style={{
          width: disc,
          height: disc,
          fontSize: Math.max(10, size * 0.3),
        }}
      >
        {name ? playerInitials(name) : ""}
      </span>
    </span>
  )
}

/**
 * Any player's face for mobile screens (lobby seats, table, chat): always a 3D
 * head, never repeated within a room (see room-faces.ts). Their synced avatar when they have one; otherwise a stable face picked
 * from their player id (`faceForPlayer`), so older clients and desktop joins
 * still match the 3D set and look the same on every phone.
 */
export function PlayerFace({
  player,
  size = 48,
  alt,
  dimmed = false,
  className,
  style,
}: {
  player: { id?: string | null; name: string; avatarId?: string | null }
  size?: number
  /**
   * @deprecated No longer used: players without an avatar get a 3D face from
   * their id instead of the desktop animal. Kept so callers still compile.
   */
  fallbackSrc?: string | null
  alt?: string
  /** Folded / out players: greyscale at 50%. */
  dimmed?: boolean
  className?: string
  style?: CSSProperties
}) {
  // Unique within the room when the room page publishes its faces; otherwise
  // the player's own face or a stable pick from their id.
  const roomFace = useRoomFace(player.id)
  return (
    <Avatar
      id={(roomFace ?? faceForPlayer(player)).id}
      size={size}
      name={player.name}
      alt={alt}
      dimmed={dimmed}
      className={className}
      style={style}
    />
  )
}
