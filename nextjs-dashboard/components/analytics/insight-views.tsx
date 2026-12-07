"use client"

import { useState } from "react"
import { AlertTriangle } from "lucide-react"
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from "recharts"

const PRIMARY = "#722a39"
const LIGHT = "#d9a0aa"
const GRID_COLOR = "#e7e5e4"
const AXIS_TICK = { fill: "#78716c", fontSize: 12 }
const TOOLTIP_STYLE = { backgroundColor: "#ffffff", border: "1px solid #e7e5e4", borderRadius: 6, fontSize: 12 }

function formatDate(date: string) {
  const [y, m, d] = date.split("-").map(Number)
  if (!y || !m || !d) return date
  return new Date(y, m - 1, d).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })
}

function Tile({ label, value, hint }: { label: string; value: React.ReactNode; hint?: string }) {
  return (
    <div className="rounded-md border p-4">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums">{value}</p>
      {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
    </div>
  )
}

function Note({ children, warn }: { children: React.ReactNode; warn?: boolean }) {
  return (
    <p className={`flex gap-2 rounded-md p-3 text-sm ${warn ? "bg-amber-50 text-amber-900" : "bg-muted text-muted-foreground"}`}>
      {warn && <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />}
      <span>{children}</span>
    </p>
  )
}

function Empty({ message }: { message: string }) {
  return (
    <div className="flex h-[240px] flex-col items-center justify-center gap-1 text-center">
      <p className="font-medium">Nothing to show</p>
      <p className="max-w-sm text-sm text-muted-foreground">{message}</p>
    </div>
  )
}

const pct = (v: number | null | undefined) => (v === null || v === undefined ? "—" : `${v}%`)

// ---------------------------------------------------------------------------

export function UtilizationView({ data }: { data: any }) {
  const t = data?.totals
  const periods: any[] = data?.periods ?? []
  const tutors: any[] = data?.tutors ?? []
  if (!t || (t.offered_hours === 0 && t.booked_hours === 0)) {
    return <Empty message="No offered slots or appointments in this range. Try a wider date range." />
  }
  const insideShare = t.booked_appointments > 0 ? t.appointments_inside_offered_slots / t.booked_appointments : 1
  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-3">
        <Tile label="Hours offered" value={t.offered_hours} hint="Open slots tutors made available" />
        <Tile label="Hours booked" value={t.booked_hours} hint={`${t.booked_appointments} appointments, not counting cancellations`} />
        <Tile label="Share of offered hours booked" value={pct(t.booked_share)} />
      </div>
      <Note warn={insideShare < 0.5}>
        {t.appointments_inside_offered_slots} of {t.booked_appointments} booked appointments start inside one of that
        tutor&apos;s offered slots.
        {insideShare < 0.5 &&
          " Most bookings don't line up with the recorded slots, so the open-slot records probably don't match the schedule that was actually in use. Treat the booked share as a rough guide for this range."}
      </Note>
      {periods.length > 0 && (
        <div className="h-[320px]">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={periods} margin={{ left: 0, right: 16, top: 8 }}>
              <CartesianGrid stroke={GRID_COLOR} vertical={false} />
              <XAxis dataKey="label" tick={AXIS_TICK} stroke={GRID_COLOR} angle={periods.length > 8 ? -35 : 0} textAnchor={periods.length > 8 ? "end" : "middle"} height={periods.length > 8 ? 80 : 30} interval={0} />
              <YAxis tick={AXIS_TICK} stroke={GRID_COLOR} />
              <Tooltip
                contentStyle={TOOLTIP_STYLE}
                cursor={{ fill: "#fbf4f5" }}
                formatter={(value: any, name: any) => [`${value} h`, name]}
                labelFormatter={(label: any, payload: any) => {
                  const share = payload?.[0]?.payload?.booked_share
                  return share === null || share === undefined ? label : `${label} · ${share}% booked`
                }}
              />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Bar dataKey="offered_hours" name="Offered" fill={LIGHT} radius={[3, 3, 0, 0]} maxBarSize={36} />
              <Bar dataKey="booked_hours" name="Booked" fill={PRIMARY} radius={[3, 3, 0, 0]} maxBarSize={36} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
      <div>
        <h3 className="mb-2 text-sm font-medium">By tutor</h3>
        <div className="max-h-[420px] overflow-auto rounded-md border">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-muted">
              <tr>
                <th className="p-3 text-left font-medium text-muted-foreground">Tutor</th>
                <th className="p-3 text-right font-medium text-muted-foreground">Offered (h)</th>
                <th className="p-3 text-right font-medium text-muted-foreground">Booked (h)</th>
                <th className="p-3 text-right font-medium text-muted-foreground">Appointments</th>
                <th className="p-3 text-right font-medium text-muted-foreground">Booked share</th>
              </tr>
            </thead>
            <tbody>
              {tutors.map(row => (
                <tr key={row.tutor_id} className="border-t">
                  <td className="p-3 font-medium">{row.tutor_name}</td>
                  <td className="p-3 text-right tabular-nums">{row.offered_hours}</td>
                  <td className="p-3 text-right tabular-nums">{row.booked_hours}</td>
                  <td className="p-3 text-right tabular-nums">{row.appointments}</td>
                  <td className="p-3 text-right tabular-nums">{row.offered_hours > 0 ? pct(row.booked_share) : "No slots"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------

export function StudentsView({ data }: { data: any }) {
  const t = data?.totals
  if (!t || t.students === 0) {
    return <Empty message="No appointments with a student name in this range." />
  }
  const periods: any[] = data.periods ?? []
  const unit = data.grouping === "week" ? "week" : "month"
  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Tile label="Students" value={t.students} hint={`${t.visits} visits`} />
        <Tile label="Came back at least once" value={pct(t.returning_share)} hint={`${t.returning} returning, ${t.one_time} one-time`} />
        <Tile label="Visits per student" value={t.average_visits} hint={`Median ${t.median_visits}`} />
        <Tile label="New students" value={t.new_students} hint="First visit ever falls in this range" />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div>
          <h3 className="mb-2 text-sm font-medium">How often students come</h3>
          <div className="h-[280px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.distribution} margin={{ left: 0, right: 16, top: 8 }}>
                <CartesianGrid stroke={GRID_COLOR} vertical={false} />
                <XAxis dataKey="label" tick={AXIS_TICK} stroke={GRID_COLOR} interval={0} />
                <YAxis allowDecimals={false} tick={AXIS_TICK} stroke={GRID_COLOR} />
                <Tooltip contentStyle={TOOLTIP_STYLE} cursor={{ fill: "#fbf4f5" }} formatter={(value: any) => [value, "Students"]} />
                <Bar dataKey="students" fill={PRIMARY} radius={[3, 3, 0, 0]} maxBarSize={48} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
        <div>
          <h3 className="mb-2 text-sm font-medium">New and returning students per {unit}</h3>
          <div className="h-[280px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={periods} margin={{ left: 0, right: 16, top: 8 }}>
                <CartesianGrid stroke={GRID_COLOR} vertical={false} />
                <XAxis dataKey="label" tick={AXIS_TICK} stroke={GRID_COLOR} angle={periods.length > 6 ? -35 : 0} textAnchor={periods.length > 6 ? "end" : "middle"} height={periods.length > 6 ? 80 : 30} interval={0} />
                <YAxis allowDecimals={false} tick={AXIS_TICK} stroke={GRID_COLOR} />
                <Tooltip contentStyle={TOOLTIP_STYLE} cursor={{ fill: "#fbf4f5" }} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="new_students" name="New" stackId="s" fill={PRIMARY} maxBarSize={40} />
                <Bar dataKey="returning_students" name="Returning" stackId="s" fill={LIGHT} radius={[3, 3, 0, 0]} maxBarSize={40} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      <div>
        <h3 className="mb-2 text-sm font-medium">Most frequent visitors</h3>
        <div className="overflow-auto rounded-md border">
          <table className="w-full text-sm">
            <thead className="bg-muted">
              <tr>
                <th className="p-3 text-left font-medium text-muted-foreground">Student</th>
                <th className="p-3 text-right font-medium text-muted-foreground">Visits</th>
                <th className="p-3 text-right font-medium text-muted-foreground">Last visit</th>
              </tr>
            </thead>
            <tbody>
              {(data.top_students ?? []).map((s: any, i: number) => (
                <tr key={`${s.name}-${i}`} className="border-t">
                  <td className="p-3 font-medium">{s.name}</td>
                  <td className="p-3 text-right tabular-nums">{s.visits}</td>
                  <td className="p-3 text-right tabular-nums">{s.last_visit ? formatDate(s.last_visit) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <Note>
        Students are matched by email when one was recorded ({t.identified_by_email} students), otherwise by name, so two
        students with the same name count as one. Cancelled appointments are not counted.
      </Note>
    </div>
  )
}

// ---------------------------------------------------------------------------

const FLAG_LABEL: Record<string, { text: string; className: string }> = {
  high_demand: { text: "High demand per tutor", className: "bg-brand-100 text-brand-800" },
  no_tutors: { text: "Booked, no tutors linked", className: "bg-red-100 text-red-800" },
  unused: { text: "Tutors, no bookings", className: "bg-stone-100 text-stone-700" },
}

type CoverageFilter = "all" | "booked" | "high_demand" | "no_tutors" | "unused"

export function CourseCoverageView({ data }: { data: any }) {
  const [show, setShow] = useState<CoverageFilter>("booked")
  const t = data?.totals
  const courses: any[] = data?.courses ?? []
  if (!t || courses.length === 0) {
    return <Empty message="No courses have tutors or appointments in this range." />
  }
  const visible = courses.filter(c =>
    show === "all" ? true : show === "booked" ? c.appointments > 0 : c.flag === show
  )
  const options: [CoverageFilter, string, number][] = [
    ["booked", "Booked courses", t.courses_with_appointments],
    ["high_demand", "High demand", t.high_demand],
    ["no_tutors", "No tutors", t.no_tutors],
    ["unused", "Unused", t.unused],
    ["all", "All courses", courses.length],
  ]
  const matchedShare = t.matched_appointments + t.unmatched_appointments > 0
    ? Math.round((t.matched_appointments / (t.matched_appointments + t.unmatched_appointments)) * 100)
    : 100
  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Tile label="Courses with bookings" value={t.courses_with_appointments} hint={`${t.courses_with_tutors} courses have tutors linked`} />
        <Tile label="High demand per tutor" value={t.high_demand} hint={`More than ${t.high_demand_threshold} bookings per linked tutor`} />
        <Tile label="Booked but no tutors" value={t.no_tutors} />
        <Tile label="Tutors but no bookings" value={t.unused} hint={`${t.median_linked_tutors}+ tutors linked`} />
      </div>

      <div className="flex flex-wrap gap-2" role="group" aria-label="Show courses">
        {options.map(([value, label, count]) => (
          <button
            key={value}
            type="button"
            onClick={() => setShow(value)}
            aria-pressed={show === value}
            className={`rounded-full border px-3 py-1 text-sm transition-colors ${show === value ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted"}`}
          >
            {label} <span className="tabular-nums opacity-80">({count})</span>
          </button>
        ))}
      </div>

      {visible.length === 0 ? (
        <Empty message="No courses in this group." />
      ) : (
        <div className="max-h-[480px] overflow-auto rounded-md border">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-muted">
              <tr>
                <th className="p-3 text-left font-medium text-muted-foreground">Course</th>
                <th className="p-3 text-right font-medium text-muted-foreground">Bookings</th>
                <th className="p-3 text-right font-medium text-muted-foreground">Tutors linked</th>
                <th className="p-3 text-right font-medium text-muted-foreground">Tutors who taught it</th>
                <th className="p-3 text-right font-medium text-muted-foreground">Bookings per linked tutor</th>
                <th className="p-3 text-left font-medium text-muted-foreground"><span className="sr-only">Flag</span></th>
              </tr>
            </thead>
            <tbody>
              {visible.map(c => (
                <tr key={c.code} className="border-t">
                  <td className="p-3">
                    <span className="font-medium">{c.code}</span> <span className="text-muted-foreground">{c.name}</span>
                  </td>
                  <td className="p-3 text-right tabular-nums">{c.appointments}</td>
                  <td className="p-3 text-right tabular-nums">{c.linked_tutors}</td>
                  <td className="p-3 text-right tabular-nums">{c.tutors_who_taught}</td>
                  <td className="p-3 text-right tabular-nums">{c.appointments_per_linked_tutor ?? "—"}</td>
                  <td className="p-3">
                    {c.flag && (
                      <span className={`whitespace-nowrap rounded px-2 py-0.5 text-xs font-medium ${FLAG_LABEL[c.flag].className}`}>
                        {FLAG_LABEL[c.flag].text}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Note warn={matchedShare < 70}>
        {t.matched_appointments} bookings were matched to a course by the course code in their course name.{" "}
        {t.unmatched_appointments} ({100 - matchedShare}%) have no course recorded and are left out. &ldquo;High
        demand&rdquo; marks courses whose bookings per linked tutor are unusually high compared with the other booked
        courses (median {t.median_appointments_per_tutor}).
      </Note>
    </div>
  )
}

// ---------------------------------------------------------------------------

const STATUS_LABEL: Record<string, { text: string; className: string }> = {
  active: { text: "Active", className: "bg-brand-100 text-brand-800" },
  idle: { text: "Scheduled, no sessions", className: "bg-amber-100 text-amber-900" },
  inactive: { text: "Not scheduled", className: "bg-stone-100 text-stone-700" },
}

type ActivityFilter = "all" | "active" | "idle" | "inactive"

export function TutorActivityView({ data }: { data: any }) {
  const [show, setShow] = useState<ActivityFilter>("all")
  const t = data?.totals
  const tutors: any[] = data?.tutors ?? []
  if (!t || tutors.length === 0) return <Empty message="No tutors match these filters." />
  const visible = show === "all" ? tutors : tutors.filter(r => r.status === show)
  const options: [ActivityFilter, string, number][] = [
    ["all", "All tutors", t.tutors],
    ["active", "Active", t.active],
    ["idle", "Scheduled, no sessions", t.idle],
    ["inactive", "Not scheduled", t.inactive],
  ]
  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Tile label="Tutors" value={t.tutors} />
        <Tile label="Active in this range" value={t.active} hint={`${t.sessions} sessions`} />
        <Tile label="Scheduled but no sessions" value={t.idle} hint="On the weekly schedule" />
        <Tile label="Not scheduled, no sessions" value={t.inactive} />
      </div>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Show tutors">
        {options.map(([value, label, count]) => (
          <button
            key={value}
            type="button"
            onClick={() => setShow(value)}
            aria-pressed={show === value}
            className={`rounded-full border px-3 py-1 text-sm transition-colors ${show === value ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted"}`}
          >
            {label} <span className="tabular-nums opacity-80">({count})</span>
          </button>
        ))}
      </div>
      {visible.length === 0 ? (
        <Empty message="No tutors in this group." />
      ) : (
        <div className="max-h-[520px] overflow-auto rounded-md border">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-muted">
              <tr>
                <th className="p-3 text-left font-medium text-muted-foreground">Tutor</th>
                <th className="p-3 text-right font-medium text-muted-foreground">Weekly hours scheduled</th>
                <th className="p-3 text-right font-medium text-muted-foreground">Sessions</th>
                <th className="p-3 text-right font-medium text-muted-foreground">Hours</th>
                <th className="p-3 text-right font-medium text-muted-foreground">Students</th>
                <th className="p-3 text-right font-medium text-muted-foreground">Missed</th>
                <th className="p-3 text-right font-medium text-muted-foreground">Last session</th>
                <th className="p-3 text-left font-medium text-muted-foreground"><span className="sr-only">Status</span></th>
              </tr>
            </thead>
            <tbody>
              {visible.map(r => (
                <tr key={r.tutor_id} className="border-t">
                  <td className="p-3 font-medium">{r.tutor_name}</td>
                  <td className="p-3 text-right tabular-nums">{r.weekly_scheduled_hours || "—"}</td>
                  <td className="p-3 text-right tabular-nums">{r.sessions}</td>
                  <td className="p-3 text-right tabular-nums">{r.hours}</td>
                  <td className="p-3 text-right tabular-nums">{r.students}</td>
                  <td className="p-3 text-right tabular-nums">{r.missed_share === null ? "—" : `${r.missed} (${r.missed_share}%)`}</td>
                  <td className="p-3 text-right tabular-nums">{r.last_session ? formatDate(r.last_session) : "Never"}</td>
                  <td className="p-3">
                    <span className={`whitespace-nowrap rounded px-2 py-0.5 text-xs font-medium ${STATUS_LABEL[r.status].className}`}>
                      {STATUS_LABEL[r.status].text}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Note>
        Weekly hours come from the current availability schedule. Sessions, hours, students and missed sessions count
        appointments in the selected range (cancellations excluded); the last session is the latest ever.
      </Note>
    </div>
  )
}

// ---------------------------------------------------------------------------

export function TopicsView({ data }: { data: any }) {
  const t = data?.totals
  if (!t || t.appointments === 0) return <Empty message="No appointments in this range." />
  const subjects: any[] = data.subjects ?? []
  const topics: any[] = data.topics ?? []
  const height = Math.max(260, subjects.length * 28 + 40)
  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Tile label="Appointments" value={t.appointments} />
        <Tile label="Help with a course" value={t.course_help} hint={`${subjects.length} subjects`} />
        <Tile label="Other topics" value={t.other_topics} hint="Advising, interviews and similar" />
        <Tile label="Topic not recorded" value={t.not_recorded} hint={`${t.not_recorded_share}% of appointments`} />
      </div>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div>
          <h3 className="mb-2 text-sm font-medium">Appointments by subject</h3>
          {subjects.length === 0 ? (
            <Empty message="No course help in this range." />
          ) : (
            <div className="max-h-[520px] overflow-y-auto">
              <div style={{ height }}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={subjects} layout="vertical" margin={{ left: 8, right: 16 }}>
                    <CartesianGrid stroke={GRID_COLOR} horizontal={false} />
                    <XAxis type="number" allowDecimals={false} tick={AXIS_TICK} stroke={GRID_COLOR} />
                    <YAxis dataKey="subject" type="category" width={60} tick={AXIS_TICK} stroke={GRID_COLOR} interval={0} />
                    <Tooltip
                      contentStyle={TOOLTIP_STYLE}
                      cursor={{ fill: "#fbf4f5" }}
                      formatter={(value: any, _n: any, props: any) => [
                        `${value} (${props?.payload?.share}%) across ${props?.payload?.courses} course${props?.payload?.courses === 1 ? "" : "s"}`,
                        "Appointments",
                      ]}
                    />
                    <Bar dataKey="appointments" fill={PRIMARY} radius={[0, 3, 3, 0]} maxBarSize={22} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}
        </div>
        <div>
          <h3 className="mb-2 text-sm font-medium">Other topics</h3>
          {topics.length === 0 ? (
            <Empty message="Every recorded appointment was for a course." />
          ) : (
            <div className="max-h-[520px] overflow-auto rounded-md border">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-muted">
                  <tr>
                    <th className="p-3 text-left font-medium text-muted-foreground">Topic</th>
                    <th className="p-3 text-right font-medium text-muted-foreground">Appointments</th>
                  </tr>
                </thead>
                <tbody>
                  {topics.map(row => (
                    <tr key={row.topic} className="border-t">
                      <td className="p-3">{row.topic}</td>
                      <td className="p-3 text-right tabular-nums">{row.appointments}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
      {t.not_recorded_share >= 10 && (
        <Note warn>
          {t.not_recorded} appointments ({t.not_recorded_share}%) have no course or topic recorded. New bookings now
          require one, so this share should shrink.
        </Note>
      )}
    </div>
  )
}
