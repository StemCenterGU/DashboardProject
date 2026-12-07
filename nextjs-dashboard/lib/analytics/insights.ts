/**
 * Admin insights that combine appointments with other tables:
 * - utilization: hours offered (available_slots) vs hours booked (appointments)
 * - students: repeat vs one-time students and new students over time
 * - course coverage: demand per course vs the tutors linked to it (tutor_courses)
 *
 * Every figure is computed from the database; nothing is assumed.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { SchedulingAnalytics, type AnalyticsFilters } from './scheduling'
import { eachDateInRange, isValidISODate } from './filters'

const PAGE_SIZE = 1000
const MAX_PAGES = 50
/** Ranges longer than this are grouped by month instead of by week */
const WEEKLY_MAX_DAYS = 183

function round1(n: number): number {
  return Math.round(n * 10) / 10
}

/** Value at quantile q (0-1) of the sorted values, by nearest rank below */
function quantile(values: number[], q: number): number {
  if (values.length === 0) return 0
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.floor(q * (sorted.length - 1))]
}

function median(values: number[]): number {
  if (values.length === 0) return 0
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}

function dateOnly(value: unknown): string {
  return String(value ?? '').split('T')[0]
}

/** Monday of the week containing `date` (YYYY-MM-DD) */
function weekStart(date: string): string {
  const [y, m, d] = date.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d))
  const offset = (dt.getUTCDay() + 6) % 7
  dt.setUTCDate(dt.getUTCDate() - offset)
  return dt.toISOString().slice(0, 10)
}

function periodKey(date: string, weekly: boolean): string {
  return weekly ? weekStart(date) : date.slice(0, 7)
}

function periodLabel(key: string, weekly: boolean): string {
  const [y, m, d] = key.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, weekly ? d : 15))
  return weekly
    ? `Week of ${dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })}`
    : dt.toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' })
}

/** Group by week when the dates span at most ~6 months, otherwise by month */
function useWeekly(dates: string[], filters: AnalyticsFilters): boolean {
  const sorted = dates.filter(isValidISODate).sort()
  const start = filters.start_date ?? sorted[0]
  const end = filters.end_date ?? sorted[sorted.length - 1]
  if (!start || !end || start > end) return true
  return eachDateInRange(start, end, WEEKLY_MAX_DAYS + 2).length <= WEEKLY_MAX_DAYS
}

/** Every row of a query, paging past the 1000-row limit. */
async function fetchAll(build: (from: number, to: number) => any): Promise<any[]> {
  const rows: any[] = []
  for (let page = 0; page < MAX_PAGES; page++) {
    const from = page * PAGE_SIZE
    const { data, error } = await build(from, from + PAGE_SIZE - 1)
    if (error) throw new Error(error.message)
    rows.push(...(data || []))
    if (!data || data.length < PAGE_SIZE) break
  }
  return rows
}

/** Cancelled appointments do not use tutor time */
function isBooked(apt: any): boolean {
  return apt.status !== 'cancelled'
}

// ---------------------------------------------------------------------------
// Utilization
// ---------------------------------------------------------------------------

