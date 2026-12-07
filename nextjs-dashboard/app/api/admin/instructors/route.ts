import { NextResponse } from 'next/server'
import { requireStaff, authErrorStatus } from '@/lib/auth'
import { createAdminClient, createServerClient } from '@/lib/supabase-server'

// GET /api/admin/instructors - All instructors (staff only: includes email addresses)
export async function GET() {
  try {
    await requireStaff()
  } catch (error) {
    return NextResponse.json({ error: 'Not allowed' }, { status: authErrorStatus(error) })
  }

  try {
    const supabase = createAdminClient() ?? (await createServerClient())
    if (!supabase) {
      return NextResponse.json({ error: 'Database connection failed' }, { status: 503 })
    }

    const { data: instructors, error } = await supabase
      .from('instructors')
      .select('*')
      .order('name', { ascending: true })

    if (error) {
      console.error('Error fetching instructors:', error)
      return NextResponse.json({ error: 'Failed to load instructors' }, { status: 500 })
    }

    return NextResponse.json({ instructors: instructors || [] })
  } catch (error) {
    console.error('GET instructors error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
