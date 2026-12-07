import { SectionHeading } from "./section-heading"

const STEPS = [
  {
    title: "Sign in",
    text: "Use your Gannon Google account, or create an account with your email address.",
  },
  {
    title: "Pick a time",
    text: "Open the weekly schedule, choose your course, and select an open slot with a tutor.",
  },
  {
    title: "Meet your tutor",
    text: "Your session shows up under your bookings with the course, tutor and time.",
  },
]

export function HowItWorks() {
  return (
    <section id="how-it-works" aria-labelledby="how-title" className="scroll-mt-20 border-t bg-stone-50/70">
      <div className="mx-auto max-w-6xl px-5 py-24 sm:px-6 lg:px-8 lg:py-28">
        <SectionHeading
          id="how-title"
          eyebrow="How it works"
          title="From question to session in three steps."
          align="center"
        />
        <ol className="relative mt-16 grid gap-10 md:grid-cols-3 md:gap-8">
          {/* connector line on desktop */}
          <div aria-hidden="true" className="absolute left-[16.66%] right-[16.66%] top-5 hidden h-px bg-brand-200 md:block" />
          {STEPS.map((s, i) => (
            <li key={s.title} className="relative flex gap-5 md:flex-col md:items-center md:text-center">
              <span className="relative z-10 flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-brand-200 bg-white text-base font-semibold text-primary shadow-sm">
                {i + 1}
              </span>
              <div className="md:mt-6 md:max-w-xs">
                <h3 className="text-xl font-semibold tracking-tight text-foreground">{s.title}</h3>
                <p className="mt-2 text-base leading-relaxed text-stone-600 sm:text-lg">{s.text}</p>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}