export async function getUtilization(supabase: SupabaseClient, filters: AnalyticsFilters) {
  const analytics = new SchedulingAnalytics(supabase)
  const [appointments, slots, tutorsResult] = await Promise.all([
    analytics.getAppointments(filters),
    fetchAll((from, to) => {
      let q = supabase.from('available_slots').select('tutor_id, slot_date, start_time, end_time')
      if (filters.start_date) q = q.gte('slot_date', filters.start_date)
      if (filters.end_date) q = q.lte('slot_date', filters.end_date)
      if (filters.tutor_ids?.length) q = q.in('tutor_id', filters.tutor_ids)
      return q.order('slot_id', { ascending: true }).range(from, to)
    }),
    supabase.from('tutors').select('tutor_id, tutor_name'),
  ])
  const tutorNames = new Map<string, string>((tutorsResult.data || []).map((t: any) => [t.tutor_id, t.tutor_name]))

  const booked = appointments.filter(isBooked)
  const weekly = useWeekly([...booked.map(a => dateOnly(a.appointment_date)), ...slots.map(s => dateOnly(s.slot_date))], filters)

  type Bucket = { offered: number; booked: number }
  const periods = new Map<string, Bucket>()
  const tutors = new Map<string, Bucket & { name: string; appointments: number }>()
  const bucket = (key: string) => {
    let b = periods.get(key)
    if (!b) periods.set(key, (b = { offered: 0, booked: 0 }))
    return b
  }
  const tutorBucket = (id: string, fallbackName?: string) => {
    let b = tutors.get(id)
    if (!b) tutors.set(id, (b = { offered: 0, booked: 0, appointments: 0, name: tutorNames.get(id) || fallbackName || 'Unknown tutor' }))
    return b
  }

  // Offered hours per slot, and an index for checking whether bookings fall inside offered time
  const slotsByTutorDay = new Map<string, [number, number][]>()
  const toMinutes = (t: string) => {
    const [h, m] = String(t).split(':').map(Number)
    return h * 60 + (m || 0)
  }
  for (const s of slots) {
    const date = dateOnly(s.slot_date)
    if (!isValidISODate(date) || !s.start_time || !s.end_time) continue
    const hours = analytics.calculateDuration(s.start_time, s.end_time)
    if (!(hours > 0)) continue
    bucket(periodKey(date, weekly)).offered += hours
    if (s.tutor_id) {
      tutorBucket(s.tutor_id).offered += hours
      const key = `${s.tutor_id}|${date}`
      const list = slotsByTutorDay.get(key) || []
      list.push([toMinutes(s.start_time), toMinutes(s.start_time) + hours * 60])
      slotsByTutorDay.set(key, list)
    }
  }

  let insideOffered = 0
  for (const apt of booked) {
    const date = dateOnly(apt.appointment_date)
    if (!isValidISODate(date)) continue
    const hours = analytics.appointmentHours(apt)
    bucket(periodKey(date, weekly)).booked += hours
    if (apt.tutor_id) {
      const t = tutorBucket(apt.tutor_id, apt.tutor_name)
      t.booked += hours
      t.appointments++
      const start = apt.start_time ? toMinutes(apt.start_time) : null
      const within = start !== null && (slotsByTutorDay.get(`${apt.tutor_id}|${date}`) || []).some(([a, b]) => start >= a && start < b)
      if (within) insideOffered++
    }
  }

  const share = (b: Bucket) => (b.offered > 0 ? round1((b.booked / b.offered) * 100) : null)
  const totals = [...periods.values()].reduce((s, b) => ({ offered: s.offered + b.offered, booked: s.booked + b.booked }), { offered: 0, booked: 0 })

  return {
    type: 'utilization' as const,
    grouping: weekly ? 'week' : 'month',
    totals: {
      offered_hours: round1(totals.offered),
      booked_hours: round1(totals.booked),
      booked_share: share(totals),
      booked_appointments: booked.length,
      appointments_inside_offered_slots: insideOffered,
    },
    periods: [...periods.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([key, b]) => ({ period: key, label: periodLabel(key, weekly), offered_hours: round1(b.offered), booked_hours: round1(b.booked), booked_share: share(b) })),
    tutors: [...tutors.entries()]
      .map(([tutor_id, b]) => ({
        tutor_id,
        tutor_name: b.name,
        offered_hours: round1(b.offered),
        booked_hours: round1(b.booked),
        appointments: b.appointments,
        booked_share: share(b),
      }))
      .sort((a, b) => b.offered_hours - a.offered_hours || b.booked_hours - a.booked_hours),
  }
}

// ---------------------------------------------------------------------------
// Students
// ---------------------------------------------------------------------------

/** One identity per student: email when recorded, otherwise the name */
function studentKey(apt: any): string | null {
  const email = typeof apt.student_email === 'string' ? apt.student_email.trim().toLowerCase() : ''
  if (email) return `e:${email}`
  const name = typeof apt.student_name === 'string' ? apt.student_name.trim().toLowerCase().replace(/\s+/g, ' ') : ''
  return name ? `n:${name}` : null
}

