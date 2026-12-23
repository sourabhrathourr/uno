import { useSyncExternalStore } from "react"

/**
 * The one switch between the desktop layout and the mobile-web layout.
 * Keep in sync with the `mweb` Tailwind variant in packages/ui globals.css.
 */
export const MOBILE_WEB_MAX_WIDTH = 680
export const MOBILE_WEB_QUERY = `(max-width: ${MOBILE_WEB_MAX_WIDTH}px)`

function subscribe(onChange: () => void) {
  if (typeof window === "undefined" || !("matchMedia" in window)) {
    return () => {}
  }
  const media = window.matchMedia(MOBILE_WEB_QUERY)
  media.addEventListener("change", onChange)
  return () => media.removeEventListener("change", onChange)
}

function getSnapshot() {
  if (typeof window === "undefined" || !("matchMedia" in window)) return false
  return window.matchMedia(MOBILE_WEB_QUERY).matches
}

// The server cannot know the viewport. Hydration therefore starts as
// "desktop" (the same as the old local useMediaQuery) and flips right after;
// client-side navigations get the right answer on the first render. Use
// <MobileWebSwitch> to avoid painting the wrong layout before hydration.
function getServerSnapshot() {
  return false
}

export function useIsMobileWeb(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)
}
