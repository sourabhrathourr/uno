import { useSyncExternalStore } from "react"

import { useIsMobileWeb } from "./use-is-mobile-web"
import type { ReactNode } from "react"

const noopSubscribe = () => () => {}

/** False while the server HTML is being hydrated, true afterwards. */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false
  )
}

/**
 * Renders the desktop or the mobile-web tree without a flash of the wrong one.
 *
 * Before hydration the server cannot know the viewport, so both trees are in
 * the HTML and CSS (the `mweb` variant) shows the right one. Once hydrated,
 * only the matching tree stays mounted. The desktop wrapper is
 * `display: contents`, so desktop layout is unchanged.
 */
export function MobileWebSwitch({
  desktop,
  mobile,
}: {
  desktop: () => ReactNode
  mobile: () => ReactNode
}) {
  const isMobileWeb = useIsMobileWeb()
  const hydrated = useHydrated()

  return (
    <>
      {(!hydrated || !isMobileWeb) && (
        <div className="contents mweb:hidden">{desktop()}</div>
      )}
      {(!hydrated || isMobileWeb) && (
        <div className="hidden mweb:contents">{mobile()}</div>
      )}
    </>
  )
}
