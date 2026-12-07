import { NextRequest, NextResponse } from 'next/server'
import { requirePermission, authErrorStatus } from '@/lib/auth'
import { createServerClient } from '@/lib/supabase-server'
import {
  SchedulingAnalytics,
  parseAnalyticsFilters,
  analyticsErrorResponse,
  formatLocalDate,
} from '@/lib/analytics'

/** No bookings recorded for this many days is worth flagging */
const INACTIVE_DAYS = 14
/** A month below this share of its baseline is flagged as a drop */
const DROP_SHARE = 0.5

function monthKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}
function monthName(key: string): string {
  const [y, m] = key.split('-').map(Number)
  return new Date(y, m - 1, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
}

/**
 * Alerts about booking activity (independent of the dashboard filters):
 * - nothing recorded for INACTIVE_DAYS days
 * - last full month far below its baseline: the same month a year earlier when that has data,
 *   otherwise the average of the three months before it
 */
async function activityAlerts(analytics: SchedulingAnalytics) {
  const alerts: { type: string; title: string; message: string }[] = []
  const now = new Date()
  const today = formatLocalDate(now)

  const latest = await analytics.getLatestAppointmentDate(today)
  if (latest) {
    const [y, m, d] = latest.split('-').map(Number)
    const idle = Math.round((new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() - new Date(y, m - 1, d).getTime()) / 86400000)
    if (idle >= INACTIVE_DAYS) {
      alerts.push({
        type: 'warning',
        title: 'No Recent Appointments',
        message: `The latest appointment was on ${new Date(y, m - 1, d).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}, ${idle} days ago. If the center is open, check that bookings are being recorded or imported.`,
      })
    }
  }

  // Monthly counts for the 13 full months before this one
  const first = new Date(now.getFullYear(), now.getMonth() - 13, 1)
  const lastDay = new Date(now.getFullYear(), now.getMonth(), 0)
  const appointments = await analytics.getAppointments({ start_date: formatLocalDate(first), end_date: formatLocalDate(lastDay) })
  const counts = new Map<string, number>()
  for (const apt of appointments) {
    if (apt.status === 'cancelled') continue
    const key = String(apt.appointment_date).slice(0, 7)
    counts.set(key, (counts.get(key) || 0) + 1)
  }
  const month = (offset: number) => monthKey(new Date(now.getFullYear(), now.getMonth() - offset, 1))
  const lastMonth = month(1)
  const current = counts.get(lastMonth) || 0
  const yearAgo = counts.get(month(13)) || 0
  const prior = [2, 3, 4].map(o => counts.get(month(o)) || 0)
  const baseline = yearAgo > 0 ? yearAgo : prior.reduce((a, b) => a + b, 0) / prior.length
  const baselineText = yearAgo > 0 ? monthName(month(13)) : 'the average of the three months before'
  if (baseline > 0 && current < baseline * DROP_SHARE) {
    const drop = Math.round((1 - current / baseline) * 100)
    alerts.push({
      type: 'warning',
      title: 'Bookings Dropped',
      message: `${monthName(lastMonth)} had ${current} appointment${current === 1 ? '' : 's'}, ${drop}% below ${baselineText} (${Math.round(baseline)}).`,
    })
  }
  return alerts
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
    const filters = parseAnalyticsFilters(request.nextUrl.searchParams)
    const summary = await analytics.getSummaryStats(filters)

    const summaryWithDefaults = {
      ...summary,
      active_tutors: summary.unique_tutors,
    }

    // Most recent appointments up to today (future bookings are not "activity")
    const logsForCollapsibleView: any[] = []
    let recentQuery = supabase
      .from('appointments')
      .select('appointment_id, appointment_date, tutor_id, tutor_name, student_name, start_time, end_time, status, course_id, course_name')
      .lte('appointment_date', formatLocalDate(new Date()))
    if (filters.tutor_ids?.length) {
      recentQuery = recentQuery.in('tutor_id', filters.tutor_ids)
    }
    const { data: appointments, error: aptError } = await recentQuery
      .order('appointment_date', { ascending: false })
      .order('start_time', { ascending: false })
      .limit(50)

    if (aptError) {
      console.error('Error loading recent appointments:', aptError)
    } else {
      for (const apt of appointments || []) {
        logsForCollapsibleView.push({
          appointment_id: apt.appointment_id,
          date: apt.appointment_date,
          tutor_id: apt.tutor_id,
          tutor_name: apt.tutor_name || 'Unknown tutor',
          student_name: apt.student_name || 'Unnamed student',
          start_time: apt.start_time,
          end_time: apt.end_time,
          status: apt.status || 'scheduled',
          course_id: apt.course_id,
          course_name: apt.course_name || 'No course',
        })
      }
    }

    const alerts: { type: string; title: string; message: string }[] = []
    const total = summary.total_appointments
    if (total > 0 && summary.cancelled_count / total > 0.2) {
      alerts.push({
        type: 'danger',
        title: 'High Cancellation Rate',
        message: `${((summary.cancelled_count / total) * 100).toFixed(1)}% of appointments have been cancelled`,
      })
    }
    if (total > 0 && summary.missed_count / total > 0.2) {
      alerts.push({
        type: 'warning',
        title: 'High No-Show Rate',
        message: `${((summary.missed_count / total) * 100).toFixed(1)}% of appointments were missed`,
      })
    }

    alerts.push(...(await activityAlerts(analytics)))

    return NextResponse.json({
      logs_for_collapsible_view: logsForCollapsibleView,
      summary: summaryWithDefaults,
      alerts,
    })
  } catch (error) {
    return analyticsErrorResponse(error, 'dashboard data')
  }
}
