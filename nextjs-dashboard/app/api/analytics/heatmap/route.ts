import { NextRequest, NextResponse } from 'next/server'
import { requirePermission, authErrorStatus } from '@/lib/auth'
import { createServerClient } from '@/lib/supabase-server'
import {
  SchedulingAnalytics,
  FilterValidationError,
  parseAnalyticsFilters,
  analyticsErrorResponse,
  dayOfWeekFromDateString,
  hourFromTime,
} from '@/lib/analytics'

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

/** Two-hour slots starting on even hours, e.g. 14 -> "14:00-16:00" */
function timeSlotFor(hour: number): string {
  const start = hour - (hour % 2)
  return `${start}:00-${start + 2}:00`
}

/** Largest cell value in the formatted rows (only the cells that are displayed). */
function maxCell(rows: Record<string, string | number>[], columns: (string | number)[]): number {
  let max = 0
  for (const row of rows) {
    for (const col of columns) {
      const v = Number(row[col] ?? 0)
      if (v > max) max = v
    }
  }
  return max
}

export async function GET(request: NextRequest) {
  try {
    await requirePermission('VIEW_ANALYTICS')
  } catch (error) {
    return NextResponse.json({ error: 'Forbidden' }, { status: authErrorStatus(error) })
  }

  try {
    const supabase = await createServerClient()
    if (!supabase) {
      return NextResponse.json({ error: 'Database not configured' }, { status: 503 })
    }
    const analytics = new SchedulingAnalytics(supabase)

    const searchParams = request.nextUrl.searchParams
    const heatmapType = searchParams.get('type') || 'day_hour'
    if (!['day_hour', 'tutor_day', 'course_timeslot'].includes(heatmapType)) {
      throw new FilterValidationError('Invalid heatmap type')
    }

    const filters = parseAnalyticsFilters(searchParams)
    const appointments = await analytics.getAppointments(filters)

    if (heatmapType === 'day_hour') {
      const counts: Record<string, number> = {}
      appointments.forEach((apt: any) => {
        const dow = dayOfWeekFromDateString(apt.appointment_date)
        const hour = hourFromTime(apt.start_time)
        if (dow === null || hour === null) return
        const key = `${dow}_${hour}`
        counts[key] = (counts[key] || 0) + 1
      })

      const hours = Array.from({ length: 24 }, (_, h) => h)
      const data = DAYS.map((day, dow) => {
        const row: Record<string, string | number> = { day }
        hours.forEach(h => { row[h] = counts[`${dow}_${h}`] || 0 })
        return row
      })
      return NextResponse.json({ type: 'day_hour', columns: hours, data, max_value: maxCell(data, hours) })
    }

    if (heatmapType === 'tutor_day') {
      const { data: tutors } = await supabase.from('tutors').select('tutor_id, tutor_name')
      const tutorMap = new Map<string, string>((tutors || []).map((t: any) => [t.tutor_id, t.tutor_name]))

      // Keyed by tutor_id so two tutors with the same name don't merge
      const rows = new Map<string, Record<string, string | number>>()
      appointments.forEach((apt: any) => {
        const dow = dayOfWeekFromDateString(apt.appointment_date)
        if (dow === null || !apt.tutor_id) return
        let row = rows.get(apt.tutor_id)
        if (!row) {
          row = { tutor: tutorMap.get(apt.tutor_id) || apt.tutor_name || 'Unknown tutor' }
          DAYS.forEach(d => { row![d] = 0 })
          rows.set(apt.tutor_id, row)
        }
        row[DAYS[dow]] = Number(row[DAYS[dow]]) + 1
      })

      const data = Array.from(rows.values()).sort((a, b) => String(a.tutor).localeCompare(String(b.tutor)))
      return NextResponse.json({ type: 'tutor_day', columns: DAYS, data, max_value: maxCell(data, DAYS) })
    }

    // course_timeslot: columns span the hours that actually have appointments
    const startHours = appointments
      .map((apt: any) => hourFromTime(apt.start_time))
      .filter((h: number | null): h is number => h !== null)
    const TIME_SLOTS: string[] = []
    if (startHours.length) {
      const first = Math.min(...startHours) - (Math.min(...startHours) % 2)
      for (let h = first; h <= Math.max(...startHours); h += 2) TIME_SLOTS.push(timeSlotFor(h))
    }
    const rows = new Map<string, Record<string, string | number>>()
    appointments.forEach((apt: any) => {
      const hour = hourFromTime(apt.start_time)
      if (hour === null) return
      const slot = timeSlotFor(hour)
      const courseName = apt.course_name || 'No course'
      let row = rows.get(courseName)
      if (!row) {
        row = { course: courseName }
        TIME_SLOTS.forEach(s => { row![s] = 0 })
        rows.set(courseName, row)
      }
      row[slot] = Number(row[slot]) + 1
    })

    const data = Array.from(rows.values()).sort((a, b) => String(a.course).localeCompare(String(b.course)))
    return NextResponse.json({
      type: 'course_timeslot',
      columns: TIME_SLOTS,
      data,
      max_value: maxCell(data, TIME_SLOTS),
    })
  } catch (error) {
    return analyticsErrorResponse(error, 'heatmap')
  }
}
