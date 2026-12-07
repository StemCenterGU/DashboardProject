import { NextRequest, NextResponse } from 'next/server'
import { createServerClient } from '@/lib/supabase-server'
import { SchedulingAnalytics, parseAnalyticsFilters, analyticsErrorResponse } from '@/lib/analytics'
import { requirePermission, authErrorStatus, type User } from '@/lib/auth'
import { rateLimit, RateLimits } from '@/lib/rate-limit'
import { productionLogger } from '@/lib/logger'

/** Columns exported first, in this order; any other columns follow alphabetically. */
const PREFERRED_COLUMNS = [
  'appointment_id',
  'appointment_date',
  'start_time',
  'end_time',
  'duration',
  'status',
  'tutor_id',
  'tutor_name',
  'student_name',
  'student_email',
  'course_id',
  'course_code',
  'course_name',
  'course_instructor',
  'is_online',
  'is_walk_in',
  'is_missed',
  'is_repeating',
  'source',
]

/** Internal columns that are not useful in a spreadsheet */
const EXCLUDED_COLUMNS = new Set(['attachment_path'])

/**
 * Escape one CSV cell (RFC 4180) and neutralise spreadsheet formula injection:
 * values starting with = + - @ (or tab / carriage return) are prefixed with an apostrophe
 * so Excel/Sheets treat them as text instead of executing them.
 */
function csvCell(value: unknown): string {
  if (value === null || value === undefined) return ''
  let str = typeof value === 'object' ? JSON.stringify(value) : String(value)
  if (/^[=+\-@\t\r]/.test(str) && !/^-?\d+(\.\d+)?$/.test(str)) {
    str = `'${str}`
  }
  if (/[",\r\n]/.test(str) || str !== str.trim()) {
    str = `"${str.replace(/"/g, '""')}"`
  }
  return str
}

/**
 * Export appointments data as CSV
 * GET /api/analytics/export/csv
 * Requires: EXPORT_REPORTS permission
 * Rate limited: 2 requests per minute
 */
export async function GET(request: NextRequest) {
  let currentUser: User
  try {
    currentUser = await requirePermission('EXPORT_REPORTS')
  } catch (error) {
    return NextResponse.json({ error: 'Forbidden' }, { status: authErrorStatus(error) })
  }

  const rateLimitResult = rateLimit(request, RateLimits.veryStrict, currentUser.user_id)
  if (!rateLimitResult.success) {
    return rateLimitResult.response!
  }

  try {
    const supabase = await createServerClient()
    if (!supabase) {
      return NextResponse.json(
        { error: 'Database not configured. Please set up Supabase environment variables.' },
        { status: 503 }
      )
    }

    const filters = parseAnalyticsFilters(request.nextUrl.searchParams)
    const analytics = new SchedulingAnalytics(supabase)
    const appointments = await analytics.getAppointments(filters)

    if (appointments.length === 0) {
      return NextResponse.json(
        { error: 'No appointments match the current filters' },
        { status: 404 }
      )
    }

    const allKeys = new Set<string>()
    appointments.forEach((apt: any) => Object.keys(apt).forEach(key => allKeys.add(key)))
    EXCLUDED_COLUMNS.forEach(key => allKeys.delete(key))
    const headers = [
      ...PREFERRED_COLUMNS.filter(key => allKeys.has(key)),
      ...Array.from(allKeys).filter(key => !PREFERRED_COLUMNS.includes(key)).sort(),
    ]

    const csvRows = [headers.map(csvCell).join(',')]
    appointments.forEach((apt: any) => {
      csvRows.push(headers.map(header => csvCell(apt[header])).join(','))
    })
    // BOM so Excel opens the file as UTF-8; CRLF line endings per RFC 4180
    const csvContent = '﻿' + csvRows.join('\r\n') + '\r\n'

    const timestamp = new Date().toISOString().split('T')[0]
    const filename = `appointments_export_${timestamp}.csv`

    productionLogger.audit('csv_export', currentUser.user_id, {
      recordCount: appointments.length,
      filename,
      timestamp,
    })

    return new NextResponse(csvContent, {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Cache-Control': 'no-store',
      },
    })
  } catch (error) {
    return analyticsErrorResponse(error, 'CSV export')
  }
}
