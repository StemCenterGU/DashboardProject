import { NextRequest, NextResponse } from 'next/server'
import { requirePermission, authErrorStatus } from '@/lib/auth'
import { createServerClient } from '@/lib/supabase-server'
import {
  SchedulingAnalytics,
  parseAnalyticsFilters,
  analyticsErrorResponse,
} from '@/lib/analytics'

const GRID_DATASETS = [
  'appointments_per_tutor',
  'hours_per_tutor',
  'daily_appointments',
  'appointments_by_status',
  'course_popularity',
  'hourly_appointments_dist',
] as const

const TITLES: Record<string, string> = {
  appointments_per_tutor: 'Appointments per Tutor',
  hours_per_tutor: 'Scheduled Hours per Tutor',
  daily_appointments: 'Daily Appointments',
  appointments_by_status: 'Appointments by Status',
  course_popularity: 'Course Popularity',
  hourly_appointments_dist: 'Appointments by Hour',
  online_vs_inperson: 'Online vs In-Person Appointments',
  walk_in_analytics: 'Walk-In vs Scheduled Appointments',
  missed_noshow_analytics: 'Missed/No-Show Analytics',
  day_of_week_analytics: 'Appointments by Day of Week',
  monthly_trends: 'Monthly Appointment Trends',
  instructor_analytics: 'Appointments per Instructor',
}

async function handle(params: URLSearchParams) {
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

    const dataset = params.get('dataset') || 'appointments_per_tutor'
    const chartType = params.get('chart_type') || 'bar'
    const mode = params.get('mode') || 'single'
    const filters = parseAnalyticsFilters(params)

    if (mode === 'grid') {
      const results = await Promise.all(GRID_DATASETS.map(d => analytics.getChartData(d, filters)))
      return NextResponse.json(
        Object.fromEntries(GRID_DATASETS.map((d, i) => [d, results[i]]))
      )
    }

    if (!(SchedulingAnalytics.DATASETS as readonly string[]).includes(dataset)) {
      return NextResponse.json({ error: `Unknown dataset: ${dataset}`, chart_data: null }, { status: 400 })
    }

    const [chartData, summaryStats] = await Promise.all([
      analytics.getChartData(dataset, filters),
      analytics.getSummaryStats(filters),
    ])

    return NextResponse.json({
      chart_data: chartData,
      chart_type: chartType,
      title: TITLES[dataset] || dataset,
      dataset,
      summary: summaryStats,
    })
  } catch (error) {
    return analyticsErrorResponse(error, 'chart data', { chart_data: null })
  }
}

export async function GET(request: NextRequest) {
  return handle(request.nextUrl.searchParams)
}

/** Same as GET, with the parameters in a JSON body (arrays are joined with commas). */
export async function POST(request: NextRequest) {
  let body: Record<string, unknown>
  try {
    body = await request.json()
  } catch {
    body = {}
  }
  const params = new URLSearchParams()
  if (body && typeof body === 'object') {
    for (const [key, value] of Object.entries(body)) {
      if (value === null || value === undefined || value === '') continue
      params.set(key, Array.isArray(value) ? value.join(',') : String(value))
    }
  }
  return handle(params)
}
