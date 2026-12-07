import Link from "next/link"
import { redirect } from "next/navigation"
import { CalendarCheck, CalendarClock, Clock, FileText, ShieldCheck, Users } from "lucide-react"
import { getCurrentUser } from "@/lib/auth"
import { getHomePath } from "@/lib/roles"
import { Button } from "@/components/ui/button"

export const dynamic = "force-dynamic"

const STUDENT_FEATURES = [
  {
    icon: CalendarCheck,
    title: "Book a session",
    text: "Pick a course, choose an open time with a tutor, and confirm in a few clicks.",
  },
  {
    icon: Clock,
    title: "See open times",
    text: "The weekly schedule shows which slots are free and which are already booked.",
  },
  {
    icon: CalendarClock,
    title: "Manage your bookings",
    text: "View your upcoming sessions and cancel ones you can no longer make.",
  },
]

const STAFF_FEATURES = [
  { icon: Users, title: "Tutors", text: "Your own appointments, availability and client reports in one place." },
  { icon: FileText, title: "Student managers", text: "Oversee every tutor's sessions, reports and usage analytics." },
  { icon: ShieldCheck, title: "Administrators", text: "Manage users and roles, schedules, approval requests and forms." },
]

const STEPS = [
  { n: "1", title: "Sign in", text: "Use your Gannon Google account, or create an account with your email." },
  { n: "2", title: "Choose a time", text: "Open Scheduling, pick a day and an available tutor slot." },
  { n: "3", title: "Show up and learn", text: "Your session appears under your bookings with all the details." },
]

