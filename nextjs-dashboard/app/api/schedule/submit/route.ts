import { NextResponse } from 'next/server'
import { createServerClient, createAdminClient } from '@/lib/supabase-server'
import { FULL_ACCESS_ROLES } from '@/lib/roles'
import { requirePermission, authErrorStatus } from '@/lib/auth'
import { getOwnTutorIds, serverError } from '../_shared'

/**
 * POST /api/schedule/submit
 * Submit the caller's saved draft for admin approval
 */
export async function POST() {
  let user
  try {
    user = await requirePermission('SUBMIT_SCHEDULE_CHANGES')
  } catch (error) {
    const status = authErrorStatus(error)
    return NextResponse.json(
      { error: status === 401 ? 'Authentication required' : 'You do not have permission to submit schedule changes' },
      { status }
    )
  }

  try {
    const supabase = await createServerClient()
    if (!supabase) {
      return NextResponse.json({ error: 'Database connection failed' }, { status: 500 })
    }

    const tutorId = (await getOwnTutorIds(user))[0]
    if (!tutorId) {
      return NextResponse.json({ error: 'No tutor profile is linked to your account' }, { status: 404 })
    }

    const { data: pending, error: pendingError } = await supabase
      .from('schedule_change_requests')
      .select('request_id')
      .eq('tutor_id', tutorId)
      .eq('status', 'pending')
      .limit(1)
    if (pendingError) {
      return serverError('Submit pending lookup error', pendingError, 'Failed to submit request')
    }
    if (pending && pending.length > 0) {
      return NextResponse.json(
        {
          error: 'You already have a pending request. Please wait for admin review.',
          requestId: pending[0].request_id,
        },
        { status: 409 }
      )
    }

    const { data: drafts, error: draftError } = await supabase
      .from('schedule_change_requests')
      .select('request_id')
      .eq('tutor_id', tutorId)
      .eq('status', 'draft')
      .order('created_at', { ascending: false })
      .limit(1)
    if (draftError) {
      return serverError('Submit draft lookup error', draftError, 'Failed to submit request')
    }
    const draft = drafts?.[0]
    if (!draft) {
      return NextResponse.json(
        { error: 'No draft found. Please save your changes first.' },
        { status: 404 }
      )
    }

    const { count: slotsCount, error: countError } = await supabase
      .from('schedule_change_slots')
      .select('*', { count: 'exact', head: true })
      .eq('request_id', draft.request_id)
    if (countError) {
      return serverError('Submit count error', countError, 'Failed to submit request')
    }
    if (!slotsCount) {
      return NextResponse.json(
        { error: 'Draft has no changes. Please add some schedule changes first.' },
        { status: 400 }
      )
    }

    // Only flip a row that is still a draft (guards against a double submit)
    const { data: updated, error: updateError } = await supabase
      .from('schedule_change_requests')
      .update({ status: 'pending', submitted_at: new Date().toISOString() })
      .eq('request_id', draft.request_id)
      .eq('status', 'draft')
      .select('request_id')

    if (updateError) {
      // Unique index idx_one_pending_per_tutor: another submit won the race
      if (updateError.code === '23505') {
        return NextResponse.json(
          { error: 'You already have a pending request. Please wait for admin review.' },
          { status: 409 }
        )
      }
      return serverError('Submit update error', updateError, 'Failed to submit request')
    }
    if (!updated || updated.length === 0) {
      return NextResponse.json({ error: 'This draft was already submitted.' }, { status: 409 })
    }

    // Notify approvers. Admin client: tutors cannot read other users or write their
    // notifications under RLS. A notification failure must not undo the submit.
    try {
      const adminClient = createAdminClient() ?? supabase
      const [{ data: admins }, { data: tutor }] = await Promise.all([
        adminClient.from('users').select('user_id').in('role', FULL_ACCESS_ROLES),
        adminClient.from('tutors').select('tutor_name').eq('tutor_id', tutorId).maybeSingle(),
      ])

      if (admins && admins.length > 0) {
        const tutorName = tutor?.tutor_name || user.full_name || user.email
        const { error: notifyError } = await adminClient.from('notifications').insert(
          admins.map((admin: { user_id: string }) => ({
            user_id: admin.user_id,
            type: 'schedule_submitted',
            title: 'New Schedule Change Request',
            message: `${tutorName} has submitted a schedule change request with ${slotsCount} change(s).`,
            link: `/admin/schedule-requests/${draft.request_id}`,
            related_request_id: draft.request_id,
          }))
        )
        if (notifyError) console.error('Submit notification error:', notifyError)
      }
    } catch (notifyError) {
      console.error('Submit notification error:', notifyError)
    }

    return NextResponse.json({
      success: true,
      requestId: draft.request_id,
      message: 'Schedule change request submitted successfully',
      changeCount: slotsCount,
    })
  } catch (error) {
    return serverError('Submit request error', error, 'Failed to submit request')
  }
}
