import { BarChart3, Check, ClipboardList, ShieldCheck, Users } from "lucide-react"
import { cn } from "@/lib/utils"
import { SectionHeading } from "./section-heading"

const WORKFLOW = [
  { title: "Tutor proposes", text: "Tutors submit the weekly hours they can cover." },
  { title: "Admin reviews", text: "An administrator reviews and adjusts the proposal if needed." },
  { title: "Tutor confirms", text: "The tutor checks any changes and confirms the schedule." },
  { title: "Approved", text: "The admin gives final approval and the hours go live." },
]

const ROLES = [
  {
    icon: Users,
    title: "Tutors",
    text: "Manage your own appointments, write client session reports, and set your weekly availability. Open or close extra on-call hours yourself.",
  },
  {
    icon: BarChart3,
    title: "Student managers",
    text: "Oversee every tutor's sessions and reports, and follow usage through analytics.",
  },
  {
    icon: ShieldCheck,
    title: "Administrators",
    text: "Manage users and roles, approve schedules, set up forms, review analytics dashboards, and export to CSV.",
  },
]

function ApprovalCard() {
  // Decorative mock of an availability request; not live data.
  const states = ["done", "done", "current", "todo"] as const
  return (
    <div aria-hidden="true" className="select-none rounded-xl border border-stone-200 bg-white p-5 shadow-[0_1px_2px_rgba(28,25,23,0.04),0_12px_32px_-12px_rgba(28,25,23,0.14)] sm:p-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-base font-semibold text-stone-900">Availability request</p>
          <p className="mt-0.5 text-[13px] text-stone-600">Tutor A. &middot; Fall semester</p>
        </div>
        <span className="rounded-full border border-brand-200 bg-brand-50 px-2.5 py-0.5 text-xs font-medium text-brand-800">
          Awaiting tutor
        </span>
      </div>

      <ol className="mt-5 grid grid-cols-4 gap-2">
        {WORKFLOW.map((step, i) => {
          const s = states[i]
          return (
            <li key={step.title} className="flex flex-col gap-2">
              <span className={cn("h-1 rounded-full", s === "todo" ? "bg-stone-200" : s === "current" ? "bg-brand-300" : "bg-primary")} />
              <span className={cn("text-xs font-medium leading-tight sm:text-[13px]", s === "todo" ? "text-stone-500" : "text-stone-700")}>
                {step.title}
              </span>
            </li>
          )
        })}
      </ol>

      <div className="mt-5 overflow-hidden rounded-lg border border-stone-200">
        <div className="grid grid-cols-[1fr_auto_auto] gap-3 border-b border-stone-200 bg-stone-50 px-3 py-2 text-xs font-medium uppercase tracking-wide text-stone-600">
          <span>Day</span>
          <span>Hours</span>
          <span className="w-16 text-right">Type</span>
        </div>
        {[
          { d: "Monday", h: "10:00 – 12:00", t: "Fixed" },
          { d: "Wednesday", h: "2:00 – 3:00", t: "Fixed", edited: true },
          { d: "Thursday", h: "2:00 – 4:00", t: "On-call" },
        ].map((r) => (
          <div key={r.d} className="grid grid-cols-[1fr_auto_auto] items-center gap-3 border-b border-stone-100 px-3 py-2.5 text-[13px] sm:text-sm last:border-0">
            <span className="flex items-center gap-2 font-medium text-stone-800">
              {r.d}
              {r.edited ? <span className="hidden whitespace-nowrap rounded bg-stone-100 px-1.5 py-0.5 text-xs font-medium text-stone-600 sm:inline-block">Edited by admin</span> : null}
            </span>
            <span className="whitespace-nowrap tabular-nums text-stone-600">{r.h}</span>
            <span className={cn("w-16 text-right text-xs font-medium", r.t === "Fixed" ? "text-primary" : "text-stone-600")}>{r.t}</span>
          </div>
        ))}
      </div>

      <div className="mt-5 flex items-center justify-end gap-2">
        <span className="rounded-md border border-stone-200 px-3 py-1.5 text-[13px] font-medium text-stone-700">Request changes</span>
        <span className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-[13px] font-medium text-primary-foreground">
          <Check className="h-3.5 w-3.5" strokeWidth={2.5} />
          Confirm schedule
        </span>
      </div>
    </div>
  )
}

export function ForStaff() {
  return (
    <section id="for-staff" aria-labelledby="staff-title" className="scroll-mt-20 border-t bg-background">
      <div className="mx-auto max-w-6xl px-5 py-24 sm:px-6 lg:px-8 lg:py-28">
        <div className="grid items-center gap-14 lg:grid-cols-2 lg:gap-16">
          <div>
            <SectionHeading
              id="staff-title"
              eyebrow="For tutors & staff"
              title="Schedules everyone has agreed to."
              description="Tutor availability goes through a clear approval loop, so the hours students see are the hours that were signed off. Everyone is notified in the app at each step."
            />
            <ol className="mt-10 space-y-0">
              {WORKFLOW.map((step, i) => (
                <li key={step.title} className="relative flex gap-4 pb-7 last:pb-0">
                  {i < WORKFLOW.length - 1 ? (
                    <span aria-hidden="true" className="absolute left-[15px] top-8 h-[calc(100%-2rem)] w-px bg-brand-200" />
                  ) : null}
                  <span
                    className={cn(
                      "relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold",
                      i === WORKFLOW.length - 1
                        ? "bg-primary text-primary-foreground"
                        : "border border-brand-200 bg-brand-50 text-primary",
                    )}
                  >
                    {i === WORKFLOW.length - 1 ? <Check className="h-4 w-4" strokeWidth={2.5} aria-hidden="true" /> : i + 1}
                  </span>
                  <div className="pt-1">
                    <h3 className="text-base font-semibold sm:text-lg text-foreground">{step.title}</h3>
                    <p className="mt-1 text-base leading-relaxed text-stone-600">{step.text}</p>
                  </div>
                </li>
              ))}
            </ol>
            <p className="mt-8 flex gap-3 rounded-lg border bg-stone-50 p-4 text-base leading-relaxed text-stone-700">
              <ClipboardList className="mt-1 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
              <span>
                Each tutor has <span className="font-medium text-foreground">fixed weekly hours</span> approved by an
                administrator, plus <span className="font-medium text-foreground">on-call hours</span> they can open or
                close themselves.
              </span>
            </p>
          </div>
          <ApprovalCard />
        </div>

        <ul className="mt-20 grid gap-5 md:grid-cols-3">
          {ROLES.map((r) => (
            <li key={r.title} className="rounded-xl border bg-card p-7 transition-shadow hover:shadow-[0_8px_24px_-12px_rgba(28,25,23,0.18)]">
              <r.icon className="h-5 w-5 text-primary" aria-hidden="true" />
              <h3 className="mt-4 text-lg font-semibold tracking-tight text-foreground">{r.title}</h3>
              <p className="mt-2 text-base leading-relaxed text-stone-600">{r.text}</p>
            </li>
          ))}
        </ul>
        <p className="mt-6 text-base text-stone-600">
          Staff roles are assigned by an administrator after you sign in.
        </p>
      </div>
    </section>
  )
}
