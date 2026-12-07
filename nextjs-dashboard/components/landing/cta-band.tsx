import Link from "next/link"
import { ArrowRight } from "lucide-react"
import { Button } from "@/components/ui/button"

export function CtaBand() {
  return (
    <section aria-labelledby="cta-title" className="bg-background px-5 pb-24 sm:px-6 lg:px-8">
      <div className="relative mx-auto max-w-6xl overflow-hidden rounded-2xl bg-primary px-6 py-14 text-primary-foreground sm:px-12 sm:py-16">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-60 [mask-image:linear-gradient(to_left,black,transparent_70%)]"
          style={{
            backgroundImage: "radial-gradient(rgb(255 255 255 / 0.18) 1px, transparent 1px)",
            backgroundSize: "20px 20px",
          }}
        />
        <div className="relative flex flex-col gap-8 md:flex-row md:items-center md:justify-between">
          <div className="max-w-xl">
            <h2 id="cta-title" className="[text-wrap:balance] text-3xl font-semibold tracking-tight sm:text-4xl lg:text-[2.75rem]">
              Ready for your next session?
            </h2>
            <p className="mt-3 text-lg leading-relaxed text-brand-50 lg:text-xl">
              Create an account or sign in with your Gannon Google account to see this week&apos;s open times.
            </p>
          </div>
          <div className="flex flex-col gap-3 sm:flex-row">
            <Button asChild size="lg" className="h-12 bg-white px-7 text-base text-primary hover:bg-brand-50 focus-visible:ring-white focus-visible:ring-offset-primary">
              <Link href="/register">
                Book a session
                <ArrowRight />
              </Link>
            </Button>
            <Button asChild size="lg" variant="outline" className="h-12 border-white/30 bg-transparent px-7 text-base text-white hover:bg-white/10 hover:text-white focus-visible:ring-white focus-visible:ring-offset-primary">
              <Link href="/login">Sign in</Link>
            </Button>
          </div>
        </div>
      </div>
    </section>
  )
}
