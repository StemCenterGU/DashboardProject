/**
 * One availability request, for administrators.
 *
 * GET  → proposal, its hours, history, the tutor's live hours, and upcoming
 *        sessions that would fall outside the proposed hours
 * POST → { action: 'propose_changes', slots, note? }  edit and send back to the tutor
 *        { action: 'approve', note? }                   final approval (goes live)
 */
import { NextResponse } from 'next/server'
import { authErrorStatus, requirePermission } from '@/lib/auth'
import { createAdminClient } from '@/lib/supabase-server'
import { isUuid, readJson, serverError } from '@/app/api/schedule/_shared'
import { cleanNote } from '@/app/api/availability/_tutor'
import {
  appointmentsInHour,
  getLiveHours,
  getProposal,
  getProposalEvents,
  getProposalSlots,
  getRequiredFixedHours,
  getTutorUserId,
  getUpcomingAppointments,
  logEvent,
  notify,
  setProposalSlots,
} from '@/lib/availability-server'
import {
  canTakeAction,
  parseSlots,
  readinessProblems,
  sameSlots,
  slotKey,
  type HourSlot,
  type ProposalStatus,
} from '@/lib/availability'

export const dynamic = 'force-dynamic'

type Params = { params: Promise<{ id: string }> }

/** Upcoming sessions on weekdays/hours the proposal doesn't cover */
function sessionsOutside(
  upcoming: { appointment_id: string; appointment_date: string; start_time: string; end_time: string }[],
  slots: HourSlot[]
) {
  const covered = new Set(slots.map((s) => slotKey(s.day_of_week, s.hour)))
  return upcoming.filter((a) => {
    const [y, m, d] = a.appointment_date.split('-').map(Number)
    const day = new Date(y, m - 1, d).getDay()
    const startHour = Number(a.start_time.slice(0, 2))
    const endHour = Math.ceil(Number(a.end_time.slice(0, 2)) + Number(a.end_time.slice(3, 5)) / 60)
    for (let h = startHour; h < Math.max(endHour, startHour + 1); h++) {
      if (appointmentsInHour([a], day, h).length > 0 && !covered.has(slotKey(day, h))) return true
    }
    return false
  })
}

export async function GET(_request: Request, { params }: Params) {
  try {
    await requirePermission('APPROVE_SCHEDULE_REQUESTS')
  } catch (error) {
    return NextResponse.json({ error: 'Not allowed.' }, { status: authErrorStatus(error) })
  }
  const { id } = await params
  if (!isUuid(id)) return NextResponse.json({ error: 'Request not found.' }, { status: 404 })
  const admin = createAdminClient()
  if (!admin) return NextResponse.json({ error: 'Server is not configured.' }, { status: 500 })

  try {
    const proposal = await getProposal(admin, id)
    if (!proposal) return NextResponse.json({ error: 'Request not found.' }, { status: 404 })
    const [slots, events, live, required, tutorRes, upcoming] = await Promise.all([
      getProposalSlots(admin, id),
      getProposalEvents(admin, id),
      getLiveHours(admin, proposal.tutor_id),
      getRequiredFixedHours(admin),
      admin.from('tutors').select('tutor_id, tutor_name').eq('tutor_id', proposal.tutor_id).maybeSingle(),
      getUpcomingAppointments(admin, proposal.tutor_id),
    ])
    const outside = sessionsOutside(upcoming, slots)
    return NextResponse.json({
      proposal: { ...proposal, slots, events },
      tutor: tutorRes.data ?? { tutor_id: proposal.tutor_id, tutor_name: 'Unknown tutor' },
      live,
      required_fixed_hours: required,
      sessions_outside: outside.slice(0, 20),
      sessions_outside_count: outside.length,
    })
  } catch (error) {
    return serverError('GET /api/admin/availability/[id]', error)
  }
}

