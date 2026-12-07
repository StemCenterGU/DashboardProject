import { NextResponse } from 'next/server'
import { requirePermission, authErrorStatus } from '@/lib/auth'
import { createServerClient } from '@/lib/supabase-server'
import { fetchDistinctAppointmentValues } from '@/lib/analytics'

function toLabel(status: string) {
  return status
    .split('_')
    .map(word => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ')
}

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

    // Distinct statuses across all appointments (paged past the 1000-row limit)
    const statuses = await fetchDistinctAppointmentValues(supabase, 'status')
    return NextResponse.json(statuses.map(status => ({ value: status, label: toLabel(status) })))
  } catch (error) {
    console.error('Error getting statuses:', error)
    return NextResponse.json({ error: 'Failed to load statuses' }, { status: 500 })
  }
}
