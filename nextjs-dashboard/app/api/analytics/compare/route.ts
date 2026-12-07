import { NextRequest, NextResponse } from 'next/server'
import { requirePermission, authErrorStatus } from '@/lib/auth'
import { createServerClient } from '@/lib/supabase-server'
import {
  SchedulingAnalytics,
  FilterValidationError,
  parseAnalyticsFilters,
  parseDate,
  analyticsErrorResponse,
} from '@/lib/analytics'

const MAX_COMPARE_ITEMS = 20

function round1(n: number) {
  return Math.round(n * 10) / 10
}

/** Percentage change; null when the base is zero (change is undefined, not 0%). */
function percentChange(from: number, to: number): number | null {
  if (from === 0) return to === 0 ? 0 : null
  return round1(((to - from) / from) * 100)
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
    const compareType = searchParams.get('type') || 'time_period'

    if (compareType === 'time_period') {
      const p1Start = parseDate(searchParams.get('period1_start'), 'period1_start')
      const p1End = parseDate(searchParams.get('period1_end'), 'period1_end')
      const p2Start = parseDate(searchParams.get('period2_start'), 'period2_start')
      const p2End = parseDate(searchParams.get('period2_end'), 'period2_end')

      if (!p1Start || !p1End || !p2Start || !p2End) {
        throw new FilterValidationError('Missing date parameters for comparison')
      }
      if (p1Start > p1End || p2Start > p2End) {
        throw new FilterValidationError('Each period must start on or before its end date')
      }

      const period1Filters = { start_date: p1Start, end_date: p1End }
      const period2Filters = { start_date: p2Start, end_date: p2End }
      const [period1Stats, period1Daily, period2Stats, period2Daily] = await Promise.all([
        analytics.getSummaryStats(period1Filters),
        analytics.getDailyAppointments(period1Filters),
        analytics.getSummaryStats(period2Filters),
        analytics.getDailyAppointments(period2Filters),
      ])

      return NextResponse.json({
        type: 'time_period',
        period1: { start: p1Start, end: p1End, stats: period1Stats, daily_data: period1Daily },
        period2: { start: p2Start, end: p2End, stats: period2Stats, daily_data: period2Daily },
        comparison: {
          appointment_difference: period2Stats.total_appointments - period1Stats.total_appointments,
          appointment_change_percentage: percentChange(period1Stats.total_appointments, period2Stats.total_appointments),
          hours_difference: round1(period2Stats.total_hours - period1Stats.total_hours),
          hours_change_percentage: percentChange(period1Stats.total_hours, period2Stats.total_hours),
          tutors_difference: period2Stats.unique_tutors - period1Stats.unique_tutors,
          avg_duration_difference: round1(period2Stats.average_duration - period1Stats.average_duration),
        },
      })
    }

    if (compareType === 'tutors' || compareType === 'courses') {
      // Validates ids (UUIDs) and the optional date range
      const parsed = parseAnalyticsFilters(searchParams)
      const ids = compareType === 'tutors' ? parsed.tutor_ids ?? [] : parsed.course_ids ?? []
      const uniqueIds = Array.from(new Set(ids))
      const noun = compareType === 'tutors' ? 'tutors' : 'courses'

      if (uniqueIds.length < 2) {
        throw new FilterValidationError(`At least 2 ${noun} required for comparison`)
      }
      if (uniqueIds.length > MAX_COMPARE_ITEMS) {
        throw new FilterValidationError(`At most ${MAX_COMPARE_ITEMS} ${noun} can be compared`)
      }

      const dateFilters = { start_date: parsed.start_date, end_date: parsed.end_date }

      if (compareType === 'tutors') {
        const { data: tutors } = await supabase
          .from('tutors')
          .select('tutor_id, tutor_name')
          .in('tutor_id', uniqueIds)
        const names = new Map((tutors || []).map((t: any) => [t.tutor_id, t.tutor_name]))

        const comparisons = await Promise.all(
          uniqueIds.map(async tutorId => {
            const stats = await analytics.getSummaryStats({ ...dateFilters, tutor_ids: [tutorId] })
            return {
              tutor_id: tutorId,
              tutor_name: names.get(tutorId) || 'Unknown tutor',
              found: names.has(tutorId),
              stats,
              appointment_count: stats.total_appointments,
            }
          })
        )
        return NextResponse.json({ type: 'tutors', comparisons })
      }

      const { data: courses } = await supabase
        .from('courses')
        .select('id, name, code') // courses columns are id / code / name
        .in('id', uniqueIds.map(Number).filter(Number.isInteger))
      const courseMap = new Map(
        (courses || []).map((c: any) => [String(c.id), { course_name: c.name, course_code: c.code }])
      )

      const comparisons = await Promise.all(
        uniqueIds.map(async courseId => {
          const stats = await analytics.getSummaryStats({ ...dateFilters, course_ids: [courseId] })
          const course: any = courseMap.get(courseId)
          return {
            course_id: courseId,
            course_name: course?.course_name || 'Unknown course',
            course_code: course?.course_code || '',
            found: Boolean(course),
            stats,
            appointment_count: stats.total_appointments,
          }
        })
      )
      return NextResponse.json({ type: 'courses', comparisons })
    }

    throw new FilterValidationError('Invalid comparison type')
  } catch (error) {
    return analyticsErrorResponse(error, 'comparison')
  }
}
