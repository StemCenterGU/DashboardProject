import { NextRequest, NextResponse } from 'next/server'
import { createServerClient, createAdminClient } from '@/lib/supabase-server'
import { getCurrentUser } from '@/lib/auth'

const MAX_NAME_LENGTH = 100
const MIN_PASSWORD_LENGTH = 8
const MAX_PASSWORD_LENGTH = 72 // bcrypt limit used by Supabase Auth

/**
 * GET /api/profile - The signed-in user's own profile.
 * Role and active state come from the users table (getCurrentUser), never from metadata.
 */
export async function GET() {
  try {
    const user = await getCurrentUser()
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    return NextResponse.json({
      user_id: user.user_id,
      email: user.email,
      full_name: user.full_name ?? '',
      role: user.role,
      active: true,
    })
  } catch (error) {
    console.error('Error getting profile:', error)
    return NextResponse.json({ error: 'Failed to get profile' }, { status: 500 })
  }
}

/**
 * POST /api/profile - Update the signed-in user's own name and/or password.
 * Body: { full_name?: string, password?: string }
 * Only these two fields are read: role, email and active can never be changed here.
 */
export async function POST(request: NextRequest) {
  try {
    const user = await getCurrentUser()
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const supabase = await createServerClient()
    if (!supabase) {
      return NextResponse.json({ error: 'Database not configured' }, { status: 503 })
    }

    const data = await request.json().catch(() => null)
    if (!data || typeof data !== 'object') {
      return NextResponse.json({ error: 'Invalid request body' }, { status: 400 })
    }

    // ---- Validate everything first so a bad password never leaves a half-applied update ----
    let newName: string | null = null
    if (data.full_name !== undefined && data.full_name !== null) {
      if (typeof data.full_name !== 'string') {
        return NextResponse.json({ error: 'Name must be text' }, { status: 400 })
      }
      const trimmed = data.full_name.replace(/\s+/g, ' ').trim()
      if (!trimmed) {
        return NextResponse.json({ error: 'Name cannot be empty' }, { status: 400 })
      }
      if (trimmed.length > MAX_NAME_LENGTH) {
        return NextResponse.json({ error: `Name must be at most ${MAX_NAME_LENGTH} characters` }, { status: 400 })
      }
      if (/[<>]/.test(trimmed)) {
        return NextResponse.json({ error: 'Name cannot contain < or >' }, { status: 400 })
      }
      if (trimmed !== user.full_name) newName = trimmed
    }

    let newPassword: string | null = null
    if (data.password !== undefined && data.password !== null && data.password !== '') {
      if (typeof data.password !== 'string') {
        return NextResponse.json({ error: 'Password must be text' }, { status: 400 })
      }
      if (data.password.length < MIN_PASSWORD_LENGTH) {
        return NextResponse.json(
          { error: `Password must be at least ${MIN_PASSWORD_LENGTH} characters` },
          { status: 400 }
        )
      }
      if (data.password.length > MAX_PASSWORD_LENGTH) {
        return NextResponse.json(
          { error: `Password must be at most ${MAX_PASSWORD_LENGTH} characters` },
          { status: 400 }
        )
      }
      newPassword = data.password
    }

    if (!newName && !newPassword) {
      return NextResponse.json({ success: true, message: 'No changes' })
    }

    if (newPassword) {
      const { error } = await supabase.auth.updateUser({ password: newPassword })
      if (error) {
        console.error('Failed to update password:', error.message)
        const sameAsOld = /different from the old password|same_password/i.test(error.message)
        return NextResponse.json(
          { error: sameAsOld ? 'New password must be different from the current one' : 'Failed to update password' },
          { status: sameAsOld ? 400 : 500 }
        )
      }
    }

    if (newName) {
      // Only the caller's own row and only full_name; service client so table policies can't block it
      const db = createAdminClient() ?? supabase
      const { error: tableError } = await db
        .from('users')
        .update({ full_name: newName })
        .eq('user_id', user.user_id)
      if (tableError) {
        console.error('Failed to update name:', tableError)
        return NextResponse.json({ error: 'Failed to update name' }, { status: 500 })
      }
      const { error: metaError } = await supabase.auth.updateUser({ data: { full_name: newName } })
      if (metaError) {
        console.error('Failed to update auth metadata name:', metaError.message)
      }
    }

    return NextResponse.json({ success: true, full_name: newName ?? user.full_name })
  } catch (error) {
    console.error('Error updating profile:', error)
    return NextResponse.json({ error: 'Failed to update profile' }, { status: 500 })
  }
}