export async function POST(request: Request, { params }: Params) {
  let user
  try {
    user = await requirePermission('APPROVE_SCHEDULE_REQUESTS')
  } catch (error) {
    return NextResponse.json({ error: 'Not allowed.' }, { status: authErrorStatus(error) })
  }
  const { id } = await params
  if (!isUuid(id)) return NextResponse.json({ error: 'Request not found.' }, { status: 404 })
  const admin = createAdminClient()
  if (!admin) return NextResponse.json({ error: 'Server is not configured.' }, { status: 500 })

  const body = await readJson(request)
  const action = body?.action
  if (action !== 'propose_changes' && action !== 'approve') {
    return NextResponse.json({ error: 'Unknown action.' }, { status: 400 })
  }
  const note = cleanNote(body?.note)

  try {
    const proposal = await getProposal(admin, id)
    if (!proposal) return NextResponse.json({ error: 'Request not found.' }, { status: 404 })
    const status = proposal.status as ProposalStatus
    if (!canTakeAction(action, status)) {
      const message =
        status === 'changes_proposed'
          ? 'This request is waiting for the tutor to respond.'
          : status === 'approved'
            ? 'This request is already approved.'
            : status === 'withdrawn'
              ? 'The tutor withdrew this request.'
              : 'This request is not ready for review.'
      return NextResponse.json({ error: message }, { status: 409 })
    }

    const required = await getRequiredFixedHours(admin)
    const stored = await getProposalSlots(admin, id)
    const tutorUserId = await getTutorUserId(admin, proposal.tutor_id)
    const { data: tutor } = await admin.from('tutors').select('tutor_name').eq('tutor_id', proposal.tutor_id).maybeSingle()
    const link = '/availability'

    if (action === 'propose_changes') {
      const parsed = parseSlots(body?.slots)
      if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 })
      const slots = parsed.slots
      if (sameSlots(slots, stored)) {
        return NextResponse.json(
          { error: "You haven't changed any hours. Approve the schedule instead, or edit it first." },
          { status: 400 }
        )
      }
      const problems = readinessProblems(slots, required)
      if (problems.length > 0) return NextResponse.json({ error: problems.join(' '), problems }, { status: 400 })

      const version = proposal.version + 1
      const { data: moved, error } = await admin
        .from('availability_proposals')
        .update({ status: 'changes_proposed', version, admin_note: note, updated_at: new Date().toISOString() })
        .eq('proposal_id', id)
        .eq('status', status)
        .eq('version', proposal.version)
        .select('proposal_id')
      if (error) throw error
      if (!moved?.length) {
        return NextResponse.json({ error: 'Someone else just updated this request. Reload to see it.' }, { status: 409 })
      }
      try {
        await setProposalSlots(admin, id, slots)
      } catch (slotError) {
        // Put the request back so the tutor never sees a half-applied edit
        await admin
          .from('availability_proposals')
          .update({ status, version: proposal.version, admin_note: proposal.admin_note })
          .eq('proposal_id', id)
        throw slotError
      }
      await logEvent(admin, {
        proposal_id: id,
        actor_user_id: user.user_id,
        actor_side: 'admin',
        action: 'changes_proposed',
        from_status: status,
        to_status: 'changes_proposed',
        version,
        note,
        slots,
      })
      await notify(admin, [tutorUserId], {
        type: 'availability_changes_proposed',
        title: 'Changes suggested to your availability',
        message: note
          ? `An administrator edited your weekly schedule: "${note.slice(0, 200)}" Please review and confirm.`
          : 'An administrator edited your weekly schedule. Please review and confirm.',
        link,
      })
      return NextResponse.json({ ok: true, status: 'changes_proposed' })
    }

    // approve
    if (Array.isArray(body?.slots)) {
      const parsed = parseSlots(body.slots)
      if (!parsed.ok || !sameSlots(parsed.slots, stored)) {
        return NextResponse.json(
          { error: 'You have edits that the tutor hasn\'t seen. Send them to the tutor, or discard them to approve.' },
          { status: 400 }
        )
      }
    }
    const problems = readinessProblems(stored, required)
    if (problems.length > 0) {
      return NextResponse.json(
        { error: `This schedule can't be approved yet: ${problems.join(' ')} Edit it and send it to the tutor.` },
        { status: 400 }
      )
    }

    const { error: rpcError } = await admin.rpc('approve_availability_proposal', {
      p_proposal_id: id,
      p_approver: user.user_id,
      p_note: note ?? '',
    })
    if (rpcError) {
      if (rpcError.message?.includes('proposal_bad_status')) {
        return NextResponse.json({ error: 'Someone else just updated this request. Reload to see it.' }, { status: 409 })
      }
      if (rpcError.message?.includes('proposal_empty')) {
        return NextResponse.json({ error: 'This request has no hours.' }, { status: 400 })
      }
      throw rpcError
    }
    await notify(admin, [tutorUserId], {
      type: 'availability_approved',
      title: 'Availability approved',
      message: note
        ? `Your weekly schedule is approved and now live. Note: "${note.slice(0, 200)}"`
        : 'Your weekly schedule is approved and now live.',
      link,
    })
    return NextResponse.json({ ok: true, status: 'approved', tutor_name: tutor?.tutor_name ?? null })
  } catch (error) {
    return serverError('POST /api/admin/availability/[id]', error)
  }
}
