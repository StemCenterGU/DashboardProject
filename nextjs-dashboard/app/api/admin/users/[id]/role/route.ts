/**
 * PUT /api/admin/users/[id]/role
 * Update a user's role
 *
 * Body: { role: string }
 *
 * Security:
 * - Only full-access roles (admin, project manager) can change roles
 * - Nobody can change their own role
 * - Role must be one of the defined roles
 */

import { NextRequest, NextResponse } from 'next/server'
import { requireFullAccess, authErrorStatus, type User } from '@/lib/auth'
import { createAdminClient } from '@/lib/supabase-server'
import { ALL_ROLES, isValidRole } from '@/lib/roles'

export const dynamic = 'force-dynamic'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  let adminUser: User
  try {
    adminUser = await requireFullAccess()
  } catch (error) {
    return NextResponse.json(
      { error: 'Admin or project manager role required' },
      { status: authErrorStatus(error) }
    )
  }

  try {
    const adminClient = createAdminClient()
    if (!adminClient) {
      return NextResponse.json({ error: 'Admin client not available' }, { status: 503 })
    }

    const { id: targetUserId } = await params
    if (!UUID_RE.test(targetUserId)) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 })
    }

    const body = await request.json().catch(() => null)
    const newRole = body?.role
    if (typeof newRole !== 'string' || !isValidRole(newRole)) {
      return NextResponse.json({ error: 'Invalid role', validRoles: ALL_ROLES }, { status: 400 })
    }

    if (targetUserId === adminUser.user_id) {
      return NextResponse.json({ error: 'You cannot change your own role' }, { status: 400 })
    }

    const { data: targetUser, error: fetchError } = await adminClient
      .from('users')
      .select('user_id, email, full_name, role')
      .eq('user_id', targetUserId)
      .maybeSingle()

    if (fetchError) {
      console.error('Failed to load user for role change:', fetchError)
      return NextResponse.json({ error: 'Failed to load user' }, { status: 500 })
    }
    if (!targetUser) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 })
    }

    if (targetUser.role === newRole) {
      return NextResponse.json({ success: true, message: 'Role unchanged', user: targetUser })
    }

    const { data: updatedUser, error: updateError } = await adminClient
      .from('users')
      .update({ role: newRole, updated_at: new Date().toISOString() })
      .eq('user_id', targetUserId)
      .select('user_id, email, full_name, role, created_at, updated_at')
      .single()

    if (updateError) {
      console.error('Failed to update user role:', updateError)
      return NextResponse.json({ error: 'Failed to update role' }, { status: 500 })
    }

    console.log(
      `[ADMIN] User ${adminUser.email} changed role of ${targetUser.email} from ${targetUser.role} to ${newRole}`
    )

    return NextResponse.json({
      success: true,
      message: `Role updated from ${targetUser.role} to ${newRole}`,
      user: updatedUser,
    })
  } catch (error) {
    console.error('Error in PUT /api/admin/users/[id]/role:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
