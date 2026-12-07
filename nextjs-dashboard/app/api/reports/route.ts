import { NextRequest, NextResponse } from 'next/server'
import { requireAuth, getUserTutorIds, type User } from '@/lib/auth'
import { ownReportsFilter } from '@/lib/appointment-access'
import { createAdminClient, createServerClient } from '@/lib/supabase-server'
import { hasPermission } from '@/lib/roles'
import { ReportInputError, normalizeReportInput } from './report-input'

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

const REPORT_SELECT = `
  *,
  staff:tutors!staff_resource_id(tutor_id, tutor_name, username),
  creator:users!created_by(user_id, email),
  updater:users!updated_by(user_id, email)
`

// Access is decided in this file (not by RLS), so the service client is used when available
async function getDb() {
  return createAdminClient() ?? (await createServerClient())
}

// GET /api/reports - List reports the user may see
// Query: appointment_id, staff_id, start_date, end_date, search, limit (1-200), offset
export async function GET(request: NextRequest) {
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
    const supabase = await getDb()
    if (!supabase) {
      return NextResponse.json({ error: 'Database connection failed' }, { status: 503 })
    }

    const { searchParams } = new URL(request.url)
    const appointmentId = searchParams.get('appointment_id')
    const staffId = searchParams.get('staff_id')
    const startDate = searchParams.get('start_date')
    const endDate = searchParams.get('end_date')
    const search = (searchParams.get('search') || '').replace(/[,()*%\\"']/g, ' ').trim().slice(0, 100)
    const limit = Math.min(200, Math.max(1, parseInt(searchParams.get('limit') || '50', 10) || 50))
    const offset = Math.max(0, parseInt(searchParams.get('offset') || '0', 10) || 0)

    if ((startDate && !DATE_RE.test(startDate)) || (endDate && !DATE_RE.test(endDate))) {
      return NextResponse.json({ error: 'Dates must be YYYY-MM-DD' }, { status: 400 })
    }

    let query = supabase
      .from('client_reports')
      .select(REPORT_SELECT, { count: 'exact' })
      .order('report_date', { ascending: false })
      .order('created_at', { ascending: false })
      .range(offset, offset + limit - 1)

    // Tutors only see their own reports
    if (!hasPermission(user.role, 'VIEW_ALL_REPORTS')) {
      query = query.or(ownReportsFilter(user, await getUserTutorIds(user)))
    }

    if (appointmentId) query = query.eq('appointment_id', appointmentId)
    if (staffId) query = query.eq('staff_resource_id', staffId)
    if (startDate) query = query.gte('report_date', startDate)
    if (endDate) query = query.lte('report_date', endDate)
    if (search) query = query.ilike('client_name', `%${search}%`)

    const { data: reports, error, count } = await query

    if (error) {
      console.error('Error fetching reports:', error)
      return NextResponse.json({ error: 'Failed to load reports' }, { status: 500 })
    }

    return NextResponse.json({ reports: reports ?? [], total: count ?? 0, limit, offset })
  } catch (error) {
    console.error('GET reports error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

// POST /api/reports - Create a new report
export async function POST(request: NextRequest) {
  let user: User
  try {
    user = await requireAuth()
  } catch {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  if (!hasPermission(user.role, 'CREATE_CLIENT_REPORT')) {
    return NextResponse.json({ error: 'Insufficient permissions' }, { status: 403 })
  }

  try {
    const supabase = await getDb()
    if (!supabase) {
      return NextResponse.json({ error: 'Database connection failed' }, { status: 503 })
    }

    const body = await request.json().catch(() => null)
    const reportData = normalizeReportInput(body, 'create')

    // Only full-access roles may file a report under another staff member
    if (reportData.staff_resource_id && !hasPermission(user.role, 'EDIT_ALL_APPOINTMENTS')) {
      const tutorIds = await getUserTutorIds(user)
      if (!tutorIds.includes(reportData.staff_resource_id as string)) {
        return NextResponse.json(
          { error: 'You can only file reports for your own appointments' },
          { status: 403 }
        )
      }
    }

    const { data: report, error } = await supabase
      .from('client_reports')
      .insert({ ...reportData, created_by: user.user_id, updated_by: user.user_id })
      .select(`
        *,
        staff:tutors!staff_resource_id(tutor_id, tutor_name, username)
      `)
      .single()

    if (error) {
      console.error('Error creating report:', error)
      if (error.code === '23503') {
        return NextResponse.json({ error: 'Linked appointment, staff member or course does not exist' }, { status: 400 })
      }
      if (error.code === '22P02' || error.code === '22007') {
        return NextResponse.json({ error: 'One of the fields has an invalid value' }, { status: 400 })
      }
      return NextResponse.json({ error: 'Failed to save report' }, { status: 500 })
    }

    // TODO: Trigger email notifications based on email_recipients settings

    return NextResponse.json({ report }, { status: 201 })
  } catch (error) {
    if (error instanceof ReportInputError) {
      return NextResponse.json({ error: error.message }, { status: 400 })
    }
    console.error('POST reports error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
