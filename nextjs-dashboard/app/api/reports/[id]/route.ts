import { NextRequest, NextResponse } from 'next/server'
import { requireAuth, getUserTutorIds, type User } from '@/lib/auth'
import { ownsReport } from '@/lib/appointment-access'
import { createAdminClient, createServerClient } from '@/lib/supabase-server'
import { hasPermission } from '@/lib/roles'
import { ReportInputError, UUID_RE, normalizeReportInput } from '../report-input'

// Access is decided in this file (not by RLS), so the service client is used when available
async function getDb() {
  return createAdminClient() ?? (await createServerClient())
}

// GET /api/reports/[id] - Get a single report by ID
// Response includes can_edit / can_delete for the current user
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  let user: User
  try {
    user = await requireAuth()
  } catch {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  if (!hasPermission(user.role, 'VIEW_OWN_REPORTS')) {
    return NextResponse.json({ error: 'Insufficient permissions' }, { status: 403 })
  }

  try {
    const { id } = await params
    if (!UUID_RE.test(id)) {
      return NextResponse.json({ error: 'Report not found' }, { status: 404 })
    }

    const supabase = await getDb()
    if (!supabase) {
      return NextResponse.json({ error: 'Database connection failed' }, { status: 503 })
    }

    const { data: report, error } = await supabase
      .from('client_reports')
      .select(`
        *,
        staff:tutors!staff_resource_id(tutor_id, tutor_name, username),
        creator:users!created_by(user_id, email),
        updater:users!updated_by(user_id, email)
      `)
      .eq('report_id', id)
      .maybeSingle()

    if (error) {
      console.error('Error fetching report:', error)
      return NextResponse.json({ error: 'Failed to load report' }, { status: 500 })
    }
    if (!report) {
      return NextResponse.json({ error: 'Report not found' }, { status: 404 })
    }

    const owns = ownsReport(user, await getUserTutorIds(user), report)
    if (!hasPermission(user.role, 'VIEW_ALL_REPORTS') && !owns) {
      return NextResponse.json({ error: 'Report not found' }, { status: 404 })
    }

    return NextResponse.json({
      report,
      can_edit:
        hasPermission(user.role, 'EDIT_CLIENT_REPORT') &&
        (owns || hasPermission(user.role, 'EDIT_ALL_APPOINTMENTS')),
      can_delete: hasPermission(user.role, 'DELETE_CLIENT_REPORT'),
    })
  } catch (error) {
    console.error('GET report error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

// PUT /api/reports/[id] - Update a report (own reports; full access edits any)
export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  let user: User
  try {
    user = await requireAuth()
  } catch {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  if (!hasPermission(user.role, 'EDIT_CLIENT_REPORT')) {
    return NextResponse.json({ error: 'Insufficient permissions' }, { status: 403 })
  }

  try {
    const { id } = await params
    if (!UUID_RE.test(id)) {
      return NextResponse.json({ error: 'Report not found' }, { status: 404 })
    }

    const supabase = await getDb()
    if (!supabase) {
      return NextResponse.json({ error: 'Database connection failed' }, { status: 503 })
    }

    const body = await request.json().catch(() => null)
    const updateData = normalizeReportInput(body, 'update')

    const { data: existing, error: existingError } = await supabase
      .from('client_reports')
      .select('staff_resource_id, created_by')
      .eq('report_id', id)
      .maybeSingle()
    if (existingError) {
      return NextResponse.json({ error: 'Failed to load report' }, { status: 500 })
    }
    if (!existing) {
      return NextResponse.json({ error: 'Report not found' }, { status: 404 })
    }

    const fullAccess = hasPermission(user.role, 'EDIT_ALL_APPOINTMENTS')
    if (!fullAccess) {
      const tutorIds = await getUserTutorIds(user)
      if (!ownsReport(user, tutorIds, existing)) {
        // Viewers who can see every report still may not edit other people's
        return hasPermission(user.role, 'VIEW_ALL_REPORTS')
          ? NextResponse.json({ error: 'You can only edit your own reports' }, { status: 403 })
          : NextResponse.json({ error: 'Report not found' }, { status: 404 })
      }
      // Reassigning a report to another staff member is a full-access action
      if (
        'staff_resource_id' in updateData &&
        updateData.staff_resource_id !== (existing.staff_resource_id ?? null) &&
        updateData.staff_resource_id !== null &&
        !tutorIds.includes(updateData.staff_resource_id as string)
      ) {
        return NextResponse.json(
          { error: 'Only administrators can reassign a report to another staff member' },
          { status: 403 }
        )
      }
    }

    const { data: report, error } = await supabase
      .from('client_reports')
      .update({ ...updateData, updated_by: user.user_id })
      .eq('report_id', id)
      .select(`
        *,
        staff:tutors!staff_resource_id(tutor_id, tutor_name, username)
      `)
      .maybeSingle()

    if (error) {
      console.error('Error updating report:', error)
      if (error.code === '23503') {
        return NextResponse.json({ error: 'Linked appointment, staff member or course does not exist' }, { status: 400 })
      }
      if (error.code === '22P02' || error.code === '22007') {
        return NextResponse.json({ error: 'One of the fields has an invalid value' }, { status: 400 })
      }
      return NextResponse.json({ error: 'Failed to update report' }, { status: 500 })
    }
    if (!report) {
      return NextResponse.json({ error: 'Report not found' }, { status: 404 })
    }

    return NextResponse.json({ report })
  } catch (error) {
    if (error instanceof ReportInputError) {
      return NextResponse.json({ error: error.message }, { status: 400 })
    }
    console.error('PUT report error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

// DELETE /api/reports/[id] - Delete a report (full access only)
export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  let user: User
  try {
    user = await requireAuth()
  } catch {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  if (!hasPermission(user.role, 'DELETE_CLIENT_REPORT')) {
    return NextResponse.json({ error: 'Insufficient permissions' }, { status: 403 })
  }

  try {
    const { id } = await params
    if (!UUID_RE.test(id)) {
      return NextResponse.json({ error: 'Report not found' }, { status: 404 })
    }

    const supabase = await getDb()
    if (!supabase) {
      return NextResponse.json({ error: 'Database connection failed' }, { status: 503 })
    }

    const { data: deleted, error } = await supabase
      .from('client_reports')
      .delete()
      .eq('report_id', id)
      .select('report_id')

    if (error) {
      console.error('Error deleting report:', error)
      return NextResponse.json({ error: 'Failed to delete report' }, { status: 500 })
    }
    if (!deleted || deleted.length === 0) {
      return NextResponse.json({ error: 'Report not found' }, { status: 404 })
    }

    return NextResponse.json({ message: 'Report deleted successfully' })
  } catch (error) {
    console.error('DELETE report error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
