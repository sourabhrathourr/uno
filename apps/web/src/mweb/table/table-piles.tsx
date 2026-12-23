import { useLayoutEffect, useRef } from "react"
import { RotateCw } from "lucide-react"

import { UnoCard } from "@workspace/ui/components/uno-card"
import { cn } from "@workspace/ui/lib/utils"
import type { Card, PlayColor } from "@workspace/game"
import type { ReactNode } from "react"

const CARD_BACK: Card = {
  id: "draw-pile",
  color: "wild",
  face: { kind: "wild" },
}

/** Uno card size "sm" is 72 wide; the piles scale it for the room they have. */
const CARD_W = 72
const CARD_H = 102

export function colourLabel(color: PlayColor) {
  return color.charAt(0).toUpperCase() + color.slice(1)
}

/**
 * Deck and discard side by side in the middle of the table, with one quiet
 * chip under them for the colour in play and the turn direction.
 */
export function TablePiles({
  topDiscard,
  drawPileCount,
  canDraw,
  roulette,
  onDraw,
  currentColor,
  direction,
  onShowDirection,
  scale,
  staged,
  stagedLabel,
  orderShowing = false,
}: {
  topDiscard: Card | null
  drawPileCount: number
  /** Tapping the deck draws (or draws for the roulette). */
  canDraw: boolean
  roulette: PlayColor | null
  onDraw: () => void
  currentColor: PlayColor
  direction: 1 | -1
  onShowDirection: () => void
  scale: number
  /** Cards put up to play: drawn over the discard pile. */
  staged?: ReactNode
  /** Replaces the colour chip while cards are put up. */
  stagedLabel?: string
  /** The turn order is being drawn over the table (pressed chip). */
  orderShowing?: boolean
}) {
  const width = CARD_W * scale
  const height = CARD_H * scale
  const clockwise = direction === 1

  return (
    <div className="flex flex-col items-center gap-3">
      <div className="flex items-center gap-4">
        <div
          data-draw-pile="true"
          className={cn(
            "group relative rounded-[12px]",
            canDraw && "active:scale-[0.97]",
            "transition-transform duration-(--mw-dur-fast) ease-(--mw-ease-out)"
          )}
          style={{ width, height }}
        >
          {[2, 1].map((layer) => (
            <span
              key={layer}
              aria-hidden
              className="absolute inset-0 rounded-[8px] bg-mw-surface-1 shadow-[0_0_0_1px_rgb(255_255_255/0.06)]"
              style={{
                transform: `translate(${layer * 2}px, ${layer * -2}px)`,
              }}
            />
          ))}
          <span
            aria-hidden
            className="absolute top-1/2 left-1/2"
            style={{ transform: `translate(-50%, -50%) scale(${scale})` }}
          >
            <span inert className="pointer-events-none block">
              <UnoCard card={CARD_BACK} faceDown size="sm" static />
            </span>
          </span>
          {canDraw && (
            <span
              aria-hidden
              className="absolute -inset-1 rounded-[14px] shadow-[0_0_0_2px_var(--mw-text-1)] motion-safe:animate-pulse"
            />
          )}
          <span
            aria-hidden
            className="absolute -right-2 -bottom-2 grid h-[22px] min-w-[22px] place-items-center rounded-full bg-mw-surface-3 px-1.5 text-[11px] leading-none font-bold text-mw-text-2 tabular-nums shadow-[0_0_0_2px_var(--mw-bg)]"
          >
            {drawPileCount}
          </span>
          <button
            type="button"
            disabled={!canDraw}
            onClick={onDraw}
            aria-label={
              roulette
                ? `Draw until ${roulette}`
                : `Draw a card. ${drawPileCount} left in the deck`
            }
            className="absolute inset-0 z-20 touch-manipulation rounded-[12px] outline-none focus-visible:ring-2 focus-visible:ring-white/40 disabled:cursor-default"
          />
        </div>

        <div className="relative" style={{ width, height }}>
          <span
            aria-hidden
            className="absolute inset-0 translate-x-1 translate-y-1 rotate-[4deg] rounded-[8px] bg-mw-surface-1"
          />
          {topDiscard ? (
            <span
              className="absolute top-1/2 left-1/2"
              style={{ transform: `translate(-50%, -50%) scale(${scale})` }}
            >
              <UnoCard
                card={topDiscard}
                size="sm"
                static
                ariaLabel={undefined}
              />
            </span>
          ) : (
            <span className="absolute inset-0 rounded-[10px] border border-dashed border-mw-hairline-strong" />
          )}
          {staged && (
            <div className="absolute top-[-18%] left-1/2 z-10 -translate-x-1/2">
              {staged}
            </div>
          )}
        </div>
      </div>

      {stagedLabel ? (
        <p
          role="status"
          className="inline-flex h-8 max-w-[240px] items-center rounded-full bg-black/40 px-3 text-[12px] font-bold text-mw-text-1 backdrop-blur-md"
        >
          <span className="truncate">{stagedLabel}</span>
        </p>
      ) : (
        <button
          type="button"
          onClick={onShowDirection}
          aria-pressed={orderShowing}
          aria-label={`${colourLabel(currentColor)} in play, ${clockwise ? "clockwise" : "counter-clockwise"}. Show the turn order`}
          className={cn(
            "relative inline-flex h-8 touch-manipulation items-center gap-2 rounded-full pr-3 pl-2 text-[12px] font-semibold backdrop-blur-md transition-[background-color,color,transform] duration-(--mw-dur-fast) outline-none before:absolute before:inset-x-0 before:-inset-y-1.5 before:content-[''] focus-visible:ring-2 focus-visible:ring-white/30 active:scale-[0.97]",
            orderShowing
              ? "bg-mw-selected text-mw-on-selected"
              : "bg-mw-surface-2/90 text-mw-text-2 shadow-[0_0_0_1px_var(--mw-hairline)]"
          )}
        >
          <span
            aria-hidden
            className="size-4 rounded-full shadow-[0_0_0_2px_rgb(0_0_0/0.35)_inset]"
            style={{ background: `var(--mw-${currentColor})` }}
          />
          {colourLabel(currentColor)}
          <span aria-hidden className="h-3 w-px bg-mw-hairline-strong" />
          <RotateCw
            aria-hidden
            className={cn("size-3.5", clockwise ? "" : "-scale-x-100")}
            strokeWidth={2.4}
          />
          <span
            className={cn(
              "font-bold",
              orderShowing ? "text-mw-on-selected" : "text-mw-text-1"
            )}
          >
            Order
          </span>
        </button>
      )}
    </div>
  )
}

