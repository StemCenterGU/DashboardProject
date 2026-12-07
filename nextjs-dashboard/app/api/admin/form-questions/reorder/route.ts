import { NextRequest, NextResponse } from 'next/server'
import { requirePermission, authErrorStatus } from '@/lib/auth'
import { createAdminClient, createServerClient } from '@/lib/supabase-server'
import { MAX_QUESTIONS, QuestionError, applyQuestionNumbers } from '../question-sync'

// PUT /api/admin/form-questions/reorder - Bulk update question numbers
// Body: { questions: [{ id: string, question_number: number }] }
export async function PUT(request: NextRequest) {
  try {
    await requirePermission('EDIT_SYSTEM_SETTINGS')
  } catch (error) {
    return NextResponse.json({ error: 'Not allowed' }, { status: authErrorStatus(error) })
  }

  try {
    const supabase = createAdminClient() ?? (await createServerClient())
    if (!supabase) {
      return NextResponse.json({ error: 'Database connection failed' }, { status: 503 })
    }

    const body = await request.json().catch(() => null)
    const list = body?.questions
    const valid =
      Array.isArray(list) &&
      list.length > 0 &&
      list.length <= MAX_QUESTIONS &&
      list.every(
        (q: unknown) =>
          !!q &&
          typeof q === 'object' &&
          typeof (q as { id?: unknown }).id === 'string' &&
          Number.isInteger((q as { question_number?: unknown }).question_number)
      )
    if (!valid) {
      return NextResponse.json(
        { error: 'Expected { questions: [{ id, question_number }] } with 1-20 entries' },
        { status: 400 }
      )
    }

    const targets = new Map<string, number>()
    for (const q of list as { id: string; question_number: number }[]) {
      if (targets.has(q.id)) {
        return NextResponse.json({ error: 'The same question appears twice' }, { status: 400 })
      }
      targets.set(q.id, q.question_number)
    }

    await applyQuestionNumbers(supabase, 'appointment_form_questions', targets)

    return NextResponse.json({ message: 'Questions reordered successfully' })
  } catch (error) {
    if (error instanceof QuestionError) {
      return NextResponse.json({ error: error.message }, { status: error.status })
    }
    console.error('PUT reorder error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
