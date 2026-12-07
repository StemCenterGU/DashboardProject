import { Bell, CalendarCheck, CalendarDays, CalendarX, Clock, EyeOff } from "lucide-react"
import { SectionHeading } from "./section-heading"

const FEATURES = [
  {
    icon: CalendarCheck,
    title: "Book in a few clicks",
    text: "Pick your course, choose an open time with a tutor, and confirm. No back-and-forth emails.",
  },
  {
    icon: Clock,
    title: "Open times at a glance",
    text: "The weekly schedule shows which tutor slots are open and which are already taken.",
  },
  {
    icon: EyeOff,
    title: "Private by default",
    text: "Other people's sessions appear only as “Booked”. Your details stay between you and your tutor.",
  },
  {
    icon: CalendarX,
    title: "Cancel when plans change",
    text: "See your upcoming sessions and cancel the ones you can no longer make, so the slot opens up again.",
  },
  {
    icon: CalendarDays,
    title: "Calendar view",
    text: "Switch to a calendar layout to see your sessions alongside the rest of your week.",
  },
  {
    icon: Bell,
    title: "In-app notifications",
    text: "Tutors and staff are notified at each step, from new bookings to schedule approvals.",
  },
]

export function Features() {
  return (
    <section id="features" aria-labelledby="features-title" className="scroll-mt-20 border-t bg-background">
      <div className="mx-auto max-w-6xl px-5 py-24 sm:px-6 lg:px-8 lg:py-28">
        <SectionHeading
          id="features-title"
          eyebrow="Features"
          title="Everything you need to get help on time."
          description="Built around how the STEM Center actually runs: a shared weekly schedule, clear availability, and bookings you control."
        />
        <ul className="mt-14 grid gap-px overflow-hidden rounded-xl border bg-border sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((f) => (
            <li key={f.title} className="bg-card p-7 sm:p-8">
              <span className="flex h-10 w-10 items-center justify-center rounded-lg border border-brand-100 bg-brand-50 text-primary">
                <f.icon className="h-5 w-5" aria-hidden="true" />
              </span>
              <h3 className="mt-5 text-lg font-semibold tracking-tight text-foreground">{f.title}</h3>
              <p className="mt-2 text-base leading-relaxed text-stone-600">{f.text}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}
