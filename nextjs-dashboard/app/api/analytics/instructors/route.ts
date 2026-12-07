import { NextResponse } from 'next/server'
import { requirePermission, authErrorStatus } from '@/lib/auth'
import { createServerClient } from '@/lib/supabase-server'
import { fetchDistinctAppointmentValues } from '@/lib/analytics'

export async function GET() {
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

    // Distinct course instructors across all appointments (paged past the 1000-row limit)
    const instructors = await fetchDistinctAppointmentValues(supabase, 'course_instructor')
    return NextResponse.json(instructors.map(instructor => ({ value: instructor, label: instructor })))
  } catch (error) {
    console.error('Error getting instructors:', error)
    return NextResponse.json({ error: 'Failed to load instructors' }, { status: 500 })
  }
}
