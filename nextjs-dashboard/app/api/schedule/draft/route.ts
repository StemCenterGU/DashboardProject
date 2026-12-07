import { NextRequest, NextResponse } from 'next/server'
import { createServerClient } from '@/lib/supabase-server'
import { requirePermission, authErrorStatus } from '@/lib/auth'
import { getOwnTutorIds, isUuid, readJson, serverError, validateSlotTimes } from '../_shared'

/** Most changes a single request may hold */
const MAX_DRAFT_CHANGES = 200
const ACTIONS = ['add', 'modify', 'delete'] as const
type Action = typeof ACTIONS[number]

function authFailure(error: unknown) {
  const status = authErrorStatus(error)
  return NextResponse.json(
    { error: status === 401 ? 'Authentication required' : 'You do not have permission to request schedule changes' },
    { status }
  )
}

/** The tutor row a draft belongs to: the caller's first linked tutor profile */
async function resolveTutorId(user: Parameters<typeof getOwnTutorIds>[0]): Promise<string | null> {
  const ids = await getOwnTutorIds(user)
  return ids[0] ?? null
}

/**
 * GET /api/schedule/draft
 * The caller's current draft or pending request, plus their most recently reviewed
 * request (so the UI can tell them it was approved or rejected).
 */
export async function GET() {
  let user
  try {
    user = await requirePermission('CREATE_SCHEDULE_DRAFT')
  } catch (error) {
    return authFailure(error)
  }

  try {
    const supabase = await createServerClient()
    if (!supabase) {
      return NextResponse.json({ error: 'Database connection failed' }, { status: 500 })
    }

    const tutorId = await resolveTutorId(user)
    if (!tutorId) {
      return NextResponse.json({
        request: null,
        latestReviewed: null,
        hasDraft: false,
        hasPending: false,
        noTutorProfile: true,
      })
    }

    const { data: active, error } = await supabase
      .from('schedule_change_requests')
      .select('*, schedule_change_slots(*)')
      .eq('tutor_id', tutorId)
      .in('status', ['draft', 'pending'])
      // pending first: a pending request blocks editing, so it is what the tutor must see
      .order('status', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(1)

    if (error) {
      return serverError('Get draft error', error, 'Failed to load your schedule request')
    }

    const { data: reviewed } = await supabase
      .from('schedule_change_requests')
      .select('request_id, status, reviewed_at, admin_notes, rejection_reason, schedule_change_slots(change_slot_id)')
      .eq('tutor_id', tutorId)
      .in('status', ['approved', 'rejected'])
      .order('reviewed_at', { ascending: false, nullsFirst: false })
      .limit(1)

    const request = active?.[0] ?? null

    return NextResponse.json({
      request,
      latestReviewed: reviewed?.[0] ?? null,
      hasDraft: request?.status === 'draft',
      hasPending: request?.status === 'pending',
    })
  } catch (error) {
    return serverError('Get draft error', error, 'Failed to load your schedule request')
  }
}

/**
 * POST /api/schedule/draft
 * Create or replace the caller's draft.
 * Body: { slots: Array<{ action: 'add'|'modify'|'delete', day_of_week?, start_time?, end_time?, original_slot_id? }> }
 * modify/delete must reference one of the caller's own current slots.
 */
export async function POST(request: NextRequest) {
  let user
  try {
    user = await requirePermission('CREATE_SCHEDULE_DRAFT')
  } catch (error) {
    return authFailure(error)
  }

  try {
    const supabase = await createServerClient()
    if (!supabase) {
      return NextResponse.json({ error: 'Database connection failed' }, { status: 500 })
    }

    const tutorId = await resolveTutorId(user)
    if (!tutorId) {
      return NextResponse.json({ error: 'No tutor profile is linked to your account' }, { status: 404 })
    }

    const body = await readJson(request)
    const slots = body?.slots
    if (!Array.isArray(slots)) {
      return NextResponse.json({ error: 'Invalid slots data' }, { status: 400 })
    }
    if (slots.length > MAX_DRAFT_CHANGES) {
      return NextResponse.json(
        { error: `A request can contain at most ${MAX_DRAFT_CHANGES} changes` },
        { status: 400 }
      )
    }

    // Load the tutor's current slots once to validate modify/delete references
    const referencedIds = slots
      .map((s: any) => s?.original_slot_id)
      .filter((id: unknown) => id !== undefined && id !== null)
    if (referencedIds.some((id: unknown) => !isUuid(id))) {
      return NextResponse.json({ error: 'Invalid original_slot_id' }, { status: 400 })
    }

    const ownSlots = new Map<string, { day_of_week: number; start_time: string; end_time: string }>()
    if (referencedIds.length > 0) {
      const { data: existing, error: existingError } = await supabase
        .from('tutor_availability')
        .select('availability_id, day_of_week, start_time, end_time')
        .eq('tutor_id', tutorId)
        .eq('is_available', true)
        .in('availability_id', [...new Set(referencedIds as string[])])
      if (existingError) {
        return serverError('Save draft slot lookup error', existingError, 'Failed to save draft')
      }
      for (const row of existing || []) ownSlots.set(row.availability_id, row)
    }

    const rows: Array<{
      action: Action
      day_of_week: number
      start_time: string
      end_time: string
      original_slot_id: string | null
    }> = []
    const seenOriginals = new Set<string>()

    for (let i = 0; i < slots.length; i++) {
      const change = slots[i]
      const label = `Change ${i + 1}`
      if (!change || typeof change !== 'object' || !ACTIONS.includes(change.action)) {
        return NextResponse.json({ error: `${label}: action must be add, modify or delete` }, { status: 400 })
      }
      const action = change.action as Action

      if (action === 'add') {
        const v = validateSlotTimes(change)
        if (!v.ok) return NextResponse.json({ error: `${label}: ${v.error}` }, { status: 400 })
        rows.push({ action, ...v.value, original_slot_id: null })
        continue
      }

      const originalId = change.original_slot_id
      const original = isUuid(originalId) ? ownSlots.get(originalId) : undefined
      if (!original) {
        return NextResponse.json(
          { error: `${label}: the slot to ${action} was not found in your schedule` },
          { status: 400 }
        )
      }
      if (seenOriginals.has(originalId)) {
        return NextResponse.json(
          { error: `${label}: the same slot is changed more than once` },
          { status: 400 }
        )
      }
      seenOriginals.add(originalId)

      if (action === 'delete') {
        // The table requires times on every change; record the slot being removed
        rows.push({
          action,
          day_of_week: original.day_of_week,
          start_time: original.start_time,
          end_time: original.end_time,
          original_slot_id: originalId,
        })
      } else {
        const v = validateSlotTimes({
          day_of_week: change.day_of_week ?? original.day_of_week,
          start_time: change.start_time ?? original.start_time,
          end_time: change.end_time ?? original.end_time,
        })
        if (!v.ok) return NextResponse.json({ error: `${label}: ${v.error}` }, { status: 400 })
        rows.push({ action, ...v.value, original_slot_id: originalId })
      }
    }

    // A pending request blocks new drafts
    const { data: pending, error: pendingError } = await supabase
      .from('schedule_change_requests')
      .select('request_id')
      .eq('tutor_id', tutorId)
      .eq('status', 'pending')
      .limit(1)
    if (pendingError) {
      return serverError('Save draft pending lookup error', pendingError, 'Failed to save draft')
    }
    if (pending && pending.length > 0) {
      return NextResponse.json(
        { error: 'You already have a pending request. Please wait for admin review.' },
        { status: 409 }
      )
    }

    const { data: drafts, error: draftLookupError } = await supabase
      .from('schedule_change_requests')
      .select('request_id')
      .eq('tutor_id', tutorId)
      .eq('status', 'draft')
      .order('created_at', { ascending: false })
      .limit(1)
    if (draftLookupError) {
      return serverError('Save draft lookup error', draftLookupError, 'Failed to save draft')
    }

    let requestId: string

    if (drafts && drafts.length > 0) {
      requestId = drafts[0].request_id
      const { error: clearError } = await supabase
        .from('schedule_change_slots')
        .delete()
        .eq('request_id', requestId)
      if (clearError) {
        return serverError('Save draft clear error', clearError, 'Failed to save draft')
      }
      // Touch updated_at so the draft reflects the latest save
      await supabase
        .from('schedule_change_requests')
        .update({ updated_at: new Date().toISOString() })
        .eq('request_id', requestId)
    } else {
      const { data: created, error: createError } = await supabase
        .from('schedule_change_requests')
        .insert({ tutor_id: tutorId, submitted_by: user.user_id, status: 'draft' })
        .select('request_id')
        .single()
      if (createError || !created) {
        return serverError('Save draft create error', createError, 'Failed to save draft')
      }
      requestId = created.request_id
    }

    if (rows.length > 0) {
      const { error: insertError } = await supabase
        .from('schedule_change_slots')
        .insert(rows.map(r => ({ ...r, request_id: requestId })))
      if (insertError) {
        return serverError('Save draft insert error', insertError, 'Failed to save draft changes')
      }
    }

    const { data: saved } = await supabase
      .from('schedule_change_requests')
      .select('*, schedule_change_slots(*)')
      .eq('request_id', requestId)
      .maybeSingle()

    return NextResponse.json({
      success: true,
      requestId,
      request: saved ?? null,
      message: 'Draft saved successfully',
    })
  } catch (error) {
    return serverError('Save draft error', error, 'Failed to save draft')
  }
}

/**
 * DELETE /api/schedule/draft
 * Discard the caller's draft (pending requests are not affected)
 */
export async function DELETE() {
  let user
  try {
    user = await requirePermission('CREATE_SCHEDULE_DRAFT')
  } catch (error) {
    return authFailure(error)
  }

  try {
    const supabase = await createServerClient()
    if (!supabase) {
      return NextResponse.json({ error: 'Database connection failed' }, { status: 500 })
    }

    const tutorId = await resolveTutorId(user)
    if (!tutorId) {
      // Nothing to discard
      return NextResponse.json({ success: true, message: 'Draft discarded' })
    }

    // Cascade deletes the draft's slots
    const { error } = await supabase
      .from('schedule_change_requests')
      .delete()
      .eq('tutor_id', tutorId)
      .eq('status', 'draft')

    if (error) {
      return serverError('Delete draft error', error, 'Failed to discard draft')
    }

    return NextResponse.json({ success: true, message: 'Draft discarded' })
  } catch (error) {
    return serverError('Delete draft error', error, 'Failed to discard draft')
  }
}
