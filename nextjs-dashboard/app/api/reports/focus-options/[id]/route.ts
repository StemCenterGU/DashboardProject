import { NextRequest, NextResponse } from 'next/server'
import { requirePermission, authErrorStatus } from '@/lib/auth'
import { createAdminClient, createServerClient } from '@/lib/supabase-server'
import { UUID_RE } from '../../report-input'

async function getDb() {
  return createAdminClient() ?? (await createServerClient())
}

// PUT /api/reports/focus-options/[id] - Update a focus option (full access only)
export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    await requirePermission('MANAGE_REPORT_OPTIONS')
  } catch (error) {
    return NextResponse.json({ error: 'Not allowed' }, { status: authErrorStatus(error) })
  }

  try {
    const { id } = await params
    if (!UUID_RE.test(id)) {
      return NextResponse.json({ error: 'Focus option not found' }, { status: 404 })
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
    if ('option_text' in body) {
      const text = typeof body.option_text === 'string' ? body.option_text.trim() : ''
      if (!text || text.length > 500) {
        return NextResponse.json({ error: 'Option text must be 1-500 characters' }, { status: 400 })
      }
      updateData.option_text = text
    }
    if ('display_order' in body) {
      if (!Number.isInteger(body.display_order)) {
        return NextResponse.json({ error: 'display_order must be a whole number' }, { status: 400 })
      }
      updateData.display_order = body.display_order
    }
    if ('is_active' in body) updateData.is_active = body.is_active === true
    if (Object.keys(updateData).length === 0) {
      return NextResponse.json({ error: 'Nothing to update' }, { status: 400 })
    }

    const { data: option, error } = await supabase
      .from('report_focus_options')
      .update(updateData)
      .eq('option_id', id)
      .select()
      .maybeSingle()

    if (error) {
      console.error('Error updating focus option:', error)
      return NextResponse.json({ error: 'Failed to update option' }, { status: 500 })
    }
    if (!option) {
      return NextResponse.json({ error: 'Focus option not found' }, { status: 404 })
    }

    return NextResponse.json({ option })
  } catch (error) {
    console.error('PUT focus option error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

// DELETE /api/reports/focus-options/[id] - Delete a focus option (full access only)
export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    await requirePermission('MANAGE_REPORT_OPTIONS')
  } catch (error) {
    return NextResponse.json({ error: 'Not allowed' }, { status: authErrorStatus(error) })
  }

  try {
    const { id } = await params
    if (!UUID_RE.test(id)) {
      return NextResponse.json({ error: 'Focus option not found' }, { status: 404 })
    }

    const supabase = await getDb()
    if (!supabase) {
      return NextResponse.json({ error: 'Database connection failed' }, { status: 503 })
    }

    const { data: deleted, error } = await supabase
      .from('report_focus_options')
      .delete()
      .eq('option_id', id)
      .select('option_id')

    if (error) {
      console.error('Error deleting focus option:', error)
      return NextResponse.json({ error: 'Failed to delete option' }, { status: 500 })
    }
    if (!deleted || deleted.length === 0) {
      return NextResponse.json({ error: 'Focus option not found' }, { status: 404 })
    }

    return NextResponse.json({ message: 'Focus option deleted successfully' })
  } catch (error) {
    console.error('DELETE focus option error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
