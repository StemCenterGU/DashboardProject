import { NextRequest, NextResponse } from 'next/server'
import { requirePermission, authErrorStatus } from '@/lib/auth'
import { createServerClient } from '@/lib/supabase-server'
import { SchedulingAnalytics, parseAnalyticsFilters, analyticsErrorResponse } from '@/lib/analytics'

export async function GET(request: NextRequest) {
  try {
    await requirePermission('VIEW_ANALYTICS')
  } catch (error) {
    return NextResponse.json({ error: 'Forbidden' }, { status: authErrorStatus(error) })
  }

  try {
    const supabase = await createServerClient()
    if (!supabase) {
      return NextResponse.json(
        { error: 'Database not configured. Please set up Supabase environment variables.' },
        { status: 503 }
      )
    }
    const analytics = new SchedulingAnalytics(supabase)
    const filters = parseAnalyticsFilters(request.nextUrl.searchParams)
    const summaryStats = await analytics.getSummaryStats(filters)
    return NextResponse.json(summaryStats)
  } catch (error) {
    return analyticsErrorResponse(error, 'summary statistics')
  }
}
