/**
 * Scheduling Analytics Module
 * Handles data analysis, statistics, and chart data generation for appointments
 */

import { dayOfWeekFromDateString, hourFromTime, monthKeyFromDateString } from './filters'

export interface ChartDataPoint {
  label: string
  value: number
  [key: string]: any
}

export interface ChartData {
  labels: string[]
  datasets: {
    label: string
    data: number[]
    [key: string]: any
  }[]
  summary?: {
    total: number
    average: number
    min: number
    max: number
    [key: string]: any  // Allow additional properties like online, walkIn, missed
  }
}

export interface AnalyticsFilters {
  tutor_ids?: string[]
  start_date?: string
  end_date?: string
  start_time?: string
  end_time?: string
  status?: string | string[]
  course_ids?: string[]
  course_instructor?: string | string[]
  duration?: number
  min_duration?: number
  max_duration?: number
  day_of_week?: number | number[]
  day_type?: string
  shift_start_hour?: number
  shift_end_hour?: number
  is_online?: boolean
  is_walk_in?: boolean
  is_missed?: boolean
  is_repeating?: boolean
  source?: string | string[]
}

/** PostgREST returns at most 1000 rows per request; page through in chunks of this size. */
const PAGE_SIZE = 1000
/** Hard stop so a runaway table can't hang a request (50k rows). */
const MAX_PAGES = 50

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

function round1(n: number): number {
  return Math.round(n * 10) / 10
}

function pct(part: number, total: number): string {
  return total > 0 ? ((part / total) * 100).toFixed(1) : '0.0'
}

/** Standard summary block; safe for empty arrays (no Infinity/NaN). */
function summarize(data: number[]) {
  const total = data.reduce((a, b) => a + b, 0)
  return {
    total: round1(total),
    average: data.length > 0 ? round1(total / data.length) : 0,
    min: data.length > 0 ? round1(Math.min(...data)) : 0,
    max: data.length > 0 ? round1(Math.max(...data)) : 0,
  }
}

function isMissed(apt: any): boolean {
  return apt.is_missed === true || apt.is_no_show === true || apt.status === 'missed' || apt.status === 'no_show'
}

/**
 * Distinct non-empty values of one appointments column, paging past the 1000-row limit.
 * Throws on database errors.
 */
export async function fetchDistinctAppointmentValues(supabase: any, column: string): Promise<string[]> {
  const values = new Set<string>()
  for (let page = 0; page < MAX_PAGES; page++) {
    const from = page * PAGE_SIZE
    const { data, error } = await supabase
      .from('appointments')
      .select(column)
      .not(column, 'is', null)
      .order('appointment_id', { ascending: true })
      .range(from, from + PAGE_SIZE - 1)
    if (error) throw new Error(`Failed to fetch ${column} values: ${error.message}`)
    const batch = data || []
    for (const row of batch) {
      const v = row?.[column]
      if (typeof v === 'string' && v.trim() !== '') values.add(v.trim())
    }
    if (batch.length < PAGE_SIZE) break
  }
  return Array.from(values).sort((a, b) => a.localeCompare(b))
}

export class SchedulingAnalytics {
  private supabase: any
  /** Per-instance cache: one request often asks for the same appointment set several times */
  private appointmentCache = new Map<string, Promise<any[]>>()

  constructor(supabase: any) {
    this.supabase = supabase
  }

  private applyFilters(query: any, filters: AnalyticsFilters) {
    if (filters.start_date) query = query.gte('appointment_date', filters.start_date)
    if (filters.end_date) query = query.lte('appointment_date', filters.end_date)
    if (filters.status) {
      query = Array.isArray(filters.status)
        ? query.in('status', filters.status)
        : query.eq('status', filters.status)
    }
    if (filters.tutor_ids && filters.tutor_ids.length > 0) query = query.in('tutor_id', filters.tutor_ids)
    if (filters.course_ids && filters.course_ids.length > 0) query = query.in('course_id', filters.course_ids)
    if (filters.is_online !== undefined) query = query.eq('is_online', filters.is_online)
    if (filters.is_walk_in !== undefined) query = query.eq('is_walk_in', filters.is_walk_in)
    if (filters.is_missed !== undefined) query = query.eq('is_missed', filters.is_missed)
    if (filters.source) {
      query = Array.isArray(filters.source)
        ? query.in('source', filters.source)
        : query.eq('source', filters.source)
    }
    if (filters.start_time) query = query.gte('start_time', filters.start_time)
    if (filters.end_time) query = query.lte('end_time', filters.end_time)
    if (filters.course_instructor) {
      query = Array.isArray(filters.course_instructor)
        ? query.in('course_instructor', filters.course_instructor)
        : query.eq('course_instructor', filters.course_instructor)
    }
    if (filters.is_repeating !== undefined) query = query.eq('is_repeating', filters.is_repeating)
    if (filters.min_duration !== undefined) query = query.gte('duration', filters.min_duration)
    if (filters.max_duration !== undefined) query = query.lte('duration', filters.max_duration)
    return query
  }

