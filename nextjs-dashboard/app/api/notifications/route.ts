import { NextRequest, NextResponse } from 'next/server'
import { createServerClient } from '@/lib/supabase-server'
import { requireAuth } from '@/lib/auth'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * GET /api/notifications
 * Fetch user's notifications
 * Query params: limit (default 20), offset, unreadOnly
 */
export async function GET(request: NextRequest) {
  let user
  try {
    user = await requireAuth()
  } catch (error) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const supabase = await createServerClient()
    if (!supabase) {
      return NextResponse.json({ error: 'Database connection failed' }, { status: 500 })
    }

    const { searchParams } = new URL(request.url)
    const limit = Math.min(100, Math.max(1, parseInt(searchParams.get('limit') || '20', 10) || 20))
    const offset = Math.max(0, parseInt(searchParams.get('offset') || '0', 10) || 0)
    const unreadOnly = searchParams.get('unreadOnly') === 'true'

    let query = supabase
      .from('notifications')
      .select('*', { count: 'exact' })
      .eq('user_id', user.user_id)

    if (unreadOnly) {
      query = query.eq('read', false)
    }

    const { data: notifications, error, count } = await query
      .order('created_at', { ascending: false })
      .range(offset, offset + limit - 1)

    if (error) throw error

    return NextResponse.json({
      notifications: notifications || [],
      total: count || 0,
      limit,
      offset,
    })
  } catch (error) {
    console.error('Get notifications error:', error)
    return NextResponse.json({ error: 'Failed to load notifications' }, { status: 500 })
  }
}

/**
 * PUT /api/notifications
 * Mark notification(s) as read
 * Body: { notificationId: string } | { notificationIds: string[] } | { markAllRead: true }
 */
export async function PUT(request: NextRequest) {
  let user
  try {
    user = await requireAuth()
  } catch (error) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const supabase = await createServerClient()
    if (!supabase) {
      return NextResponse.json({ error: 'Database connection failed' }, { status: 500 })
    }

    const body = await request.json().catch(() => null)
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid request body' }, { status: 400 })
    }
    const { notificationId, notificationIds, markAllRead } = body

    if (markAllRead) {
      // Mark all as read
      const { error } = await supabase
        .from('notifications')
        .update({ read: true })
        .eq('user_id', user.user_id)
        .eq('read', false)

      if (error) throw error

      return NextResponse.json({
        success: true,
        message: 'All notifications marked as read',
      })
    } else if (typeof notificationId === 'string' && UUID_RE.test(notificationId)) {
      // Mark single notification as read
      const { error } = await supabase
        .from('notifications')
        .update({ read: true })
        .eq('notification_id', notificationId)
        .eq('user_id', user.user_id) // Security: ensure user owns notification

      if (error) throw error

      return NextResponse.json({
        success: true,
        message: 'Notification marked as read',
      })
    } else if (
      Array.isArray(notificationIds) &&
      notificationIds.length > 0 &&
      notificationIds.length <= 100 &&
      notificationIds.every((id: unknown) => typeof id === 'string' && UUID_RE.test(id))
    ) {
      // Mark multiple notifications as read
      const { error } = await supabase
        .from('notifications')
        .update({ read: true })
        .in('notification_id', notificationIds)
        .eq('user_id', user.user_id) // Security: ensure user owns notifications

      if (error) throw error

      return NextResponse.json({
        success: true,
        message: `${notificationIds.length} notifications marked as read`,
      })
    } else {
      return NextResponse.json(
        { error: 'Invalid request body' },
        { status: 400 }
      )
    }
  } catch (error) {
    console.error('Update notifications error:', error)
    return NextResponse.json({ error: 'Failed to update notifications' }, { status: 500 })
  }
}