type FlightRect = { left: number; top: number; width: number; height: number }

const FAN_SCALE = 0.8
const FLIGHT_MS = 240
const FLIGHT_EASE = "cubic-bezier(0.22, 1, 0.36, 1)"

function prefersReducedMotion() {
  return (
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  )
}

/**
 * Flies an element from a screen rect to where it now sits (FLIP), using the
 * individual `translate` / `scale` properties so it composes with the
 * element's own transform. Skipped under reduced motion.
 */
export function flyFrom(element: HTMLElement, from: FlightRect) {
  if (prefersReducedMotion() || typeof element.animate !== "function") return
  const to = element.getBoundingClientRect()
  if (to.width === 0) return
  const dx = from.left + from.width / 2 - (to.left + to.width / 2)
  const dy = from.top + from.height / 2 - (to.top + to.height / 2)
  const scale = Math.max(0.5, Math.min(2, from.width / to.width))
  element.animate(
    [
      { translate: `${dx}px ${dy}px`, scale: String(scale) },
      { translate: "0px 0px", scale: "1" },
    ],
    { duration: FLIGHT_MS, easing: FLIGHT_EASE }
  )
}

/**
 * Cards someone has put up but not yet played (or the roulette pickup),
 * held like a hand on the discard pile: one card straight, two tilted
 * apart, three or more in a tighter fan, all pivoting on one point below.
 * Fan order is play order; the last card is on top.
 *
 * Your own staged cards fly in from their slot in the hand, lift and
 * wobble now and then so they look pick-up-able, and tapping one sends it
 * back (`onTakeBack` reports where it was so the hand can fly it home).
 */
