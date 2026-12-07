/**
 * GET /api/auth/get-role
 * The signed-in user's role, read from the users table (never from user_metadata).
 * 401 when signed out or deactivated.
 */
import { NextResponse } from 'next/server'
import { getCurrentUser } from '@/lib/auth'

export const dynamic = 'force-dynamic'

export async function GET() {
  const user = await getCurrentUser()
  if (!user) {
    return NextResponse.json({ error: 'Authentication required' }, { status: 401 })
  }
  return NextResponse.json({ role: user.role })
}
