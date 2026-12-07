import { NextRequest, NextResponse } from 'next/server'
import { requirePermission, authErrorStatus } from '@/lib/auth'
import { createServerClient } from '@/lib/supabase-server'
import {
  SchedulingAnalytics,
  parseAnalyticsFilters,
  analyticsErrorResponse,
  formatLocalDate,
} from '@/lib/analytics'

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
      pending_confirmations: 0,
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

    return NextResponse.json({
      logs_for_collapsible_view: logsForCollapsibleView,
      summary: summaryWithDefaults,
      alerts,
    })
  } catch (error) {
    return analyticsErrorResponse(error, 'dashboard data')
  }
}
