import { NextResponse } from 'next/server'
import { requireStaff, authErrorStatus } from '@/lib/auth'
import { createAdminClient, createServerClient } from '@/lib/supabase-server'

// GET /api/admin/courses - All courses (staff: used to fill report/appointment forms)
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

    const { data: courses, error } = await supabase
      .from('courses')
      .select('*')
      .order('code', { ascending: true })

    if (error) {
      console.error('Error fetching courses:', error)
      return NextResponse.json({ error: 'Failed to load courses' }, { status: 500 })
    }

    return NextResponse.json({ courses: courses || [] })
  } catch (error) {
    console.error('GET courses error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
