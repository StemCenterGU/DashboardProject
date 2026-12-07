import { NextRequest, NextResponse } from 'next/server'
import { createServerClient } from '@/lib/supabase-server'
import { requirePermission, authErrorStatus } from '@/lib/auth'
import { serverError } from '@/app/api/schedule/_shared'

const STATUS_FILTERS = ['pending', 'approved', 'rejected', 'all'] as const

/**
 * GET /api/admin/schedule-requests
 * List submitted schedule change requests (drafts are private to the tutor and never listed)
 * Query params: status (pending|approved|rejected|all, default pending), search (tutor name), limit, offset
 * Requires: VIEW_SCHEDULE_REQUESTS (admin, project manager)
 */
export async function GET(request: NextRequest) {
  try {
    await requirePermission('VIEW_SCHEDULE_REQUESTS')
  } catch (error) {
    const status = authErrorStatus(error)
    return NextResponse.json(
      { error: status === 401 ? 'Authentication required' : 'You do not have permission to view schedule requests' },
      { status }
    )
  }

  try {
    const supabase = await createServerClient()
    if (!supabase) {
      return NextResponse.json({ error: 'Database connection failed' }, { status: 500 })
    }

    const { searchParams } = new URL(request.url)
    const statusParam = searchParams.get('status') || 'pending'
    if (!(STATUS_FILTERS as readonly string[]).includes(statusParam)) {
      return NextResponse.json({ error: 'Invalid status filter' }, { status: 400 })
    }
    const searchQuery = (searchParams.get('search') || '').trim().slice(0, 100)
    const limitRaw = parseInt(searchParams.get('limit') || '50', 10)
    const offsetRaw = parseInt(searchParams.get('offset') || '0', 10)
    const limit = Number.isFinite(limitRaw) ? Math.min(Math.max(limitRaw, 1), 200) : 50
    const offset = Number.isFinite(offsetRaw) ? Math.max(offsetRaw, 0) : 0

    let query = supabase
      .from('schedule_change_requests')
      .select(`
        request_id,
        tutor_id,
        submitted_by,
        status,
        submitted_at,
        reviewed_at,
        reviewed_by,
        admin_notes,
        rejection_reason,
        created_at,
        updated_at,
        tutors!schedule_change_requests_tutor_id_fkey (
          tutor_id,
          tutor_name,
          username,
          role
        ),
        users!schedule_change_requests_submitted_by_fkey (
          email,
          full_name
        ),
        schedule_change_slots (
          change_slot_id,
          action
        )
      `, { count: 'exact' })

    if (statusParam === 'all') {
      query = query.neq('status', 'draft')
    } else {
      query = query.eq('status', statusParam)
    }

    if (searchQuery) {
      // Escape LIKE wildcards so the search is literal
      const pattern = `%${searchQuery.replace(/[\\%_]/g, (c) => `\\${c}`)}%`
      const { data: tutors, error: tutorError } = await supabase
        .from('tutors')
        .select('tutor_id')
        .ilike('tutor_name', pattern)

      if (tutorError) {
        return serverError('Schedule requests tutor search error', tutorError, 'Failed to search requests')
      }
      if (!tutors || tutors.length === 0) {
        return NextResponse.json({ requests: [], total: 0, limit, offset })
      }
      query = query.in('tutor_id', tutors.map((t: { tutor_id: string }) => t.tutor_id))
    }

    const { data: requests, error, count } = await query
      .order('submitted_at', { ascending: false, nullsFirst: false })
      .order('created_at', { ascending: false })
      .range(offset, offset + limit - 1)

    if (error) {
      return serverError('Get schedule requests error', error, 'Failed to load schedule requests')
    }

    const requestsWithCounts = (requests || []).map((req: any) => {
      const slots: Array<{ action: string }> = req.schedule_change_slots || []
      return {
        ...req,
        changeCount: slots.length,
        addCount: slots.filter(s => s.action === 'add').length,
        deleteCount: slots.filter(s => s.action === 'delete').length,
        modifyCount: slots.filter(s => s.action === 'modify').length,
      }
    })

    return NextResponse.json({
      requests: requestsWithCounts,
      total: count || 0,
      limit,
      offset,
    })
  } catch (error) {
    return serverError('Get schedule requests error', error, 'Failed to load schedule requests')
  }
}
