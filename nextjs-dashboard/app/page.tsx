import { redirect } from "next/navigation"
import { getCurrentUser } from "@/lib/auth"
import { getHomePath } from "@/lib/roles"
import { SiteHeader } from "@/components/landing/site-header"
import { Hero } from "@/components/landing/hero"
import { Features } from "@/components/landing/features"
import { HowItWorks } from "@/components/landing/how-it-works"
import { ForStaff } from "@/components/landing/for-staff"
import { Faq } from "@/components/landing/faq"
import { CtaBand } from "@/components/landing/cta-band"
import { SiteFooter } from "@/components/landing/site-footer"

export const dynamic = "force-dynamic"

// Public landing page. Signed-in users go straight to their role's home page.
export default async function Home() {
  const user = await getCurrentUser()
  if (user) redirect(getHomePath(user.role))

  return (
    <div className="min-h-screen bg-background text-foreground antialiased">
      {/* Smooth in-page anchor scrolling, scoped to this page (respects reduced motion). */}
      <style>{`@media (prefers-reduced-motion: no-preference) { html { scroll-behavior: smooth; } }`}</style>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[60] focus:rounded-md focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-primary-foreground"
      >
        Skip to content
      </a>
      <SiteHeader />
      <main id="main">
        <Hero />
        <Features />
        <HowItWorks />
        <ForStaff />
        <Faq />
        <CtaBand />
      </main>
      <SiteFooter />
    </div>
  )
}
