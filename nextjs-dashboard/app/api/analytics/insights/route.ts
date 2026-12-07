import { NextRequest, NextResponse } from 'next/server'
import { requirePermission, authErrorStatus } from '@/lib/auth'
import { createServerClient } from '@/lib/supabase-server'
import {
  FilterValidationError,
  parseAnalyticsFilters,
  analyticsErrorResponse,
  getUtilization,
  getStudentInsights,
  getCourseCoverage,
  getTutorActivity,
  getTopics,
} from '@/lib/analytics'

const TYPES = ['utilization', 'students', 'course_coverage', 'tutor_activity', 'topics'] as const

/**
 * GET /api/analytics/insights?type=utilization|students|course_coverage|tutor_activity|topics
 * Accepts the same filters as the other analytics endpoints (date range, tutors, status, ...).
 */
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
    const params = request.nextUrl.searchParams
    const type = params.get('type') || 'utilization'
    if (!(TYPES as readonly string[]).includes(type)) {
      throw new FilterValidationError('Invalid insight type')
    }
    const filters = parseAnalyticsFilters(params)
    const result =
      type === 'utilization'
        ? await getUtilization(supabase, filters)
        : type === 'students'
          ? await getStudentInsights(supabase, filters)
          : type === 'course_coverage'
            ? await getCourseCoverage(supabase, filters)
            : type === 'tutor_activity'
              ? await getTutorActivity(supabase, filters)
              : await getTopics(supabase, filters)
    return NextResponse.json(result)
  } catch (error) {
    return analyticsErrorResponse(error, 'insights')
  }
}
