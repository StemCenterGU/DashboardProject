import { NextResponse } from 'next/server'
import { requirePermission, authErrorStatus } from '@/lib/auth'
import { createServerClient } from '@/lib/supabase-server'

export async function GET() {
  try {
    await requirePermission('VIEW_ANALYTICS')
  } catch (error) {
    return NextResponse.json({ error: 'Forbidden' }, { status: authErrorStatus(error) })
  }

  try {
    const supabase = await createServerClient()
    if (!supabase) {
      return NextResponse.json(
        { error: 'Database not configured' },
        { status: 503 }
      )
    }

    const { data: courses, error } = await supabase
      .from('courses')
      .select('id, code, name')
      .order('code', { ascending: true })

    if (error) {
      throw error
    }

    const coursesList = courses?.map(course => ({
      // courses table columns are id / code / name
      course_id: String(course.id),
      course_code: course.code || '',
      course_name: course.name || course.code || `Course ${course.id}`
    })) || []

    return NextResponse.json(coursesList)
  } catch (error: any) {
    console.error('Error getting courses:', error)
    return NextResponse.json({ error: 'Failed to load courses' }, { status: 500 })
  }
}

