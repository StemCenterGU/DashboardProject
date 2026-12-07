import { NextRequest, NextResponse } from 'next/server'
import { createServerClient, createAdminClient } from '@/lib/supabase-server'
import { requirePermission, authErrorStatus } from '@/lib/auth'
import {
  isUuid,
  readJson,
  removeAvailability,
  serverError,
} from '@/app/api/schedule/_shared'

const MAX_NOTE_LENGTH = 2000

function authFailure(error: unknown, action: string) {
  const status = authErrorStatus(error)
  return NextResponse.json(
    { error: status === 401 ? 'Authentication required' : `You do not have permission to ${action} schedule requests` },
    { status }
  )
}

function cleanText(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  return trimmed ? trimmed.slice(0, MAX_NOTE_LENGTH) : null
}

/**
 * GET /api/admin/schedule-requests/[id]
 * Detailed view of a submitted request, with the tutor's current schedule for comparison
 * Requires: VIEW_SCHEDULE_REQUESTS (admin, project manager)
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    await requirePermission('VIEW_SCHEDULE_REQUESTS')
  } catch (error) {
    return authFailure(error, 'view')
  }

  try {
    const supabase = await createServerClient()
    if (!supabase) {
      return NextResponse.json({ error: 'Database connection failed' }, { status: 500 })
    }

    const { id } = await params
    if (!isUuid(id)) {
      return NextResponse.json({ error: 'Request not found' }, { status: 404 })
    }

    const { data: basicReq, error: basicError } = await supabase
      .from('schedule_change_requests')
      .select('*')
      .eq('request_id', id)
      .neq('status', 'draft')
      .maybeSingle()

    if (basicError) {
      return serverError('Get request details error', basicError, 'Failed to load the request')
    }
    if (!basicReq) {
      return NextResponse.json({ error: 'Request not found' }, { status: 404 })
    }

    const [tutorRes, userRes, slotsRes, scheduleRes] = await Promise.all([
      supabase
        .from('tutors')
        .select('tutor_id, tutor_name, username, role')
        .eq('tutor_id', basicReq.tutor_id)
        .maybeSingle(),
      supabase
        .from('users')
        .select('user_id, email, full_name')
        .eq('user_id', basicReq.submitted_by)
        .maybeSingle(),
      supabase
        .from('schedule_change_slots')
        .select('*')
        .eq('request_id', id),
      supabase
        .from('tutor_availability')
        .select('availability_id, day_of_week, start_time, end_time')
        .eq('tutor_id', basicReq.tutor_id)
        .eq('is_available', true)
        .order('day_of_week')
        .order('start_time'),
    ])

    if (tutorRes.error) console.error('Request details tutor error:', tutorRes.error)
    if (userRes.error) console.error('Request details user error:', userRes.error)
    if (slotsRes.error) {
      return serverError('Request details slots error', slotsRes.error, 'Failed to load the request')
    }

    const slots: any[] = slotsRes.data || []

    // Attach the original slot for modify/delete changes in one query
    const originalIds = [...new Set(slots.map(s => s.original_slot_id).filter(Boolean))]
    if (originalIds.length > 0) {
      const { data: originals, error: originalsError } = await supabase
        .from('tutor_availability')
        .select('availability_id, day_of_week, start_time, end_time, is_available')
        .in('availability_id', originalIds)
      if (originalsError) {
        console.error('Request details original slots error:', originalsError)
      }
      const byId = new Map((originals || []).map((o: any) => [o.availability_id, o]))
      for (const slot of slots) {
        const original = slot.original_slot_id ? byId.get(slot.original_slot_id) : undefined
        if (original) slot.tutor_availability = original
      }
    }

    return NextResponse.json({
      request: {
        ...basicReq,
        tutors: tutorRes.data ?? null,
        users: userRes.data ?? null,
        schedule_change_slots: slots,
      },
      currentSchedule: scheduleRes.data || [],
    })
  } catch (error) {
    return serverError('Get request details error', error, 'Failed to load the request')
  }
}

/**
 * PUT /api/admin/schedule-requests/[id]
 * Approve or reject a pending request.
 * Body: { action: 'approve' | 'reject', rejectionReason?: string, adminNotes?: string }
 * Requires: APPROVE_SCHEDULE_REQUESTS / REJECT_SCHEDULE_REQUESTS (admin, project manager)
 *
 * The status is claimed atomically (pending -> approved/rejected) before any change is
 * applied, so two reviewers (or a double click) can never apply a request twice.
 */
