import { NextRequest, NextResponse } from 'next/server'
import { createServerClient, createAdminClient } from '@/lib/supabase-server'
import { requireFullAccess, authErrorStatus } from '@/lib/auth'
import { isValidRole } from '@/lib/roles'
import { logger } from '@/lib/logger'

const SORTABLE_COLUMNS = ['created_at', 'email', 'full_name', 'role', 'last_login']

/**
 * Get all users with pagination
 * GET /api/admin/users?page=1&limit=50&search=&role=&sortBy=created_at&sortOrder=desc
 * Requires: admin or project manager role
 */
export async function GET(request: NextRequest) {
  try {
    await requireFullAccess()
  } catch (error) {
    return NextResponse.json(
      { error: 'Admin or project manager role required' },
      { status: authErrorStatus(error) }
    )
  }

  try {
    // Access is checked above, so the service client is used (no reliance on RLS)
    const supabase = createAdminClient() ?? (await createServerClient())
    if (!supabase) {
      return NextResponse.json({ error: 'Database not configured' }, { status: 503 })
    }

    const searchParams = request.nextUrl.searchParams
    const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10) || 1)
    const limit = Math.min(100, Math.max(1, parseInt(searchParams.get('limit') || '50', 10) || 50))
    const offset = (page - 1) * limit
    // Characters that would break out of the PostgREST or() filter are removed
    const search = (searchParams.get('search') || '').replace(/[,()*%\\"']/g, ' ').trim().slice(0, 100)
    const roleFilter = searchParams.get('role') || ''
    const sortParam = searchParams.get('sortBy') || 'created_at'
    const sortBy = SORTABLE_COLUMNS.includes(sortParam) ? sortParam : 'created_at'
    const ascending = searchParams.get('sortOrder') === 'asc'

    if (roleFilter && !isValidRole(roleFilter)) {
      return NextResponse.json({ error: 'Invalid role filter' }, { status: 400 })
    }

    let query = supabase
      .from('users')
      .select('user_id, email, full_name, role, active, created_at, last_login', { count: 'exact' })
      .order(sortBy, { ascending, nullsFirst: false })
      .range(offset, offset + limit - 1)

    if (search) {
      query = query.or(`email.ilike.%${search}%,full_name.ilike.%${search}%`)
    }
    if (roleFilter) {
      query = query.eq('role', roleFilter)
    }

    const { data: users, error, count } = await query
    if (error) {
      throw error
    }

    const safeUsers = (users || []).map((user: Record<string, unknown>) => ({
      ...user,
      created_at: user.created_at ? new Date(user.created_at as string).toISOString() : '',
      last_login: user.last_login ? new Date(user.last_login as string).toISOString() : '',
    }))

    return NextResponse.json({
      users: safeUsers,
      pagination: {
        page,
        limit,
        total: count || 0,
        totalPages: Math.ceil((count || 0) / limit),
      },
    })
  } catch (error) {
    logger.error('Error getting users:', error)
    return NextResponse.json({ error: 'Failed to load users' }, { status: 500 })
  }
}
