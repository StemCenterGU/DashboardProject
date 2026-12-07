/**
 * The signed-in tutor's availability and approval workflow.
 *
 * GET  → live hours, the proposal in progress (with history), required fixed hours
 * POST → { action: 'save' | 'submit' | 'confirm' | 'withdraw', slots?, note? }
 */
import { NextResponse } from 'next/server'
import { readJson, serverError } from '@/app/api/schedule/_shared'
import { cleanNote, resolveTutor } from '../_tutor'
import {
  getActiveProposal,
  getLiveHours,
  getProposalEvents,
  getProposalSlots,
  getRequiredFixedHours,
  getReviewerIds,
  logEvent,
  notify,
  setProposalSlots,
} from '@/lib/availability-server'
import {
  canTakeAction,
  parseSlots,
  readinessProblems,
  sameSlots,
  type HourSlot,
  type ProposalStatus,
  type TutorAction,
} from '@/lib/availability'

export const dynamic = 'force-dynamic'

const TUTOR_ACTIONS: TutorAction[] = ['save', 'submit', 'confirm', 'withdraw']

export async function GET() {
  const ctx = await resolveTutor()
  if (ctx instanceof NextResponse) return ctx
  const { admin, tutor } = ctx
  try {
    const [required, live, proposal, lastApproved] = await Promise.all([
      getRequiredFixedHours(admin),
      getLiveHours(admin, tutor.tutor_id),
      getActiveProposal(admin, tutor.tutor_id),
      admin
        .from('availability_proposals')
        .select('proposal_id, approved_at, admin_note')
        .eq('tutor_id', tutor.tutor_id)
        .eq('status', 'approved')
        .order('approved_at', { ascending: false })
        .limit(1)
        .maybeSingle()
        .then((r) => r.data),
    ])
    let proposalOut = null
    if (proposal) {
      const [slots, events] = await Promise.all([
        getProposalSlots(admin, proposal.proposal_id),
        getProposalEvents(admin, proposal.proposal_id),
      ])
      proposalOut = { ...proposal, slots, events }
    }
    return NextResponse.json({
      tutor,
      required_fixed_hours: required,
      live,
      proposal: proposalOut,
      last_approved: lastApproved ?? null,
    })
  } catch (error) {
    return serverError('GET /api/availability/me', error)
  }
}