const VISIT_BUCKETS: { label: string; min: number; max: number }[] = [
  { label: '1 visit', min: 1, max: 1 },
  { label: '2 visits', min: 2, max: 2 },
  { label: '3-5 visits', min: 3, max: 5 },
  { label: '6-10 visits', min: 6, max: 10 },
  { label: '11-20 visits', min: 11, max: 20 },
  { label: '21+ visits', min: 21, max: Infinity },
]

export async function getStudentInsights(supabase: SupabaseClient, filters: AnalyticsFilters) {
  const analytics = new SchedulingAnalytics(supabase)
  // First visits are judged against all history, not only the selected range
  const [inRange, everything] = await Promise.all([analytics.getAppointments(filters), analytics.getAppointments({})])

  const firstVisit = new Map<string, string>()
  for (const apt of everything) {
    if (!isBooked(apt)) continue
    const key = studentKey(apt)
    const date = dateOnly(apt.appointment_date)
    if (!key || !isValidISODate(date)) continue
    const prev = firstVisit.get(key)
    if (!prev || date < prev) firstVisit.set(key, date)
  }

  const visits = new Map<string, { name: string; count: number; last: string }>()
  let unnamed = 0
  for (const apt of inRange) {
    if (!isBooked(apt)) continue
    const key = studentKey(apt)
    if (!key) {
      unnamed++
      continue
    }
    const date = dateOnly(apt.appointment_date)
    const v = visits.get(key) || { name: String(apt.student_name || apt.student_email || '').trim(), count: 0, last: '' }
    v.count++
    if (date > v.last) v.last = date
    visits.set(key, v)
  }

  const counts = [...visits.values()].map(v => v.count)
  const weekly = useWeekly(inRange.map(a => dateOnly(a.appointment_date)), filters)
  const newByPeriod = new Map<string, number>()
  const activeByPeriod = new Map<string, Set<string>>()
  for (const apt of inRange) {
    if (!isBooked(apt)) continue
    const key = studentKey(apt)
    const date = dateOnly(apt.appointment_date)
    if (!key || !isValidISODate(date)) continue
    const p = periodKey(date, weekly)
    if (!activeByPeriod.has(p)) activeByPeriod.set(p, new Set())
    activeByPeriod.get(p)!.add(key)
  }
  // New student: their first visit ever falls inside the selected range. Counted once, in that period.
  const inRangeDate = (d: string) => (!filters.start_date || d >= filters.start_date) && (!filters.end_date || d <= filters.end_date)
  let newInRange = 0
  for (const key of visits.keys()) {
    const first = firstVisit.get(key)
    if (!first || !inRangeDate(first)) continue
    newInRange++
    const p = periodKey(first, weekly)
    if (activeByPeriod.get(p)?.has(key)) newByPeriod.set(p, (newByPeriod.get(p) || 0) + 1)
  }

  const total = counts.length
  const oneTime = counts.filter(c => c === 1).length

  return {
    type: 'students' as const,
    grouping: weekly ? 'week' : 'month',
    totals: {
      students: total,
      visits: counts.reduce((a, b) => a + b, 0),
      one_time: oneTime,
      returning: total - oneTime,
      returning_share: total ? round1(((total - oneTime) / total) * 100) : 0,
      average_visits: total ? round1(counts.reduce((a, b) => a + b, 0) / total) : 0,
      median_visits: median(counts),
      new_students: newInRange,
      appointments_without_student: unnamed,
      identified_by_email: [...visits.keys()].filter(k => k.startsWith('e:')).length,
    },
    distribution: VISIT_BUCKETS.map(b => ({ label: b.label, students: counts.filter(c => c >= b.min && c <= b.max).length })),
    periods: [...activeByPeriod.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([p, set]) => {
        const fresh = newByPeriod.get(p) || 0
        return { period: p, label: periodLabel(p, weekly), active_students: set.size, new_students: fresh, returning_students: set.size - fresh }
      }),
    top_students: [...visits.values()]
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
      .slice(0, 10)
      .map(v => ({ name: v.name || 'Unnamed', visits: v.count, last_visit: v.last })),
  }
}

// ---------------------------------------------------------------------------
// Course coverage
// ---------------------------------------------------------------------------

