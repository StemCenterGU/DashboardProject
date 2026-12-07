/**
 * Scheduling settings: how many fixed (paid, committed) hours each tutor has per week.
 * GET → { required_fixed_hours }   PUT { required_fixed_hours } (whole or half hours, 0–40)
 */
import { NextResponse } from 'next/server'
import { authErrorStatus, requirePermission } from '@/lib/auth'
import { createAdminClient } from '@/lib/supabase-server'
import { readJson, serverError } from '@/app/api/schedule/_shared'
import { getRequiredFixedHours } from '@/lib/availability-server'

export const dynamic = 'force-dynamic'

export async function GET() {
  try {
    await requirePermission('APPROVE_SCHEDULE_REQUESTS')
  } catch (error) {
    return NextResponse.json({ error: 'Not allowed.' }, { status: authErrorStatus(error) })
  }
  const admin = createAdminClient()
  if (!admin) return NextResponse.json({ error: 'Server is not configured.' }, { status: 500 })
  return NextResponse.json({ required_fixed_hours: await getRequiredFixedHours(admin) })
}

export async function PUT(request: Request) {
  let user
  try {
    user = await requirePermission('EDIT_SYSTEM_SETTINGS')
  } catch (error) {
    return NextResponse.json({ error: 'Not allowed.' }, { status: authErrorStatus(error) })
  }
  const admin = createAdminClient()
  if (!admin) return NextResponse.json({ error: 'Server is not configured.' }, { status: 500 })

  const body = await readJson(request)
  const value = Number(body?.required_fixed_hours)
  // Hours are booked in whole-hour cells, so the requirement must be a whole number
  if (!Number.isInteger(value) || value < 0 || value > 40) {
    return NextResponse.json({ error: 'Enter a whole number of hours from 0 to 40.' }, { status: 400 })
  }
  try {
    const { error } = await admin
      .from('scheduling_settings')
      .upsert({ id: true, required_fixed_hours_per_week: value, updated_at: new Date().toISOString(), updated_by: user.user_id })
    if (error) throw error
    return NextResponse.json({ required_fixed_hours: value })
  } catch (error) {
    return serverError('PUT /api/admin/availability/settings', error)
  }
}
