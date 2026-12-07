/**
 * Resolve the signed-in tutor for the /api/availability routes.
 * Not a route (no route.ts), so it is never served.
 */
import { NextResponse } from 'next/server'
import { getCurrentUser, type User } from '@/lib/auth'
import { createAdminClient } from '@/lib/supabase-server'
import { TUTOR_ROLES, type Role } from '@/lib/roles'
import { getOwnTutorIds } from '@/app/api/schedule/_shared'
import type { SupabaseClient } from '@supabase/supabase-js'

export type TutorContext = {
  user: User
  admin: SupabaseClient
  tutor: { tutor_id: string; tutor_name: string }
}

export async function resolveTutor(): Promise<TutorContext | NextResponse> {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'Please sign in.' }, { status: 401 })
  if (!user.role || !TUTOR_ROLES.includes(user.role as Role)) {
    return NextResponse.json({ error: 'Only tutors set weekly availability.' }, { status: 403 })
  }
  const admin = createAdminClient()
  if (!admin) return NextResponse.json({ error: 'Server is not configured.' }, { status: 500 })

  const ids = await getOwnTutorIds(user)
  if (ids.length === 0) {
    return NextResponse.json(
      {
        error: "Your account isn't linked to a tutor profile yet. Ask an administrator to link it.",
        code: 'not_linked',
      },
      { status: 404 }
    )
  }
  const { data: tutor } = await admin
    .from('tutors')
    .select('tutor_id, tutor_name')
    .eq('tutor_id', ids[0])
    .maybeSingle()
  if (!tutor) return NextResponse.json({ error: 'Tutor profile not found.' }, { status: 404 })
  return { user, admin, tutor }
}

export function cleanNote(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim().slice(0, 1000)
  return trimmed || null
}
