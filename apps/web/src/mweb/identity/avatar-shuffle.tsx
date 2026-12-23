import { Shuffle, UserRound } from "lucide-react"

import { Avatar } from "../avatars"
import { IconButton } from "../ui"

/**
 * Your face, large: a 3D head cut-out with a small round shuffle button on its
 * lower right. The face pops in each time it changes. With no face yet (no
 * set chosen) it shows an open seat: a thin ring, like the lobby's empty seats.
 */
export function AvatarShuffle({
  avatarId,
  name,
  size = 120,
  onShuffle,
  canShuffle = true,
}: {
  avatarId: string | null
  name: string
  size?: number
  onShuffle: () => void
  /** Hide the shuffle button (for example before a set is chosen). */
  canShuffle?: boolean
}) {
  const ring = Math.round(size * 0.82)
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      {avatarId ? (
        <div
          // Re-keyed on every change so the pop-in replays.
          key={avatarId}
          data-mw-motion
          className="animate-[mw-pop-in_var(--mw-dur-slow)_var(--mw-ease-spring)_both]"
        >
          <Avatar
            id={avatarId}
            size={size}
            name={name}
            alt={name ? `${name}'s avatar` : "Your avatar"}
          />
        </div>
      ) : (
        <span
          role="img"
          aria-label="No face yet"
          className="absolute top-1/2 left-1/2 grid -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border-[1.5px] border-mw-hairline-strong text-mw-text-4"
          style={{ width: ring, height: ring }}
        >
          <UserRound
            strokeWidth={1.75}
            style={{ width: ring * 0.36, height: ring * 0.36 }}
          />
        </span>
      )}
      {canShuffle && avatarId && (
        <IconButton
          aria-label="Shuffle avatar"
          title="Shuffle avatar"
          size="sm"
          onClick={onShuffle}
          className="absolute right-0 bottom-1 shadow-[0_0_0_3px_var(--mw-bg)]"
        >
          <Shuffle strokeWidth={2.25} />
        </IconButton>
      )}
    </div>
  )
}
