import { NextRequest, NextResponse } from 'next/server'
import { requirePermission, authErrorStatus } from '@/lib/auth'
import { createAdminClient, createServerClient } from '@/lib/supabase-server'
import {
  MAX_QUESTIONS,
  QuestionError,
  syncQuestions,
  validateQuestionList,
} from './question-sync'
import { questionKey } from '@/lib/question-key'

const TABLE = 'appointment_form_questions'
const VISIBILITY_OPTIONS = ['Normal Visibility', 'Administrators Only']

// Authorization is enforced here, so the service client is used (no reliance on RLS)
async function getDb() {
  return createAdminClient() ?? (await createServerClient())
}

function appointmentFields(q: Record<string, unknown>, index: number) {
  const visibility = typeof q.visibility === 'string' ? q.visibility : 'Normal Visibility'
  if (!VISIBILITY_OPTIONS.includes(visibility)) {
    throw new QuestionError(`Question #${index + 1} has an invalid visibility`)
  }
  const restrictions = q.schedule_restrictions ?? []
  if (
    !Array.isArray(restrictions) ||
    restrictions.length > 500 ||
    restrictions.some((s) => typeof s !== 'string' || s.length > 200)
  ) {
    throw new QuestionError(`Question #${index + 1} has invalid schedule restrictions`)
  }
  return {
    visibility,
    send_to_staff: q.send_to_staff === true,
    schedule_restrictions: Array.from(new Set(restrictions as string[])),
  }
}

// GET /api/admin/form-questions - Retrieve all questions ordered by number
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

    const { data: questions, error } = await supabase
      .from(TABLE)
      .select('*')
      .order('question_number', { ascending: true })

    if (error) {
      console.error('Error fetching form questions:', error)
      return NextResponse.json({ error: 'Failed to load questions' }, { status: 500 })
    }

    return NextResponse.json({ questions: questions ?? [] })
  } catch (error) {
    console.error('GET form questions error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

// POST /api/admin/form-questions - Add one question at the end of the form
export async function POST(request: NextRequest) {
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
    const [question] = validateQuestionList([body], appointmentFields)

    const { data: existing, error: existingError } = await supabase
      .from(TABLE)
      .select('question_number, question_text, possible_answers')
    if (existingError) {
      return NextResponse.json({ error: 'Failed to load questions' }, { status: 500 })
    }
    const rows = (existing ?? []) as { question_number: number; question_text: string; possible_answers: string | null }[]
    if (rows.length >= MAX_QUESTIONS) {
      return NextResponse.json({ error: `Maximum of ${MAX_QUESTIONS} questions reached` }, { status: 400 })
    }
    const key = questionKey(String(question.fields.question_text), question.fields.possible_answers as string | null)
    if (rows.some((r) => questionKey(r.question_text ?? '', r.possible_answers) === key)) {
      return NextResponse.json({ error: 'This question already exists with the same answer options' }, { status: 400 })
    }
    const used = new Set(rows.map((r) => r.question_number))
    let number = Math.max(0, ...rows.map((r) => r.question_number)) + 1
    if (number > MAX_QUESTIONS) {
      number = 1
      while (used.has(number)) number++
    }

    const { data: created, error } = await supabase
      .from(TABLE)
      .insert({ ...question.fields, question_number: number })
      .select()
      .single()

    if (error) {
      console.error('Error creating form question:', error)
      return NextResponse.json({ error: 'Failed to create question' }, { status: 500 })
    }

    return NextResponse.json({ question: created }, { status: 201 })
  } catch (error) {
    if (error instanceof QuestionError) {
      return NextResponse.json({ error: error.message }, { status: error.status })
    }
    console.error('POST form questions error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

// PUT /api/admin/form-questions - Save the whole form (edit, delete, add, reorder)
// Body: { questions: [{ id?, question_text, possible_answers, is_required, visibility, send_to_staff, schedule_restrictions }] }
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
    const questions = validateQuestionList(body?.questions, appointmentFields)
    await syncQuestions(supabase, TABLE, questions)

    const { data, error } = await supabase
      .from(TABLE)
      .select('*')
      .order('question_number', { ascending: true })
    if (error) {
      return NextResponse.json({ success: true, questions: null })
    }
    return NextResponse.json({ success: true, questions: data ?? [] })
  } catch (error) {
    if (error instanceof QuestionError) {
      return NextResponse.json({ error: error.message }, { status: error.status })
    }
    console.error('PUT form questions error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
