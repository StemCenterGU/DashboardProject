/**
 * Availability requests for administrators.
 *
 * GET ?view=action|waiting|done  (default action)
 *   action  → waiting for an admin (submitted, tutor_confirmed)
 *   waiting → waiting for the tutor (changes_proposed)
 *   done    → approved or withdrawn (latest 100)
 */
import { NextResponse } from 'next/server'
import { authErrorStatus, requirePermission } from '@/lib/auth'
import { createAdminClient } from '@/lib/supabase-server'
import { serverError } from '@/app/api/schedule/_shared'
import { getRequiredFixedHours } from '@/lib/availability-server'

export const dynamic = 'force-dynamic'

const VIEWS: Record<string, string[]> = {
  action: ['submitted', 'tutor_confirmed'],
  waiting: ['changes_proposed'],
  done: ['approved', 'withdrawn'],
}

export async function GET(request: Request) {
  try {
    await requirePermission('APPROVE_SCHEDULE_REQUESTS')
  } catch (error) {
    return NextResponse.json({ error: 'Not allowed.' }, { status: authErrorStatus(error) })
  }
  const admin = createAdminClient()
  if (!admin) return NextResponse.json({ error: 'Server is not configured.' }, { status: 500 })

  const viewParam = new URL(request.url).searchParams.get('view') ?? 'action'
  const view = VIEWS[viewParam] ? viewParam : 'action'

  try {
    const { data: proposals, error } = await admin
      .from('availability_proposals')
      .select('proposal_id, tutor_id, status, version, tutor_note, admin_note, submitted_at, approved_at, updated_at')
      .in('status', VIEWS[view])
      .order('updated_at', { ascending: view !== 'done' })
      .limit(100)
    if (error) throw error

    const ids = (proposals ?? []).map((p) => p.proposal_id)
    const tutorIds = [...new Set((proposals ?? []).map((p) => p.tutor_id))]
    const [slotsRes, tutorsRes, countsRes, required] = await Promise.all([
      ids.length
        ? admin.from('availability_proposal_slots').select('proposal_id, slot_type').in('proposal_id', ids)
        : Promise.resolve({ data: [] as { proposal_id: string; slot_type: string }[] }),
      tutorIds.length
        ? admin.from('tutors').select('tutor_id, tutor_name').in('tutor_id', tutorIds)
        : Promise.resolve({ data: [] as { tutor_id: string; tutor_name: string }[] }),
      admin.from('availability_proposals').select('status').in('status', [...VIEWS.action, ...VIEWS.waiting]),
      getRequiredFixedHours(admin),
    ])

    const hours = new Map<string, { fixed: number; open: number }>()
    for (const s of slotsRes.data ?? []) {
      const h = hours.get(s.proposal_id) ?? { fixed: 0, open: 0 }
      if (s.slot_type === 'fixed') h.fixed++
      else h.open++
      hours.set(s.proposal_id, h)
    }
    const names = new Map((tutorsRes.data ?? []).map((t) => [t.tutor_id, t.tutor_name]))

    const counts = { action: 0, waiting: 0 }
    for (const row of countsRes.data ?? []) {
      if (VIEWS.action.includes(row.status)) counts.action++
      else counts.waiting++
    }

    return NextResponse.json({
      view,
      counts,
      required_fixed_hours: required,
      proposals: (proposals ?? []).map((p) => ({
        ...p,
        tutor_name: names.get(p.tutor_id) ?? 'Unknown tutor',
        fixed_hours: hours.get(p.proposal_id)?.fixed ?? 0,
        open_hours: hours.get(p.proposal_id)?.open ?? 0,
      })),
    })
  } catch (error) {
    return serverError('GET /api/admin/availability', error)
  }
}
