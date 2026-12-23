import { createFileRoute } from "@tanstack/react-router"

import { MobileWebSwitch } from "@/mweb/mobile-web-switch"
import { MwebLanding } from "@/mweb/intro/mweb-landing"
import { DesktopLanding } from "@/mweb/desktop/desktop-landing"

export const Route = createFileRoute("/")({ component: App })

function App() {
  return (
    <MobileWebSwitch
      desktop={() => <DesktopLanding />}
      mobile={() => <MwebLanding />}
    />
  )
}