  /**
   * Get appointments data with filters.
   * Pages through the table so results are never silently truncated at 1000 rows.
   * Placeholder blocks (tutor-reserved slots, not real appointments) are excluded.
   * Throws on database errors so callers can return a proper error response.
   */
  async getAppointments(filters: AnalyticsFilters = {}): Promise<any[]> {
    const key = JSON.stringify(filters)
    let pending = this.appointmentCache.get(key)
    if (!pending) {
      pending = this.fetchAppointments(filters)
      this.appointmentCache.set(key, pending)
      // Don't cache failures
      pending.catch(() => this.appointmentCache.delete(key))
    }
    return pending
  }

  private async fetchAppointments(filters: AnalyticsFilters): Promise<any[]> {
    const rows: any[] = []
    for (let page = 0; page < MAX_PAGES; page++) {
      const from = page * PAGE_SIZE
      const query = this.applyFilters(
        this.supabase.from('appointments').select('*'),
        filters
      )
        .order('appointment_date', { ascending: true })
        .order('appointment_id', { ascending: true })
        .range(from, from + PAGE_SIZE - 1)

      const { data, error } = await query
      if (error) {
        throw new Error(`Failed to fetch appointments: ${error.message}`)
      }
      const batch = data || []
      rows.push(...batch)
      if (batch.length < PAGE_SIZE) break
    }

    let filteredData = rows.filter((apt: any) => apt.is_placeholder !== true)

    // Filter by day of week (client-side since we need to extract from date)
    if (filters.day_of_week !== undefined) {
      const daysToFilter = Array.isArray(filters.day_of_week) ? filters.day_of_week : [filters.day_of_week]
      filteredData = filteredData.filter((apt: any) => {
        const dow = dayOfWeekFromDateString(apt.appointment_date)
        return dow !== null && daysToFilter.includes(dow)
      })
    }

    return filteredData
  }

  /** Tutor id -> name lookup (tutors table is small, but still guard against errors) */
  private async getTutorMap(): Promise<Map<string, string>> {
    const { data } = await this.supabase.from('tutors').select('tutor_id, tutor_name')
    return new Map((data || []).map((t: any) => [t.tutor_id, t.tutor_name]))
  }

  /** Date of the most recent real appointment on or before `onOrBefore` (YYYY-MM-DD), or null if none. */
  async getLatestAppointmentDate(onOrBefore: string): Promise<string | null> {
    const { data, error } = await this.supabase
      .from('appointments')
      .select('appointment_date')
      .lte('appointment_date', onOrBefore)
      .or('is_placeholder.is.null,is_placeholder.eq.false')
      .order('appointment_date', { ascending: false })
      .limit(1)
    if (error) throw new Error(`Failed to find the latest appointment: ${error.message}`)
    const value = data?.[0]?.appointment_date
    return value ? String(value).split('T')[0] : null
  }

  /**
   * The weekly tutor schedule (tutor_availability): per weekday (0 = Sunday) the tutors and hours
   * on the schedule, and per tutor their total weekly hours.
   */
  async getWeeklyAvailability(): Promise<{
    byWeekday: { tutors: number; hours: number }[]
    hoursByTutor: Map<string, number>
  }> {
    const { data, error } = await this.supabase
      .from('tutor_availability')
      .select('tutor_id, day_of_week, start_time, end_time, is_available')
    if (error) throw new Error(`Failed to load tutor availability: ${error.message}`)
    const tutorsByDay = Array.from({ length: 7 }, () => new Set<string>())
    const hoursByDay = new Array(7).fill(0)
    const hoursByTutor = new Map<string, number>()
    for (const slot of data || []) {
      if (slot.is_available === false || !slot.tutor_id) continue
      const day = Number(slot.day_of_week)
      if (!Number.isInteger(day) || day < 0 || day > 6) continue
      const hours = this.calculateDuration(slot.start_time, slot.end_time)
      if (!(hours > 0)) continue
      tutorsByDay[day].add(slot.tutor_id)
      hoursByDay[day] += hours
      hoursByTutor.set(slot.tutor_id, (hoursByTutor.get(slot.tutor_id) || 0) + hours)
    }
    return {
      byWeekday: hoursByDay.map((hours, d) => ({ tutors: tutorsByDay[d].size, hours: round1(hours) })),
      hoursByTutor,
    }
  }

