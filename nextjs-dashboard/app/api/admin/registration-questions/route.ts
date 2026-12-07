import { NextRequest, NextResponse } from 'next/server'
import { requirePermission, authErrorStatus } from '@/lib/auth'
import { createAdminClient, createServerClient } from '@/lib/supabase-server'
import {
  QuestionError,
  syncQuestions,
  validateQuestionList,
} from '../form-questions/question-sync'

const TABLE = 'registration_form_questions'

async function getDb() {
  return createAdminClient() ?? (await createServerClient())
}

// GET /api/admin/registration-questions - Registration form questions (admin view)
export async function GET() {
  try {
    await requirePermission('EDIT_SYSTEM_SETTINGS')
  } catch (error) {
    return NextResponse.json({ error: 'Not allowed' }, { status: authErrorStatus(error) })
  }

  try {
    const supabase = await getDb()
    if (!supabase) {
      return NextResponse.json({ error: 'Database connection failed' }, { status: 503 })
    }
    const { data, error } = await supabase
      .from(TABLE)
      .select('*')
      .order('question_number', { ascending: true })
    if (error) {
      console.error('Error fetching registration questions:', error)
      return NextResponse.json({ error: 'Failed to load questions' }, { status: 500 })
    }
    return NextResponse.json({ questions: data ?? [] })
  } catch (error) {
    console.error('GET registration questions error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

// PUT /api/admin/registration-questions - Save the whole registration form
// Body: { questions: [{ id?, question_text, possible_answers, is_required, display_on_appointment }] }
export async function PUT(request: NextRequest) {
  try {
    await requirePermission('EDIT_SYSTEM_SETTINGS')
  } catch (error) {
    return NextResponse.json({ error: 'Not allowed' }, { status: authErrorStatus(error) })
  }

  try {
    const supabase = await getDb()
    if (!supabase) {
      return NextResponse.json({ error: 'Database connection failed' }, { status: 503 })
    }

    const body = await request.json().catch(() => null)
    const questions = validateQuestionList(body?.questions, (q) => ({
      display_on_appointment: q.display_on_appointment === true,
    }))
    await syncQuestions(supabase, TABLE, questions)

    const { data } = await supabase
      .from(TABLE)
      .select('*')
      .order('question_number', { ascending: true })
    return NextResponse.json({ success: true, questions: data ?? [] })
  } catch (error) {
    if (error instanceof QuestionError) {
      return NextResponse.json({ error: error.message }, { status: error.status })
    }
    console.error('PUT registration questions error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