export function StagedCardsFan({
  cards,
  label,
  canEdit,
  onCardClick,
  roulette,
  flightSource,
  onTakeBack,
}: {
  cards: Array<Card>
  label?: string
  canEdit: boolean
  onCardClick: (card: Card) => void
  roulette: boolean
  /** Where a newly staged card was in the hand, to fly it from there. */
  flightSource?: (cardId: string) => FlightRect | undefined
  /** Called with the card's screen rect just before it is taken back. */
  onTakeBack?: (cardId: string, rect: FlightRect) => void
}) {
  const nodes = useRef(new Map<string, HTMLSpanElement>())
  const seen = useRef<Set<string> | null>(null)
  const ids = cards.map((card) => card.id).join(":")

  useLayoutEffect(() => {
    const previous = seen.current
    seen.current = new Set(cards.map((card) => card.id))
    if (!previous || !flightSource) return
    for (const card of cards) {
      if (previous.has(card.id)) continue
      const from = flightSource(card.id)
      const node = nodes.current.get(card.id)
      if (from && node) flyFrom(node, from)
    }
  }, [ids])

  if (cards.length === 0) return null
  const count = cards.length
  const spread =
    count === 1 ? 0 : count === 2 ? 16 : Math.min(40, 10 * (count - 1))
  const step = count > 1 ? spread / (count - 1) : 0
  const width = CARD_W * FAN_SCALE
  const height = CARD_H * FAN_SCALE

  return (
    <div
      data-roulette-source={roulette ? "true" : undefined}
      className="flex flex-col items-center gap-1.5"
    >
      <style>{`@keyframes mw-staged-idle {
        0%, 76%, 100% { translate: 0 0; rotate: 0deg; }
        82% { translate: 0 -6px; rotate: -2.5deg; }
        88% { translate: 0 -6px; rotate: 2.5deg; }
        94% { translate: 0 -2px; rotate: -1deg; }
      }`}</style>
      <div
        // Lifted off the pile: a soft shadow separates the held cards from
        // a discard of the same colour.
        className="relative [filter:drop-shadow(0_12px_14px_rgb(0_0_0/0.55))]"
        style={{ width: width + 48, height: height + 10 }}
      >
        {cards.map((card, index) => {
          const angle = count > 1 ? -spread / 2 + step * index : 0
          return (
            <span
              key={card.id}
              ref={(node) => {
                if (node) nodes.current.set(card.id, node)
                else nodes.current.delete(card.id)
              }}
              className="absolute bottom-0 left-1/2"
              style={{
                width,
                height,
                marginLeft: -width / 2,
                transform: `rotate(${angle}deg)`,
                // A pivot well below the cards: bottoms gather, tops fan.
                transformOrigin: "50% 170%",
                zIndex: 10 + index,
              }}
            >
              <span
                data-mw-motion
                className={cn(
                  "block size-full",
                  canEdit &&
                    "motion-safe:animate-[mw-staged-idle_4.5s_ease-in-out_infinite]"
                )}
                style={{ animationDelay: `${1.4 + index * 0.18}s` }}
              >
                <span
                  className="block origin-top-left"
                  style={{ transform: `scale(${FAN_SCALE})` }}
                >
                  <UnoCard
                    card={card}
                    size="sm"
                    static={!canEdit}
                    handCardId={canEdit ? card.id : undefined}
                    onClick={
                      canEdit
                        ? (event) => {
                            const rect = (
                              event.currentTarget as HTMLElement
                            ).getBoundingClientRect()
                            onTakeBack?.(card.id, {
                              left: rect.left,
                              top: rect.top,
                              width: rect.width,
                              height: rect.height,
                            })
                            onCardClick(card)
                          }
                        : undefined
                    }
                    ariaLabel={
                      roulette
                        ? "Revealed pickup card"
                        : canEdit
                          ? "Staged card. Tap to take back"
                          : "Staged card"
                    }
                  />
                </span>
              </span>
            </span>
          )
        })}
      </div>
      {label && (
        <span className="max-w-[220px] truncate rounded-full bg-black/45 px-2.5 py-0.5 text-[11px] font-semibold text-mw-text-2 backdrop-blur-md">
          {label}
        </span>
      )}
    </div>
  )
}