  /**
   * Calculate duration in hours from start_time and end_time
   */
  calculateDuration(startTime: string, endTime: string): number {
    try {
      // Handle time formats like "HH:MM" or "HH:MM:SS"
      const start = new Date(`2000-01-01T${startTime}`)
      const end = new Date(`2000-01-01T${endTime}`)

      if (isNaN(start.getTime()) || isNaN(end.getTime())) {
        return 0
      }

      const diffHours = (end.getTime() - start.getTime()) / (1000 * 60 * 60)

      // Handle cases where end time is before start time (overnight appointments)
      return diffHours < 0 ? diffHours + 24 : diffHours
    } catch {
      return 0
    }
  }

  /** Hours for one appointment: the stored duration if valid, else end - start. */
  appointmentHours(apt: any): number {
    if (apt.duration !== null && apt.duration !== undefined) {
      const duration = typeof apt.duration === 'number' ? apt.duration : parseFloat(apt.duration)
      if (Number.isFinite(duration) && duration > 0) return duration
    }
    if (apt.start_time && apt.end_time) {
      const calculated = this.calculateDuration(apt.start_time, apt.end_time)
      if (Number.isFinite(calculated) && calculated > 0) return calculated
    }
    return 0
  }

  private tutorLabel(apt: any, tutorMap: Map<string, string>): string {
    return apt.tutor_name || tutorMap.get(apt.tutor_id) || 'Unknown tutor'
  }

  /** Build a single-series chart from a label -> value map, sorted by value descending. */
  private chartFromCounts(counts: Map<string, number>, label: string, sortByValue = true): ChartData {
    let entries = Array.from(counts.entries())
    if (sortByValue) entries = entries.sort((a, b) => b[1] - a[1])
    const data = entries.map(([, v]) => round1(v))
    return {
      labels: entries.map(([k]) => k),
      datasets: [{ label, data }],
      summary: summarize(data),
    }
  }

  /**
   * Get appointments per tutor
   */
  async getAppointmentsPerTutor(filters: AnalyticsFilters = {}): Promise<ChartData> {
    const [appointments, tutorMap] = await Promise.all([this.getAppointments(filters), this.getTutorMap()])
    const counts = new Map<string, number>()
    appointments.forEach((apt: any) => {
      const name = this.tutorLabel(apt, tutorMap)
      counts.set(name, (counts.get(name) || 0) + 1)
    })
    return this.chartFromCounts(counts, 'Appointments')
  }

  /**
   * Get hours per tutor
   */
  async getHoursPerTutor(filters: AnalyticsFilters = {}): Promise<ChartData> {
    const [appointments, tutorMap] = await Promise.all([this.getAppointments(filters), this.getTutorMap()])
    const hours = new Map<string, number>()
    appointments.forEach((apt: any) => {
      const h = this.appointmentHours(apt)
      if (h <= 0) return
      const name = this.tutorLabel(apt, tutorMap)
      hours.set(name, (hours.get(name) || 0) + h)
    })
    return this.chartFromCounts(hours, 'Hours')
  }

  /**
   * Get daily appointments
   */
  async getDailyAppointments(filters: AnalyticsFilters = {}): Promise<ChartData> {
    const appointments = await this.getAppointments(filters)
    const dateCounts = new Map<string, number>()
    appointments.forEach((apt: any) => {
      if (!apt.appointment_date) return
      const date = String(apt.appointment_date).split('T')[0]
      dateCounts.set(date, (dateCounts.get(date) || 0) + 1)
    })
    const labels = Array.from(dateCounts.keys()).sort()
    const data = labels.map(date => dateCounts.get(date) || 0)
    return {
      labels,
      datasets: [{ label: 'Appointments', data }],
      summary: summarize(data),
    }
  }

