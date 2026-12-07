import { NextRequest, NextResponse } from 'next/server'
import { requirePermission, authErrorStatus } from '@/lib/auth'
import { createAdminClient, createServerClient } from '@/lib/supabase-server'
import { MAX_RICH_TEXT_LENGTH, sanitizeHtml } from '@/components/shared/sanitize-html'
import { QuestionError, validateQuestionList } from '../form-questions/question-sync'

const DEFAULT_SUBJECT = 'Automated Tutoring Report - [username], [date]'
const MAX_SUBJECT_LENGTH = 300

async function getDb() {
  return createAdminClient() ?? (await createServerClient())
}

// GET /api/admin/report-config - Retrieve report configuration and questions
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

    const { data: config, error: configError } = await supabase
      .from('client_report_config')
      .select('*')
      .order('id', { ascending: true })
      .limit(1)
      .maybeSingle()

    if (configError) {
      console.error('Error fetching report config:', configError)
      return NextResponse.json({ error: 'Failed to load report configuration' }, { status: 500 })
    }

    const { data: questions, error: questionsError } = await supabase
      .from('client_report_questions')
      .select('*')
      .order('question_number', { ascending: true })

    if (questionsError) {
      console.error('Error fetching report questions:', questionsError)
      return NextResponse.json({ error: 'Failed to load report questions' }, { status: 500 })
    }

    return NextResponse.json({
      config_id: config?.id ?? null,
      email_body: config?.email_body ?? null,
      // An empty subject is meaningful (it disables the email); only fall back when never configured
      email_subject: config ? config.email_subject ?? '' : DEFAULT_SUBJECT,
      questions: questions || [],
    })
  } catch (error) {
    console.error('GET report config error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

// PUT /api/admin/report-config - Update report configuration and questions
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
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid request body' }, { status: 400 })
    }

    // ---- Validate everything before touching the database ----
    if (typeof body.email_subject !== 'string' || body.email_subject.length > MAX_SUBJECT_LENGTH) {
      return NextResponse.json(
        { error: `Email subject must be text of at most ${MAX_SUBJECT_LENGTH} characters` },
        { status: 400 }
      )
    }
    const emailSubject = body.email_subject.replace(/[\r\n]+/g, ' ').trim()

    if (typeof body.email_body !== 'string') {
      return NextResponse.json({ error: 'Email body must be text' }, { status: 400 })
    }
    if (body.email_body.length > MAX_RICH_TEXT_LENGTH) {
      return NextResponse.json({ error: 'Email body is too long' }, { status: 400 })
    }
    const emailBody = sanitizeHtml(body.email_body)

    const questions = validateQuestionList(body.questions ?? [], () => ({}))
    const autoEmailCount = questions.filter((q) =>
      String(q.fields.possible_answers ?? '').toUpperCase().startsWith('AUTOEMAIL')
    ).length
    if (autoEmailCount > 1) {
      return NextResponse.json({ error: 'Only one question can use AUTOEMAIL' }, { status: 400 })
    }

    // ---- Email configuration (single row) ----
    const { data: existingConfig } = await supabase
      .from('client_report_config')
      .select('id')
      .order('id', { ascending: true })
      .limit(1)
      .maybeSingle()

    const configRow = {
      email_body: emailBody,
      email_subject: emailSubject,
      updated_at: new Date().toISOString(),
    }
    const { error: configError } = existingConfig
      ? await supabase.from('client_report_config').update(configRow).eq('id', existingConfig.id)
      : await supabase.from('client_report_config').insert(configRow)

    if (configError) {
      console.error('Error updating report config:', configError)
      return NextResponse.json({ error: 'Failed to save email settings' }, { status: 500 })
    }

    // ---- Questions: replace the list, restoring the old one if the insert fails ----
    const { data: previous, error: previousError } = await supabase
      .from('client_report_questions')
      .select('question_number, question_text, possible_answers, is_required')
    if (previousError) {
      return NextResponse.json({ error: 'Failed to load report questions' }, { status: 500 })
    }

    const { error: deleteError } = await supabase
      .from('client_report_questions')
      .delete()
      .gte('question_number', -2147483648)

    if (deleteError) {
      console.error('Error deleting questions:', deleteError)
      return NextResponse.json({ error: 'Failed to save questions' }, { status: 500 })
    }

    if (questions.length > 0) {
      const { error: insertError } = await supabase
        .from('client_report_questions')
        .insert(questions.map((q, index) => ({ ...q.fields, question_number: index + 1 })))

      if (insertError) {
        console.error('Error inserting questions:', insertError)
        if (previous && previous.length > 0) {
          await supabase.from('client_report_questions').insert(previous)
        }
        return NextResponse.json({ error: 'Failed to save questions' }, { status: 500 })
      }
    }

    return NextResponse.json({ success: true })
  } catch (error) {
    if (error instanceof QuestionError) {
      return NextResponse.json({ error: error.message }, { status: error.status })
    }
    console.error('PUT report config error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
