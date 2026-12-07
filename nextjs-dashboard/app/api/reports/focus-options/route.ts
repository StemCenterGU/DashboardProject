import { NextRequest, NextResponse } from 'next/server'
import { requirePermission, authErrorStatus } from '@/lib/auth'
import { createAdminClient, createServerClient } from '@/lib/supabase-server'

const FOCUS_CATEGORIES = ['broad_focus', 'resources', 'wrc_detailed', 'wrc_categories', 'missing_info']

async function getDb() {
  return createAdminClient() ?? (await createServerClient())
}

interface FocusOption {
  option_id: string
  category: string
  option_text: string
  display_order: number
  is_active: boolean
}

// GET /api/reports/focus-options - Active focus options (grouped by category unless ?category=)
export async function GET(request: NextRequest) {
  try {
    await requirePermission('VIEW_CLIENT_REPORT')
  } catch (error) {
    return NextResponse.json({ error: 'Not allowed' }, { status: authErrorStatus(error) })
  }

  try {
    const supabase = await getDb()
    if (!supabase) {
      return NextResponse.json({ error: 'Database connection failed' }, { status: 503 })
    }

    const category = new URL(request.url).searchParams.get('category')
    if (category && !FOCUS_CATEGORIES.includes(category)) {
      return NextResponse.json({ error: 'Invalid category' }, { status: 400 })
    }

    let query = supabase
      .from('report_focus_options')
      .select('*')
      .eq('is_active', true)
      .order('display_order', { ascending: true })

    if (category) {
      query = query.eq('category', category)
    }

    const { data, error } = await query
    if (error) {
      console.error('Error fetching focus options:', error)
      return NextResponse.json({ error: 'Failed to load options' }, { status: 500 })
    }
    const options = (data ?? []) as FocusOption[]

    if (!category) {
      const grouped: Record<string, FocusOption[]> = {}
      for (const option of options) {
        ;(grouped[option.category] ??= []).push(option)
      }
      return NextResponse.json({ options: grouped })
    }

    return NextResponse.json({ options })
  } catch (error) {
    console.error('GET focus options error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

// POST /api/reports/focus-options - Create a focus option (full access only)
export async function POST(request: NextRequest) {
  try {
    await requirePermission('MANAGE_REPORT_OPTIONS')
  } catch (error) {
    return NextResponse.json({ error: 'Not allowed' }, { status: authErrorStatus(error) })
  }

  try {
    const supabase = await getDb()
    if (!supabase) {
      return NextResponse.json({ error: 'Database connection failed' }, { status: 503 })
    }

    const body = await request.json().catch(() => null)
    const optionText = typeof body?.option_text === 'string' ? body.option_text.trim() : ''
    if (!body || !body.category || !optionText) {
      return NextResponse.json({ error: 'category and option_text are required' }, { status: 400 })
    }
    if (!FOCUS_CATEGORIES.includes(body.category)) {
      return NextResponse.json(
        { error: `Invalid category. Must be one of: ${FOCUS_CATEGORIES.join(', ')}` },
        { status: 400 }
      )
    }
    if (optionText.length > 500) {
      return NextResponse.json({ error: 'Option text is too long (max 500 characters)' }, { status: 400 })
    }
    if (body.display_order !== undefined && !Number.isInteger(body.display_order)) {
      return NextResponse.json({ error: 'display_order must be a whole number' }, { status: 400 })
    }

    const { data: siblings, error: siblingsError } = await supabase
      .from('report_focus_options')
      .select('option_text, display_order')
      .eq('category', body.category)
    if (siblingsError) {
      return NextResponse.json({ error: 'Failed to load options' }, { status: 500 })
    }
    const rows = (siblings ?? []) as { option_text: string; display_order: number }[]
    if (rows.some((r) => r.option_text.trim().toLowerCase() === optionText.toLowerCase())) {
      return NextResponse.json({ error: 'This option already exists in the category' }, { status: 400 })
    }

    const displayOrder = body.display_order ?? Math.max(0, ...rows.map((r) => r.display_order ?? 0)) + 1

    const { data: option, error } = await supabase
      .from('report_focus_options')
      .insert({
        category: body.category,
        option_text: optionText,
        display_order: displayOrder,
        is_active: body.is_active !== false,
      })
      .select()
      .single()

    if (error) {
      console.error('Error creating focus option:', error)
      return NextResponse.json({ error: 'Failed to create option' }, { status: 500 })
    }

    return NextResponse.json({ option }, { status: 201 })
  } catch (error) {
    console.error('POST focus options error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
