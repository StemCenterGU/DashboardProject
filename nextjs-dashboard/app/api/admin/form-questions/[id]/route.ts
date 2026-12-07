import { NextRequest, NextResponse } from 'next/server'
import { requirePermission, authErrorStatus } from '@/lib/auth'
import { createAdminClient, createServerClient } from '@/lib/supabase-server'
import { QuestionError, applyQuestionNumbers } from '../question-sync'

const TABLE = 'appointment_form_questions'
const VISIBILITY_OPTIONS = ['Normal Visibility', 'Administrators Only']
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

async function getDb() {
  return createAdminClient() ?? (await createServerClient())
}

// PUT /api/admin/form-questions/[id] - Update an existing question
export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    await requirePermission('EDIT_SYSTEM_SETTINGS')
  } catch (error) {
    return NextResponse.json({ error: 'Not allowed' }, { status: authErrorStatus(error) })
  }

  try {
    const { id } = await params
    if (!UUID_RE.test(id)) {
      return NextResponse.json({ error: 'Question not found' }, { status: 404 })
    }

    const supabase = await getDb()
    if (!supabase) {
      return NextResponse.json({ error: 'Database connection failed' }, { status: 503 })
    }

    const body = await request.json().catch(() => null)
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid request body' }, { status: 400 })
    }

    const updateData: Record<string, unknown> = {}
    if ('question_text' in body) {
      const text = typeof body.question_text === 'string' ? body.question_text.trim() : ''
      if (!text || text.length > 1000) {
        return NextResponse.json({ error: 'Question text must be 1-1000 characters' }, { status: 400 })
      }
      updateData.question_text = text
    }
    if ('possible_answers' in body) {
      if (body.possible_answers !== null && typeof body.possible_answers !== 'string') {
        return NextResponse.json({ error: 'possible_answers must be text' }, { status: 400 })
      }
      updateData.possible_answers = body.possible_answers?.trim() || null
    }
    if ('is_required' in body) updateData.is_required = body.is_required === true
    if ('visibility' in body) {
      if (!VISIBILITY_OPTIONS.includes(body.visibility)) {
        return NextResponse.json({ error: 'Invalid visibility' }, { status: 400 })
      }
      updateData.visibility = body.visibility
    }
    if ('send_to_staff' in body) updateData.send_to_staff = body.send_to_staff === true
    if ('schedule_restrictions' in body) {
      const r = body.schedule_restrictions
      if (!Array.isArray(r) || r.some((s: unknown) => typeof s !== 'string')) {
        return NextResponse.json({ error: 'schedule_restrictions must be a list of names' }, { status: 400 })
      }
      updateData.schedule_restrictions = r
    }
    if (Object.keys(updateData).length === 0) {
      return NextResponse.json({ error: 'Nothing to update' }, { status: 400 })
    }

    const { data: question, error } = await supabase
      .from(TABLE)
      .update(updateData)
      .eq('id', id)
      .select()
      .single()

    if (error) {
      if (error.code === 'PGRST116') {
        return NextResponse.json({ error: 'Question not found' }, { status: 404 })
      }
      console.error('Error updating form question:', error)
      return NextResponse.json({ error: 'Failed to update question' }, { status: 500 })
    }

    return NextResponse.json({ question })
  } catch (error) {
    console.error('PUT form question error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

// DELETE /api/admin/form-questions/[id] - Remove a question and close the gap in numbering
export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    await requirePermission('EDIT_SYSTEM_SETTINGS')
  } catch (error) {
    return NextResponse.json({ error: 'Not allowed' }, { status: authErrorStatus(error) })
  }

  try {
    const { id } = await params
    if (!UUID_RE.test(id)) {
      return NextResponse.json({ error: 'Question not found' }, { status: 404 })
    }

    const supabase = await getDb()
    if (!supabase) {
      return NextResponse.json({ error: 'Database connection failed' }, { status: 503 })
    }

    const { data: questionToDelete, error: fetchError } = await supabase
      .from(TABLE)
      .select('question_number')
      .eq('id', id)
      .maybeSingle()

    if (fetchError) {
      return NextResponse.json({ error: 'Failed to load question' }, { status: 500 })
    }
    if (!questionToDelete) {
      return NextResponse.json({ error: 'Question not found' }, { status: 404 })
    }

    const { error: deleteError } = await supabase.from(TABLE).delete().eq('id', id)
    if (deleteError) {
      console.error('Error deleting form question:', deleteError)
      return NextResponse.json({ error: 'Failed to delete question' }, { status: 500 })
    }

    // Shift later questions up by one (in ascending order so UNIQUE never collides)
    const { data: later } = await supabase
      .from(TABLE)
      .select('id, question_number')
      .gt('question_number', questionToDelete.question_number)
    const targets = new Map<string, number>(
      ((later ?? []) as { id: string; question_number: number }[]).map((q) => [q.id, q.question_number - 1])
    )
    if (targets.size > 0) {
      await applyQuestionNumbers(supabase, TABLE, targets)
    }

    return NextResponse.json({ message: 'Question deleted successfully' })
  } catch (error) {
    if (error instanceof QuestionError) {
      return NextResponse.json({ error: error.message }, { status: error.status })
    }
    console.error('DELETE form question error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