  /**
   * Get appointments by status
   */
  async getAppointmentsByStatus(filters: AnalyticsFilters = {}): Promise<ChartData> {
    const appointments = await this.getAppointments(filters)
    const counts = new Map<string, number>()
    appointments.forEach((apt: any) => {
      const status = apt.status || 'unknown'
      counts.set(status, (counts.get(status) || 0) + 1)
    })
    return this.chartFromCounts(counts, 'Appointments')
  }

  /**
   * Get course popularity
   */
  async getCoursePopularity(filters: AnalyticsFilters = {}): Promise<ChartData> {
    const appointments = await this.getAppointments(filters)
    const { data: courses } = await this.supabase
      .from('courses')
      .select('id, code, name') // courses table columns are id / code / name

    const courseMap = new Map(
      (courses || []).map((c: any) => [String(c.id), c.code ? `${c.code} - ${c.name}` : c.name])
    )

    const counts = new Map<string, number>()
    appointments.forEach((apt: any) => {
      // Prefer course_name stored on the appointment, fall back to the courses table
      const name = apt.course_name || courseMap.get(apt.course_id) || 'No course'
      counts.set(name, (counts.get(name) || 0) + 1)
    })
    return this.chartFromCounts(counts, 'Appointments')
  }

  /**
   * Get hourly appointment distribution
   */
  async getHourlyDistribution(filters: AnalyticsFilters = {}): Promise<ChartData> {
    const appointments = await this.getAppointments(filters)
    const data = new Array(24).fill(0)
    appointments.forEach((apt: any) => {
      const hour = hourFromTime(apt.start_time)
      if (hour !== null) data[hour]++
    })
    return {
      labels: Array.from({ length: 24 }, (_, i) => `${i}:00`),
      datasets: [{ label: 'Appointments', data }],
      summary: summarize(data),
    }
  }

  /**
   * Get summary statistics
   */
  async getSummaryStats(filters: AnalyticsFilters = {}) {
    const [appointments, coursesResult] = await Promise.all([
      this.getAppointments(filters),
      this.supabase.from('courses').select('id', { count: 'exact', head: true }),
    ])

    const totalAppointments = appointments.length
    const totalHours = appointments.reduce((sum: number, apt: any) => sum + this.appointmentHours(apt), 0)

    const uniqueTutors = new Set(appointments.map((apt: any) => apt.tutor_id).filter(Boolean)).size
    const uniqueCourses = new Set(
      appointments.map((apt: any) => apt.course_name || apt.course_id).filter(Boolean)
    ).size

    const cancelledCount = appointments.filter((apt: any) => apt.status === 'cancelled').length
    const missedCount = appointments.filter(isMissed).length

    return {
      total_appointments: totalAppointments,
      total_hours: round1(totalHours),
      unique_tutors: uniqueTutors,
      // Courses that actually had appointments in the filtered set
      unique_courses: uniqueCourses,
      // Courses currently offered (independent of filters)
      active_courses: coursesResult?.count ?? 0,
      average_duration: totalAppointments > 0 ? round1(totalHours / totalAppointments) : 0,
      cancelled_count: cancelledCount,
      missed_count: missedCount,
    }
  }

  /** Two-way split chart (e.g. online vs in-person) with counts and percentages. */
  private splitChart(
    labels: [string, string],
    counts: [number, number],
    keys: [string, string]
  ): ChartData {
    const [a, b] = counts
    const total = a + b
    return {
      labels: [...labels],
      datasets: [{ label: 'Appointments', data: [a, b] }],
      summary: {
        total,
        average: total / 2,
        min: Math.min(a, b),
        max: Math.max(a, b),
        [keys[0]]: a,
        [keys[1]]: b,
        [`${keys[0]}Percent`]: pct(a, total),
        [`${keys[1]}Percent`]: pct(b, total),
      },
    }
  }

  /**
   * Get online vs in-person appointments
   */
  async getOnlineVsInPerson(filters: AnalyticsFilters = {}): Promise<ChartData> {
    const appointments = await this.getAppointments(filters)
    const online = appointments.filter((apt: any) => apt.is_online === true).length
    return this.splitChart(['Online', 'In-Person'], [online, appointments.length - online], ['online', 'inPerson'])
  }

  /**
   * Get walk-in vs scheduled appointments
   */
  async getWalkInAnalytics(filters: AnalyticsFilters = {}): Promise<ChartData> {
    const appointments = await this.getAppointments(filters)
    const walkIn = appointments.filter((apt: any) => apt.is_walk_in === true).length
    return this.splitChart(['Walk-In', 'Scheduled'], [walkIn, appointments.length - walkIn], ['walkIn', 'scheduled'])
  }

