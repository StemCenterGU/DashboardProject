import Link from "next/link"
import { ArrowRight } from "lucide-react"
import { Button } from "@/components/ui/button"
import { ProductPreview } from "./product-preview"

export function Hero() {
  return (
    <section aria-labelledby="hero-title" className="relative overflow-hidden">
      {/* Faint dotted background, fading out toward the edges */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10 [mask-image:radial-gradient(ellipse_70%_60%_at_50%_30%,black,transparent)]"
        style={{
          backgroundImage: "radial-gradient(rgb(120 113 108 / 0.22) 1px, transparent 1px)",
          backgroundSize: "22px 22px",
        }}
      />
      <div className="mx-auto grid max-w-6xl items-center gap-14 px-5 pb-24 pt-16 sm:px-6 sm:pt-20 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] lg:gap-12 lg:px-8 lg:pb-28 lg:pt-24">
        <div className="max-w-xl">
          <p className="inline-flex items-center gap-2 rounded-full border border-brand-200 bg-brand-50 px-3.5 py-1.5 text-sm font-medium text-brand-800">
            <span className="h-1.5 w-1.5 rounded-full bg-primary" aria-hidden="true" />
            Gannon University STEM Center
          </p>
          <h1
            id="hero-title"
            className="mt-6 text-5xl font-semibold leading-[1.04] tracking-[-0.03em] text-foreground sm:text-6xl lg:text-[3.25rem] xl:text-[3.75rem]"
          >
            STEM tutoring,{" "}
            <br className="hidden sm:block" />
            booked in minutes.
          </h1>
          <p className="mt-6 max-w-xl text-lg leading-relaxed text-stone-700 sm:text-xl">
            See when tutors are available this week, reserve a one-on-one session for your course, and keep
            every booking in one place.
          </p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <Button asChild size="lg" className="h-12 px-7 text-base">
              <Link href="/register">
                Book a session
                <ArrowRight />
              </Link>
            </Button>
            <Button asChild size="lg" variant="outline" className="h-12 px-7 text-base">
              <Link href="/login">Sign in</Link>
            </Button>
          </div>
          <p className="mt-5 text-base text-stone-600">
            Sign in with your Gannon Google account, or create an account with your email.
          </p>
        </div>

        <div className="sm:pb-14 sm:pl-6 lg:pl-8">
          <ProductPreview />
        </div>
      </div>
    </section>
  )
}