/** Course code at the start of the course name or focus text, e.g. "MATH141 Calculus 2" -> "MATH141" */
function courseCodeOf(apt: any, known: Set<string>): string | null {
  for (const text of [apt.course_code, apt.course_name, apt.focus]) {
    if (typeof text !== 'string') continue
    const m = text.trim().toUpperCase().match(/^([A-Z]{2,}\d+[A-Z]?)(?=[\s-]|$)/)
    if (!m) continue
    if (known.has(m[1])) return m[1]
    const base = m[1].replace(/[A-Z]$/, '')
    if (known.has(base)) return base
  }
  return null
}

export async function getCourseCoverage(supabase: SupabaseClient, filters: AnalyticsFilters) {
  const analytics = new SchedulingAnalytics(supabase)
  const [appointments, courses, links] = await Promise.all([
    analytics.getAppointments(filters),
    fetchAll((from, to) => supabase.from('courses').select('id, code, name').order('id').range(from, to)),
    fetchAll((from, to) => supabase.from('tutor_courses').select('tutor_id, course_id').order('tutor_id').order('course_id').range(from, to)),
  ])

  const byId = new Map<number, { code: string; name: string }>()
  for (const c of courses) if (c.code) byId.set(Number(c.id), { code: String(c.code).toUpperCase(), name: c.name })
  const known = new Set([...byId.values()].map(c => c.code))

  type Row = { code: string; name: string; appointments: number; hours: number; linked: Set<string>; worked: Set<string> }
  const rows = new Map<string, Row>()
  const row = (code: string, name: string) => {
    let r = rows.get(code)
    if (!r) rows.set(code, (r = { code, name, appointments: 0, hours: 0, linked: new Set(), worked: new Set() }))
    return r
  }
  for (const c of byId.values()) row(c.code, c.name)
  for (const l of links) {
    const c = byId.get(Number(l.course_id))
    if (c && l.tutor_id) row(c.code, c.name).linked.add(l.tutor_id)
  }

  let unmatched = 0
  for (const apt of appointments) {
    if (!isBooked(apt)) continue
    const code = courseCodeOf(apt, known)
    if (!code) {
      unmatched++
      continue
    }
    const r = rows.get(code)!
    r.appointments++
    r.hours += analytics.appointmentHours(apt)
    if (apt.tutor_id) r.worked.add(apt.tutor_id)
  }

  const all = [...rows.values()]
  const perTutor = (r: Row) => (r.linked.size > 0 ? r.appointments / r.linked.size : null)
  // Flags are relative to this data, not fixed numbers. "High demand" is an outlier in bookings per
  // linked tutor (above Q3 + 1.5 x IQR of booked courses); "unused" has at least the median number of
  // linked tutors but no bookings.
  const loads = all.filter(r => r.appointments > 0 && r.linked.size > 0).map(r => r.appointments / r.linked.size)
  const medianLoad = median(loads)
  const q1 = quantile(loads, 0.25)
  const q3 = quantile(loads, 0.75)
  const highLoad = q3 + 1.5 * (q3 - q1)
  const medianLinked = median(all.filter(r => r.linked.size > 0).map(r => r.linked.size))

  const flag = (r: Row): 'no_tutors' | 'high_demand' | 'unused' | null => {
    if (r.appointments > 0 && r.linked.size === 0) return 'no_tutors'
    const load = perTutor(r)
    if (load !== null && r.appointments > 0 && loads.length >= 4 && load > highLoad) return 'high_demand'
    if (r.appointments === 0 && r.linked.size > 0 && r.linked.size >= medianLinked) return 'unused'
    return null
  }

  const courseRows = all
    .filter(r => r.appointments > 0 || r.linked.size > 0)
    .map(r => {
      const load = perTutor(r)
      return {
        code: r.code,
        name: r.name,
        appointments: r.appointments,
        hours: round1(r.hours),
        linked_tutors: r.linked.size,
        tutors_who_taught: r.worked.size,
        appointments_per_linked_tutor: load === null ? null : round1(load),
        flag: flag(r),
      }
    })
    .sort((a, b) => b.appointments - a.appointments || b.linked_tutors - a.linked_tutors || a.code.localeCompare(b.code))

  return {
    type: 'course_coverage' as const,
    totals: {
      courses_with_appointments: courseRows.filter(r => r.appointments > 0).length,
      courses_with_tutors: courseRows.filter(r => r.linked_tutors > 0).length,
      matched_appointments: courseRows.reduce((s, r) => s + r.appointments, 0),
      unmatched_appointments: unmatched,
      median_appointments_per_tutor: round1(medianLoad),
      high_demand_threshold: round1(highLoad),
      median_linked_tutors: medianLinked,
      high_demand: courseRows.filter(r => r.flag === 'high_demand').length,
      no_tutors: courseRows.filter(r => r.flag === 'no_tutors').length,
      unused: courseRows.filter(r => r.flag === 'unused').length,
    },
    courses: courseRows,
  }
}