  /**
   * Get missed/no-show analytics
   */
  async getMissedNoShowAnalytics(filters: AnalyticsFilters = {}): Promise<ChartData> {
    const appointments = await this.getAppointments(filters)
    const missed = appointments.filter(isMissed).length
    return this.splitChart(
      ['Missed/No-Show', 'Not Missed'],
      [missed, appointments.length - missed],
      ['missed', 'completed']
    )
  }

  /**
   * Get appointments by day of week
   */
  async getDayOfWeekAnalytics(filters: AnalyticsFilters = {}): Promise<ChartData> {
    const appointments = await this.getAppointments(filters)
    const dayCounts = new Array(7).fill(0)
    appointments.forEach((apt: any) => {
      const dow = dayOfWeekFromDateString(apt.appointment_date)
      if (dow !== null) dayCounts[dow]++
    })
    return {
      labels: [...DAY_NAMES],
      datasets: [{ label: 'Appointments', data: dayCounts }],
      summary: summarize(dayCounts),
    }
  }

  /**
   * Get monthly trends
   */
  async getMonthlyTrends(filters: AnalyticsFilters = {}): Promise<ChartData> {
    const appointments = await this.getAppointments(filters)
    const monthMap = new Map<string, number>()
    appointments.forEach((apt: any) => {
      const key = monthKeyFromDateString(apt.appointment_date)
      if (key) monthMap.set(key, (monthMap.get(key) || 0) + 1)
    })

    const sortedMonths = Array.from(monthMap.entries()).sort((a, b) => a[0].localeCompare(b[0]))
    const labels = sortedMonths.map(([month]) => {
      const [year, monthNum] = month.split('-').map(Number)
      return new Date(Date.UTC(year, monthNum - 1, 15)).toLocaleDateString('en-US', {
        month: 'short',
        year: 'numeric',
        timeZone: 'UTC',
      })
    })
    const data = sortedMonths.map(([, count]) => count)
    return {
      labels,
      datasets: [{ label: 'Appointments', data }],
      summary: summarize(data),
    }
  }

  /**
   * Get instructor analytics (top 20 instructors)
   */
  async getInstructorAnalytics(filters: AnalyticsFilters = {}): Promise<ChartData> {
    const appointments = await this.getAppointments(filters)
    const counts = new Map<string, number>()
    appointments.forEach((apt: any) => {
      const name = typeof apt.course_instructor === 'string' ? apt.course_instructor.trim() : ''
      if (name) counts.set(name, (counts.get(name) || 0) + 1)
    })
    const sorted = Array.from(counts.entries()).sort((a, b) => b[1] - a[1]).slice(0, 20)
    return this.chartFromCounts(new Map(sorted), 'Appointments')
  }

  /** Datasets supported by getChartData */
  static readonly DATASETS = [
    'appointments_per_tutor',
    'hours_per_tutor',
    'daily_appointments',
    'appointments_by_status',
    'course_popularity',
    'hourly_appointments_dist',
    'online_vs_inperson',
    'walk_in_analytics',
    'missed_noshow_analytics',
    'day_of_week_analytics',
    'monthly_trends',
    'instructor_analytics',
  ] as const

  /**
   * Get chart data by dataset name
   */
  async getChartData(dataset: string, filters: AnalyticsFilters = {}): Promise<ChartData> {
    switch (dataset) {
      case 'appointments_per_tutor':
        return this.getAppointmentsPerTutor(filters)
      case 'hours_per_tutor':
        return this.getHoursPerTutor(filters)
      case 'daily_appointments':
        return this.getDailyAppointments(filters)
      case 'appointments_by_status':
        return this.getAppointmentsByStatus(filters)
      case 'course_popularity':
        return this.getCoursePopularity(filters)
      case 'hourly_appointments_dist':
        return this.getHourlyDistribution(filters)
      case 'online_vs_inperson':
        return this.getOnlineVsInPerson(filters)
      case 'walk_in_analytics':
        return this.getWalkInAnalytics(filters)
      case 'missed_noshow_analytics':
        return this.getMissedNoShowAnalytics(filters)
      case 'day_of_week_analytics':
        return this.getDayOfWeekAnalytics(filters)
      case 'monthly_trends':
        return this.getMonthlyTrends(filters)
      case 'instructor_analytics':
        return this.getInstructorAnalytics(filters)
      default:
        throw new Error(`Unknown dataset: ${dataset}`)
    }
  }
}
