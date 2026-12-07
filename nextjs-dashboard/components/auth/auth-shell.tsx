import type { ReactNode } from "react"
import Link from "next/link"
import { ArrowLeft, BellRing, CalendarCheck2, Check, Clock, ShieldCheck, User } from "lucide-react"
import { Wordmark } from "@/components/landing/wordmark"

const POINTS = [
  { icon: CalendarCheck2, title: "See open times at a glance", text: "One weekly schedule shows every tutor and every free hour." },
  { icon: Clock, title: "Book in under a minute", text: "Pick your course and a time. No back-and-forth emails." },
  { icon: BellRing, title: "Stay in the loop", text: "Reminders and updates arrive right in the app." },
] as const

/**
 * Shared layout for the sign-in and sign-up screens.
 * Large screens: maroon brand panel on the left, form on the right.
 * Small screens: compact header with the wordmark, then the form.
 */
export function AuthShell({
  title,
  description,
  icon,
  children,
}: {
  title: string
  description?: ReactNode
  icon?: ReactNode
  children: ReactNode
}) {
  return (
    <div className="min-h-screen bg-background lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] xl:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
      <BrandPanel />

      <main className="relative flex min-h-screen flex-col px-5 py-6 sm:px-10 lg:py-10">
        <div className="flex items-center justify-between">
          <Wordmark className="lg:hidden" />
          <Link
            href="/"
            className="ml-auto inline-flex items-center gap-1.5 rounded-md px-2 py-1.5 text-base font-medium text-stone-700 transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden />
            Back to home
          </Link>
        </div>

        <div className="flex flex-1 items-center justify-center py-10">
          <div className="w-full max-w-[440px]">
            <header className="mb-8">
              {icon && <div className="mb-5">{icon}</div>}
              <h1 className="text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">{title}</h1>
              {description && <p className="mt-3 text-lg leading-relaxed text-stone-700">{description}</p>}
            </header>
            {children}
          </div>
        </div>

        <p className="flex items-center justify-center gap-2 text-center text-sm text-stone-600">
          <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden />
          Gannon University STEM Center &middot; Your sessions stay private
        </p>
      </main>
    </div>
  )
}

function BrandPanel() {
  return (
    <aside className="relative hidden overflow-hidden bg-brand-900 text-white lg:sticky lg:top-0 lg:flex lg:h-screen lg:flex-col lg:justify-between lg:p-12 xl:p-16">
      {/* soft depth: two blurred glows and a faint grid */}
      <div aria-hidden className="pointer-events-none absolute -left-32 -top-32 h-[28rem] w-[28rem] rounded-full bg-brand-600/40 blur-3xl" />
      <div aria-hidden className="pointer-events-none absolute -bottom-40 -right-24 h-[30rem] w-[30rem] rounded-full bg-brand-700/50 blur-3xl" />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-[0.04]"
        style={{
          backgroundImage:
            "linear-gradient(to right, white 1px, transparent 1px), linear-gradient(to bottom, white 1px, transparent 1px)",
          backgroundSize: "48px 48px",
        }}
      />

      <div className="relative">
        <Wordmark inverted />
      </div>

      <div className="relative my-10 max-w-lg">
        <p className="text-base font-semibold uppercase tracking-[0.14em] text-brand-200">STEM tutoring</p>
        <h2 className="mt-4 text-4xl font-semibold leading-[1.1] tracking-tight xl:text-5xl">
          Get help with your course, on your schedule.
        </h2>
        <ul className="mt-8 space-y-5 [@media(max-height:700px)]:hidden">
          {POINTS.map(({ icon: Icon, title, text }) => (
            <li key={title} className="flex gap-4">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-white/10 ring-1 ring-white/15">
                <Icon className="h-5 w-5 text-brand-100" aria-hidden />
              </span>
              <div>
                <p className="text-lg font-semibold">{title}</p>
                <p className="mt-0.5 text-base leading-relaxed text-brand-100">{text}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>

      <BookingCard />
    </aside>
  )
}

/** Decorative preview of a confirmed booking */
function BookingCard() {
  return (
    <div aria-hidden className="relative max-w-sm rounded-xl bg-white p-5 text-foreground shadow-2xl shadow-black/30 [@media(max-height:860px)]:hidden">
      <div className="flex items-center gap-2.5">
        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-brand-50 text-primary">
          <Check className="h-4 w-4" />
        </span>
        <p className="text-base font-semibold">Session booked</p>
        <span className="ml-auto rounded-full bg-brand-50 px-2.5 py-0.5 text-sm font-medium text-brand-800">Wed</span>
      </div>
      <div className="mt-4 space-y-2 text-base text-stone-800">
        <p className="flex items-center gap-2.5">
          <CalendarCheck2 className="h-4 w-4 text-stone-500" /> Calculus I
        </p>
        <p className="flex items-center gap-2.5">
          <User className="h-4 w-4 text-stone-500" /> Tutor A.
        </p>
        <p className="flex items-center gap-2.5">
          <Clock className="h-4 w-4 text-stone-500" /> 10:00 &ndash; 11:00 AM
        </p>
      </div>
    </div>
  )
}