export async function POST(request: Request) {
  const ctx = await resolveTutor()
  if (ctx instanceof NextResponse) return ctx
  const { admin, tutor, user } = ctx

  const body = await readJson(request)
  const action = body?.action as TutorAction
  if (!TUTOR_ACTIONS.includes(action)) {
    return NextResponse.json({ error: 'Unknown action.' }, { status: 400 })
  }
  const note = cleanNote(body?.note)

  try {
    const required = await getRequiredFixedHours(admin)
    let proposal = await getActiveProposal(admin, tutor.tutor_id)

    // ---- save / submit: need the tutor's hours ----
    let slots: HourSlot[] = []
    if (action === 'save' || action === 'submit') {
      const parsed = parseSlots(body?.slots)
      if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 })
      slots = parsed.slots
    }

    if (!proposal) {
      if (action !== 'save' && action !== 'submit') {
        return NextResponse.json({ error: 'There is no availability request in progress.' }, { status: 409 })
      }
      const { data: created, error } = await admin
        .from('availability_proposals')
        .insert({ tutor_id: tutor.tutor_id, status: 'draft', version: 1, created_by: user.user_id })
        .select('proposal_id, tutor_id, status, version, tutor_note, admin_note, submitted_at, approved_at, created_at, updated_at')
        .single()
      if (error) {
        // Unique index: another tab created one at the same moment
        if (error.code === '23505') {
          return NextResponse.json({ error: 'This changed in another window. Reload and try again.' }, { status: 409 })
        }
        throw error
      }
      proposal = created
      await logEvent(admin, {
        proposal_id: created.proposal_id,
        actor_user_id: user.user_id,
        actor_side: 'tutor',
        action: 'created',
        from_status: null,
        to_status: 'draft',
        version: 1,
        slots: [],
      })
    }
    const current = proposal!
    const status = current.status as ProposalStatus

    // A submit of the admin's version unchanged is really a confirmation
    let effective: TutorAction = action
    if (action === 'submit' && status === 'changes_proposed') {
      const adminVersion = await getProposalSlots(admin, current.proposal_id)
      if (sameSlots(adminVersion, slots)) effective = 'confirm'
    }

    if (!canTakeAction(effective, status)) {
      const message =
        status === 'submitted' || status === 'tutor_confirmed'
          ? 'Your availability is with an administrator. Withdraw it first if you need to change it.'
          : 'This action is not available right now.'
      return NextResponse.json({ error: message }, { status: 409 })
    }

    const now = new Date().toISOString()

    // Moves the proposal on only if nobody changed it meanwhile
    const transition = async (patch: Record<string, unknown>) => {
      const { data, error } = await admin
        .from('availability_proposals')
        .update({ ...patch, updated_at: now })
        .eq('proposal_id', current.proposal_id)
        .eq('status', status)
        .eq('version', current.version)
        .select('proposal_id')
      if (error) throw error
      return (data ?? []).length > 0
    }
    const conflict = () =>
      NextResponse.json({ error: 'This changed in another window. Reload and try again.' }, { status: 409 })

    const reviewers = await getReviewerIds(admin)
    const link = `/admin/availability/${current.proposal_id}`

    if (effective === 'save') {
      if (!(await transition({ tutor_note: note }))) return conflict()
      await setProposalSlots(admin, current.proposal_id, slots)
      return NextResponse.json({ ok: true, status })
    }

    if (effective === 'submit') {
      const problems = readinessProblems(slots, required)
      if (problems.length > 0) return NextResponse.json({ error: problems.join(' '), problems }, { status: 400 })
      const version = status === 'changes_proposed' ? current.version + 1 : current.version
      if (!(await transition({ status: 'submitted', version, tutor_note: note, submitted_at: now }))) return conflict()
      await setProposalSlots(admin, current.proposal_id, slots)
      await logEvent(admin, {
        proposal_id: current.proposal_id,
        actor_user_id: user.user_id,
        actor_side: 'tutor',
        action: 'submitted',
        from_status: status,
        to_status: 'submitted',
        version,
        note,
        slots,
      })
      const resubmit = status === 'changes_proposed'
      await notify(admin, reviewers, {
        type: 'availability_submitted',
        title: resubmit ? 'Availability resubmitted' : 'New availability to review',
        message: resubmit
          ? `${tutor.tutor_name} edited your suggested schedule and sent it back for review.`
          : `${tutor.tutor_name} sent their weekly availability for review.`,
        link,
      }, user.user_id)
      return NextResponse.json({ ok: true, status: 'submitted' })
    }

    if (effective === 'confirm') {
      const adminSlots = await getProposalSlots(admin, current.proposal_id)
      const problems = readinessProblems(adminSlots, required)
      if (problems.length > 0) {
        return NextResponse.json(
          { error: `This schedule can't be confirmed yet: ${problems.join(' ')} Edit it and send it back instead.` },
          { status: 400 }
        )
      }
      if (!(await transition({ status: 'tutor_confirmed', tutor_note: note ?? current.tutor_note }))) return conflict()
      await logEvent(admin, {
        proposal_id: current.proposal_id,
        actor_user_id: user.user_id,
        actor_side: 'tutor',
        action: 'confirmed',
        from_status: status,
        to_status: 'tutor_confirmed',
        version: current.version,
        note,
        slots: adminSlots,
      })
      await notify(admin, reviewers, {
        type: 'availability_confirmed',
        title: 'Ready for final approval',
        message: `${tutor.tutor_name} accepted the suggested schedule. It needs your final approval.`,
        link,
      }, user.user_id)
      return NextResponse.json({ ok: true, status: 'tutor_confirmed' })
    }

    // withdraw
    if (!(await transition({ status: 'withdrawn' }))) return conflict()
    const lastSlots = await getProposalSlots(admin, current.proposal_id)
    await logEvent(admin, {
      proposal_id: current.proposal_id,
      actor_user_id: user.user_id,
      actor_side: 'tutor',
      action: 'withdrawn',
      from_status: status,
      to_status: 'withdrawn',
      version: current.version,
      note,
      slots: lastSlots,
    })
    if (status !== 'draft') {
      await notify(admin, reviewers, {
        type: 'availability_withdrawn',
        title: 'Availability request withdrawn',
        message: `${tutor.tutor_name} withdrew their availability request.`,
        link: '/admin/availability',
      }, user.user_id)
    }
    return NextResponse.json({ ok: true, status: 'withdrawn' })
  } catch (error) {
    return serverError('POST /api/availability/me', error)
  }
}