export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const body = await readJson(request)
  const action = body?.action
  if (action !== 'approve' && action !== 'reject') {
    // Still authenticate first so anonymous callers get 401, not 400
    try {
      await requirePermission('VIEW_SCHEDULE_REQUESTS')
    } catch (error) {
      return authFailure(error, 'review')
    }
    return NextResponse.json({ error: 'Invalid action' }, { status: 400 })
  }

  let user
  try {
    user = await requirePermission(action === 'approve' ? 'APPROVE_SCHEDULE_REQUESTS' : 'REJECT_SCHEDULE_REQUESTS')
  } catch (error) {
    return authFailure(error, action)
  }

  try {
    const supabase = await createServerClient()
    if (!supabase) {
      return NextResponse.json({ error: 'Database connection failed' }, { status: 500 })
    }

    const { id } = await params
    if (!isUuid(id)) {
      return NextResponse.json({ error: 'Request not found' }, { status: 404 })
    }

    const adminNotes = cleanText(body?.adminNotes)
    const rejectionReason = cleanText(body?.rejectionReason)
    if (action === 'reject' && !rejectionReason) {
      return NextResponse.json({ error: 'A rejection reason is required' }, { status: 400 })
    }

    const { data: req, error: fetchError } = await supabase
      .from('schedule_change_requests')
      .select('request_id, tutor_id, submitted_by, status')
      .eq('request_id', id)
      .maybeSingle()

    if (fetchError) {
      return serverError('Review request fetch error', fetchError, 'Failed to load the request')
    }
    if (!req || req.status === 'draft') {
      return NextResponse.json({ error: 'Request not found' }, { status: 404 })
    }
    if (req.status !== 'pending') {
      return NextResponse.json(
        { error: `This request was already ${req.status}.`, status: req.status },
        { status: 409 }
      )
    }

    const { data: changes, error: changesError } = await supabase
      .from('schedule_change_slots')
      .select('change_slot_id, action, day_of_week, start_time, end_time, original_slot_id')
      .eq('request_id', id)
    if (changesError) {
      return serverError('Review request slots error', changesError, 'Failed to load the request')
    }

    const now = new Date().toISOString()

    // Before claiming an approval, make sure every modify still has its slot
    let originals = new Map<string, any>()
    if (action === 'approve') {
      const originalIds = [...new Set((changes || []).map((c: any) => c.original_slot_id).filter(Boolean))]
      if (originalIds.length > 0) {
        const { data: rows, error: origError } = await supabase
          .from('tutor_availability')
          .select('availability_id, tutor_id, is_available')
          .in('availability_id', originalIds)
        if (origError) {
          return serverError('Review request originals error', origError, 'Failed to load the request')
        }
        originals = new Map((rows || []).map((r: any) => [r.availability_id, r]))
      }
      const staleModify = (changes || []).find((c: any) => {
        if (c.action !== 'modify') return false
        const o = c.original_slot_id ? originals.get(c.original_slot_id) : undefined
        return !o || o.tutor_id !== req.tutor_id || !o.is_available
      })
      if (staleModify) {
        return NextResponse.json(
          {
            error: 'A slot this request modifies no longer exists. Reject the request and ask the tutor to submit a new one.',
          },
          { status: 409 }
        )
      }
    }

    // Atomically claim the request
    const { data: claimed, error: claimError } = await supabase
      .from('schedule_change_requests')
      .update({
        status: action === 'approve' ? 'approved' : 'rejected',
        reviewed_at: now,
        reviewed_by: user.user_id,
        admin_notes: adminNotes,
        ...(action === 'reject' ? { rejection_reason: rejectionReason } : {}),
      })
      .eq('request_id', id)
      .eq('status', 'pending')
      .select('request_id')

    if (claimError) {
      return serverError('Review request claim error', claimError, `Failed to ${action} the request`)
    }
    if (!claimed || claimed.length === 0) {
      return NextResponse.json(
        { error: 'This request was already reviewed by someone else.' },
        { status: 409 }
      )
    }

    const failures: string[] = []
    let applied = 0

    if (action === 'approve') {
      const ordered = [...(changes || [])].sort((a: any, b: any) => {
        // deletes, then modifies, then adds: frees time before new slots are placed
        const rank: Record<string, number> = { delete: 0, modify: 1, add: 2 }
        return (rank[a.action] ?? 3) - (rank[b.action] ?? 3)
      })

      for (const change of ordered) {
        try {
          if (change.action === 'delete') {
            const o = change.original_slot_id ? originals.get(change.original_slot_id) : undefined
            // Already gone (or not this tutor's slot): nothing to remove
            if (!o || o.tutor_id !== req.tutor_id || !o.is_available) {
              applied++
              continue
            }
            await removeAvailability(supabase, [change.original_slot_id])
            applied++
          } else if (change.action === 'modify') {
            const { error } = await supabase
              .from('tutor_availability')
              .update({
                day_of_week: change.day_of_week,
                start_time: change.start_time,
                end_time: change.end_time,
                approved_at: now,
                approved_by: user.user_id,
                updated_at: now,
              })
              .eq('availability_id', change.original_slot_id)
              .eq('tutor_id', req.tutor_id)
            if (error) throw error
            applied++
          } else if (change.action === 'add') {
            // Skip exact duplicates of a slot the tutor already has
            const { data: dup, error: dupError } = await supabase
              .from('tutor_availability')
              .select('availability_id')
              .eq('tutor_id', req.tutor_id)
              .eq('day_of_week', change.day_of_week)
              .eq('start_time', change.start_time)
              .eq('end_time', change.end_time)
              .eq('is_available', true)
              .limit(1)
            if (dupError) throw dupError
            if (!dup || dup.length === 0) {
              const { error } = await supabase.from('tutor_availability').insert({
                tutor_id: req.tutor_id,
                day_of_week: change.day_of_week,
                start_time: change.start_time,
                end_time: change.end_time,
                is_available: true,
                approved_at: now,
                approved_by: user.user_id,
              })
              if (error && error.code !== '23505') throw error
            }
            applied++
          }
        } catch (error) {
          console.error(`Apply change ${change.change_slot_id} failed:`, error)
          failures.push(change.change_slot_id)
        }
      }

      // Nothing could be applied: put the request back so it can be retried
      if (failures.length > 0 && applied === 0) {
        await supabase
          .from('schedule_change_requests')
          .update({ status: 'pending', reviewed_at: null, reviewed_by: null })
          .eq('request_id', id)
        return NextResponse.json(
          { error: 'None of the changes could be applied. The request is still pending; please try again.' },
          { status: 500 }
        )
      }
    }

    // Notify the tutor. Admin client so this works once RLS limits notification writes.
    // A notification failure must not fail the review.
    try {
      const notifyClient = createAdminClient() ?? supabase
      const { error: notifyError } = await notifyClient.from('notifications').insert(
        action === 'approve'
          ? {
              user_id: req.submitted_by,
              type: 'schedule_approved',
              title: 'Schedule Change Approved',
              message: 'Your schedule change request has been approved. Your new schedule is now live.',
              link: '/tutor-schedules',
              related_request_id: id,
            }
          : {
              user_id: req.submitted_by,
              type: 'schedule_rejected',
              title: 'Schedule Change Request Rejected',
              message: `Your schedule change request has been rejected. Reason: ${rejectionReason}`,
              link: '/tutor-schedules',
              related_request_id: id,
            }
      )
      if (notifyError) console.error('Review notification error:', notifyError)
    } catch (notifyError) {
      console.error('Review notification error:', notifyError)
    }

    if (action === 'reject') {
      return NextResponse.json({ success: true, action: 'rejected', message: 'Request rejected successfully' })
    }

    return NextResponse.json({
      success: true,
      action: 'approved',
      message: failures.length > 0
        ? `Request approved, but ${failures.length} of ${(changes || []).length} change(s) could not be applied. Check the tutor's schedule.`
        : 'Request approved and schedule updated',
      changesApplied: applied,
      changesFailed: failures.length,
    })
  } catch (error) {
    return serverError('Review request error', error, 'Failed to review the request')
  }
}
