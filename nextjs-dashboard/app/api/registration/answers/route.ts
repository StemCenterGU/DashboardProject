import { NextRequest, NextResponse } from 'next/server'
import { requireAuth } from '@/lib/auth'
import { createServerClient } from '@/lib/supabase/server'
import { hasPermission } from '@/lib/roles'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// POST /api/registration/answers - Submit registration answers (upsert)
export async function POST(request: NextRequest) {
  let user
  try {
    user = await requireAuth()
  } catch (error) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const supabase = await createServerClient()
    if (!supabase) {
      return NextResponse.json({ error: 'Database connection failed' }, { status: 500 })
    }

    const body = await request.json().catch(() => null)

    // Validate required fields
    if (!body || !Array.isArray(body.answers) || body.answers.length === 0 || body.answers.length > 20) {
      return NextResponse.json(
        { error: 'answers must be a list of 1-20 answers' },
        { status: 400 }
      )
    }

    const valid = body.answers.every(
      (a: { question_id?: unknown; answer_text?: unknown }) =>
        a &&
        typeof a.question_id === 'string' &&
        UUID_RE.test(a.question_id) &&
        typeof a.answer_text === 'string' &&
        a.answer_text.trim().length > 0 &&
        a.answer_text.length <= 5000
    )
    if (!valid) {
      return NextResponse.json(
        { error: 'Each answer needs a question_id and non-empty answer_text (max 5000 characters)' },
        { status: 400 }
      )
    }

    // One answer per question (the last one wins), always for the caller only
    const byQuestion = new Map<string, string>()
    for (const a of body.answers as { question_id: string; answer_text: string }[]) {
      byQuestion.set(a.question_id, a.answer_text.trim())
    }
    const answersData = [...byQuestion].map(([question_id, answer_text]) => ({
      user_id: user.user_id,
      question_id,
      answer_text,
    }))

    // Upsert all answers (insert or update if exists)
    const { data, error } = await supabase
      .from('user_registration_answers')
      .upsert(answersData, {
        onConflict: 'user_id,question_id',
      })
      .select()

    if (error) {
      console.error('Error saving registration answers:', error)
      if (error.code === '23503') {
        return NextResponse.json({ error: 'Unknown registration question' }, { status: 400 })
      }
      return NextResponse.json({ error: 'Failed to save answers' }, { status: 500 })
    }

    return NextResponse.json({ answers: data }, { status: 201 })
  } catch (error) {
    console.error('POST registration answers error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

// GET /api/registration/answers - Get user's registration answers
export async function GET(request: NextRequest) {
  let user
  try {
    user = await requireAuth()
  } catch (error) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const supabase = await createServerClient()
    if (!supabase) {
      return NextResponse.json({ error: 'Database connection failed' }, { status: 500 })
    }

    const { searchParams } = new URL(request.url)
    const userId = searchParams.get('user_id') || user.user_id
    if (!UUID_RE.test(userId)) {
      return NextResponse.json({ error: 'Invalid user_id' }, { status: 400 })
    }

    // Only user managers may read someone else's answers
    if (userId !== user.user_id && !hasPermission(user.role, 'VIEW_USERS')) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    const { data: answers, error } = await supabase
      .from('user_registration_answers')
      .select(`
        *,
        question:registration_form_questions(*)
      `)
      .eq('user_id', userId)

    if (error) {
      console.error('Error fetching registration answers:', error)
      return NextResponse.json({ error: 'Failed to load answers' }, { status: 500 })
    }

    return NextResponse.json({ answers })
  } catch (error) {
    console.error('GET registration answers error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