// ---------------------------------------------------------------------------
// Tutor activity
// ---------------------------------------------------------------------------

function isMissedOrNoShow(apt: any): boolean {
  return apt.is_missed === true || apt.is_no_show === true || apt.status === 'missed' || apt.status === 'no_show'
}

/**
 * One row per tutor: weekly scheduled hours, sessions/hours/students in the range, missed sessions,
 * and the last session ever. Status: active (sessions in range), idle (on the weekly schedule but no
 * sessions in range) or inactive (neither).
 */
export async function getTutorActivity(supabase: SupabaseClient, filters: AnalyticsFilters) {
  const analytics = new SchedulingAnalytics(supabase)
  const [inRange, everything, availability, tutorsResult] = await Promise.all([
    analytics.getAppointments(filters),
    analytics.getAppointments(filters.tutor_ids?.length ? { tutor_ids: filters.tutor_ids } : {}),
    analytics.getWeeklyAvailability(),
    supabase.from('tutors').select('tutor_id, tutor_name'),
  ])
  if (tutorsResult.error) throw new Error(tutorsResult.error.message)

  type Row = { name: string; sessions: number; hours: number; students: Set<string>; missed: number; last: string }
  const rows = new Map<string, Row>()
  const row = (id: string, name?: string) => {
    let r = rows.get(id)
    if (!r) rows.set(id, (r = { name: name || '', sessions: 0, hours: 0, students: new Set(), missed: 0, last: '' }))
    if (!r.name && name) r.name = name
    return r
  }
  for (const apt of inRange) {
    if (!apt.tutor_id || !isBooked(apt)) continue
    const r = row(apt.tutor_id, apt.tutor_name)
    r.sessions++
    r.hours += analytics.appointmentHours(apt)
    if (isMissedOrNoShow(apt)) r.missed++
    const key = studentKey(apt)
    if (key) r.students.add(key)
  }
  for (const apt of everything) {
    if (!apt.tutor_id || !isBooked(apt)) continue
    const date = dateOnly(apt.appointment_date)
    const r = row(apt.tutor_id)
    if (isValidISODate(date) && date > r.last) r.last = date
  }

  const wanted = filters.tutor_ids?.length ? new Set(filters.tutor_ids) : null
  // Bookings can reference tutors that were later removed from the tutor list; keep them visible
  const listed = new Set((tutorsResult.data || []).map((t: any) => t.tutor_id))
  const removed = [...rows.entries()]
    .filter(([id, r]) => !listed.has(id) && r.sessions > 0)
    .map(([id, r]) => ({ tutor_id: id, tutor_name: `${r.name || 'Unknown tutor'} (not in tutor list)` }))
  const tutors = [...(tutorsResult.data || []), ...removed]
    .filter((t: any) => !wanted || wanted.has(t.tutor_id))
    .map((t: any) => {
      const r = rows.get(t.tutor_id)
      const scheduled = availability.hoursByTutor.get(t.tutor_id) || 0
      const sessions = r?.sessions ?? 0
      const status = sessions > 0 ? 'active' : scheduled > 0 ? 'idle' : 'inactive'
      return {
        tutor_id: t.tutor_id as string,
        tutor_name: (t.tutor_name as string) || 'Unknown tutor',
        weekly_scheduled_hours: round1(scheduled),
        sessions,
        hours: round1(r?.hours ?? 0),
        students: r?.students.size ?? 0,
        missed: r?.missed ?? 0,
        missed_share: sessions > 0 ? round1(((r?.missed ?? 0) / sessions) * 100) : null,
        last_session: r?.last || null,
        status: status as 'active' | 'idle' | 'inactive',
      }
    })
    .sort((a: any, b: any) => b.sessions - a.sessions || b.weekly_scheduled_hours - a.weekly_scheduled_hours || a.tutor_name.localeCompare(b.tutor_name))

  return {
    type: 'tutor_activity' as const,
    totals: {
      tutors: tutors.length,
      active: tutors.filter((t: any) => t.status === 'active').length,
      idle: tutors.filter((t: any) => t.status === 'idle').length,
      inactive: tutors.filter((t: any) => t.status === 'inactive').length,
      sessions: tutors.reduce((s: number, t: any) => s + t.sessions, 0),
    },
    tutors,
  }
}