// Public landing page. Signed-in users go straight to their role's home page.
export default async function Home() {
  const user = await getCurrentUser()
  if (user) redirect(getHomePath(user.role))

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b">
        <div className="container mx-auto flex h-16 items-center justify-between px-4">
          <Link href="/" className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-md bg-primary text-xs font-semibold text-primary-foreground">
              GU
            </span>
            <span className="text-base font-semibold">STEM Center</span>
          </Link>
          <nav className="flex items-center gap-2">
            <Button asChild variant="ghost" size="sm">
              <Link href="/login">Sign in</Link>
            </Button>
            <Button asChild size="sm">
              <Link href="/register">Create account</Link>
            </Button>
          </nav>
        </div>
      </header>

      <main>
        {/* Hero */}
        <section className="border-b bg-muted/40">
          <div className="container mx-auto grid gap-12 px-4 py-20 md:grid-cols-2 md:items-center md:py-28">
            <div className="space-y-6">
              <p className="text-sm font-medium uppercase tracking-wide text-primary">Gannon University</p>
              <h1 className="text-4xl font-semibold leading-tight tracking-tight md:text-5xl">
                STEM tutoring, booked in minutes.
              </h1>
              <p className="max-w-lg text-lg text-muted-foreground">
                Schedule one-on-one help for math, science, engineering and computing courses with the
                STEM Center&apos;s tutors, and keep track of every session in one place.
              </p>
              <div className="flex flex-wrap gap-3">
                <Button asChild size="lg">
                  <Link href="/register">Book a session</Link>
                </Button>
                <Button asChild size="lg" variant="outline">
                  <Link href="/login">Sign in</Link>
                </Button>
              </div>
            </div>

            {/* Schedule preview (illustrative, not live data) */}
            <div className="rounded-lg border bg-card p-5 shadow-sm" aria-hidden="true">
              <div className="mb-4 flex items-center justify-between">
                <p className="text-sm font-semibold">This week</p>
                <p className="text-xs text-muted-foreground">Tutor availability</p>
              </div>
              <div className="grid grid-cols-5 gap-2 text-center text-xs">
                {["Mon", "Tue", "Wed", "Thu", "Fri"].map((d) => (
                  <p key={d} className="font-medium text-muted-foreground">{d}</p>
                ))}
                {[
                  "open", "booked", "open", "open", "booked",
                  "booked", "open", "mine", "booked", "open",
                  "open", "open", "booked", "open", "open",
                  "booked", "open", "open", "booked", "open",
                ].map((s, i) => (
                  <div
                    key={i}
                    className={
                      s === "mine"
                        ? "h-9 rounded-md bg-primary"
                        : s === "booked"
                          ? "h-9 rounded-md bg-stone-200"
                          : "h-9 rounded-md border border-brand-200 bg-brand-50"
                    }
                  />
                ))}
              </div>
              <div className="mt-4 flex flex-wrap gap-4 text-xs text-muted-foreground">
                <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-sm border border-brand-200 bg-brand-50" />Open</span>
                <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-sm bg-stone-200" />Booked</span>
                <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-sm bg-primary" />Your session</span>
              </div>
            </div>
          </div>
        </section>

        {/* For students */}
        <section className="container mx-auto px-4 py-20">
          <div className="mb-10 max-w-2xl">
            <h2 className="text-2xl font-semibold tracking-tight md:text-3xl">For students</h2>
            <p className="mt-2 text-muted-foreground">Everything you need to get help when you need it.</p>
          </div>
          <div className="grid gap-6 md:grid-cols-3">
            {STUDENT_FEATURES.map((f) => (
              <div key={f.title} className="rounded-lg border bg-card p-6">
                <f.icon className="h-6 w-6 text-primary" />
                <h3 className="mt-4 font-semibold">{f.title}</h3>
                <p className="mt-2 text-sm text-muted-foreground">{f.text}</p>
              </div>
            ))}
          </div>
        </section>

        {/* How it works */}
        <section className="border-y bg-muted/40">
          <div className="container mx-auto px-4 py-20">
            <h2 className="mb-10 text-2xl font-semibold tracking-tight md:text-3xl">How it works</h2>
            <ol className="grid gap-8 md:grid-cols-3">
              {STEPS.map((s) => (
                <li key={s.n} className="flex gap-4">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground">
                    {s.n}
                  </span>
                  <div>
                    <h3 className="font-semibold">{s.title}</h3>
                    <p className="mt-1 text-sm text-muted-foreground">{s.text}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* For staff */}
        <section className="container mx-auto px-4 py-20">
          <div className="mb-10 max-w-2xl">
            <h2 className="text-2xl font-semibold tracking-tight md:text-3xl">For STEM Center staff</h2>
            <p className="mt-2 text-muted-foreground">
              Each role sees exactly what it needs. Staff access is granted by an administrator after you sign in.
            </p>
          </div>
          <div className="grid gap-6 md:grid-cols-3">
            {STAFF_FEATURES.map((f) => (
              <div key={f.title} className="flex gap-4">
                <f.icon className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
                <div>
                  <h3 className="font-semibold">{f.title}</h3>
                  <p className="mt-1 text-sm text-muted-foreground">{f.text}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Call to action */}
        <section className="bg-primary text-primary-foreground">
          <div className="container mx-auto flex flex-col items-start justify-between gap-6 px-4 py-14 md:flex-row md:items-center">
            <div>
              <h2 className="text-2xl font-semibold">Ready for your next session?</h2>
              <p className="mt-1 text-primary-foreground/80">Sign in with your Gannon account to see open times.</p>
            </div>
            <Button asChild size="lg" variant="secondary">
              <Link href="/login">Get started</Link>
            </Button>
          </div>
        </section>
      </main>

      <footer className="border-t">
        <div className="container mx-auto flex flex-col gap-2 px-4 py-8 text-sm text-muted-foreground md:flex-row md:justify-between">
          <p>STEM Center · Gannon University</p>
          <p>
            <Link href="/login" className="hover:text-foreground">Sign in</Link>
            <span className="mx-2">·</span>
            <Link href="/register" className="hover:text-foreground">Create account</Link>
          </p>
        </div>
      </footer>
    </div>
  )
}