// ---------------------------------------------------------------------------
// Topics
// ---------------------------------------------------------------------------

function leadingCode(apt: any): string | null {
  for (const text of [apt.course_code, apt.course_name, apt.focus]) {
    if (typeof text !== 'string') continue
    const m = text.trim().toUpperCase().match(/^([A-Z]{2,}\d{3}[A-Z]?)(?=[\s-]|$)/)
    if (m) return m[1]
  }
  return null
}

/** WCOnline focus text without its trailing qualifiers ("... - any instructors Only") */
function cleanTopic(text: string): string {
  return text
    .replace(/\s+Only$/i, '')
    .replace(/\s+-\s+.*$/, '')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * What students come in for: bookings per subject (the letters of the course code, e.g. MATH)
 * and per non-course topic (focus text with no course code, e.g. academic advice).
 */
export async function getTopics(supabase: SupabaseClient, filters: AnalyticsFilters) {
  const analytics = new SchedulingAnalytics(supabase)
  const [appointments, courses] = await Promise.all([
    analytics.getAppointments(filters),
    fetchAll((from, to) => supabase.from('courses').select('code').order('id').range(from, to)),
  ])
  const known = new Set(courses.map((c: any) => String(c.code || '').toUpperCase()).filter(Boolean))

  const subjects = new Map<string, { appointments: number; hours: number; courses: Set<string> }>()
  const topics = new Map<string, { appointments: number; hours: number }>()
  let notRecorded = 0
  let total = 0
  for (const apt of appointments) {
    if (!isBooked(apt)) continue
    total++
    const hours = analytics.appointmentHours(apt)
    // Known course first; otherwise any leading course code (courses missing from the course list)
    const code = courseCodeOf(apt, known) ?? leadingCode(apt)
    if (code) {
      const subject = code.match(/^[A-Z]+/)![0]
      const s = subjects.get(subject) || { appointments: 0, hours: 0, courses: new Set<string>() }
      s.appointments++
      s.hours += hours
      s.courses.add(code)
      subjects.set(subject, s)
      continue
    }
    const text = [apt.focus, apt.course_name].find(v => typeof v === 'string' && v.trim())
    if (!text) {
      notRecorded++
      continue
    }
    const topic = cleanTopic(text) || text.trim()
    const t = topics.get(topic) || { appointments: 0, hours: 0 }
    t.appointments++
    t.hours += hours
    topics.set(topic, t)
  }

  const share = (n: number) => (total > 0 ? round1((n / total) * 100) : 0)
  const courseBookings = [...subjects.values()].reduce((s, v) => s + v.appointments, 0)
  const topicBookings = [...topics.values()].reduce((s, v) => s + v.appointments, 0)
  return {
    type: 'topics' as const,
    totals: {
      appointments: total,
      course_help: courseBookings,
      other_topics: topicBookings,
      not_recorded: notRecorded,
      not_recorded_share: share(notRecorded),
    },
    subjects: [...subjects.entries()]
      .map(([subject, v]) => ({ subject, appointments: v.appointments, hours: round1(v.hours), courses: v.courses.size, share: share(v.appointments) }))
      .sort((a, b) => b.appointments - a.appointments || a.subject.localeCompare(b.subject)),
    topics: [...topics.entries()]
      .map(([topic, v]) => ({ topic, appointments: v.appointments, hours: round1(v.hours), share: share(v.appointments) }))
      .sort((a, b) => b.appointments - a.appointments || a.topic.localeCompare(b.topic)),
  }
}
