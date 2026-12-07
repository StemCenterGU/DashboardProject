/**
 * Validation / normalization of client report payloads (POST and PUT).
 * Returns only known columns with safe types; rich-text notes are sanitized.
 */

import { MAX_RICH_TEXT_LENGTH, isEmptyHtml, sanitizeHtml } from '@/components/shared/sanitize-html'

export class ReportInputError extends Error {}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function text(value: unknown, field: string, max: number): string | null {
  if (value === null || value === undefined) return null
  if (typeof value === 'number') value = String(value)
  if (typeof value !== 'string') throw new ReportInputError(`${field} must be text`)
  const trimmed = value.trim()
  if (trimmed.length > max) throw new ReportInputError(`${field} is too long (max ${max} characters)`)
  return trimmed || null
}

function list(value: unknown, field: string, maxItems = 100): string[] {
  if (value === null || value === undefined) return []
  if (!Array.isArray(value) || value.length > maxItems) {
    throw new ReportInputError(`${field} must be a list`)
  }
  return Array.from(
    new Set(
      value.map((v) => {
        if (typeof v !== 'string' && typeof v !== 'number') throw new ReportInputError(`${field} must be a list`)
        return String(v).slice(0, 500)
      })
    )
  )
}

function richText(value: unknown, field: string): string | null {
  if (value === null || value === undefined || value === '') return null
  if (typeof value !== 'string') throw new ReportInputError(`${field} must be text`)
  if (value.length > MAX_RICH_TEXT_LENGTH) {
    throw new ReportInputError(`${field} is too long`)
  }
  const clean = sanitizeHtml(value)
  return isEmptyHtml(clean) ? null : clean
}

const NORMALIZERS: Record<string, (v: unknown) => unknown> = {
  appointment_id: (v) => text(v, 'Appointment', 255),
  client_name: (v) => {
    const name = text(v, 'Client name', 200)
    if (!name) throw new ReportInputError('Client name is required')
    return name
  },
  report_date: (v) => {
    if (typeof v !== 'string' || !DATE_RE.test(v.slice(0, 10)) || Number.isNaN(Date.parse(v.slice(0, 10)))) {
      throw new ReportInputError('Report date must be a valid date')
    }
    return v.slice(0, 10)
  },
  location: (v) => text(v, 'Location', 200),
  staff_resource_id: (v) => text(v, 'Staff', 255),
  staff_resource_name: (v) => text(v, 'Staff name', 200),
  actual_appointment_length: (v) => {
    if (v === null || v === undefined || v === '') return null
    const n = Number(v)
    if (!Number.isInteger(n) || n < 0 || n > 1440) {
      throw new ReportInputError('Appointment length must be a whole number of minutes (0-1440)')
    }
    return n
  },
  missing_information: (v) => list(v, 'Missing information'),
  department: (v) => text(v, 'Department', 200),
  // courses.id
  course_id: (v) => {
    if (v === null || v === undefined || v === '') return null
    const n = Number(v)
    if (!Number.isInteger(n) || n <= 0) throw new ReportInputError('Course must be a course from the list')
    return n
  },
  instructor: (v) => text(v, 'Instructor', 200),
  email_automation_enabled: (v) => v === true,
  advisor_email: (v) => {
    const email = text(v, 'Advisor email', 254)
    if (email && !EMAIL_RE.test(email)) throw new ReportInputError('Advisor email is not a valid email address')
    return email
  },
  broad_appointment_focus: (v) => list(v, 'Broad appointment focus'),
  resources_utilized: (v) => list(v, 'Resources utilized'),
  wrc_detailed_focus: (v) => list(v, 'WRC detailed focus'),
  wrc_student_categories: (v) => list(v, 'WRC student categories'),
  gannon_101_credit: (v) => text(v, 'Gannon 101 credit', 100),
  shared_notes: (v) => richText(v, 'Shared notes'),
  confidential_notes: (v) => richText(v, 'Confidential notes'),
  email_recipients: (v) => {
    const r = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>
    return { client: r.client === true, staff: r.staff === true, resource: r.resource === true }
  },
  attachment_paths: (v) => list(v, 'Attachments', 20),
}

/**
 * Normalize a report body.
 * mode 'create': every field is set (missing → empty) and client_name/report_date are required.
 * mode 'update': only fields present in the body are returned.
 */
export function normalizeReportInput(body: unknown, mode: 'create' | 'update'): Record<string, unknown> {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new ReportInputError('Invalid request body')
  }
  const input = body as Record<string, unknown>
  const out: Record<string, unknown> = {}
  for (const [field, normalize] of Object.entries(NORMALIZERS)) {
    if (mode === 'update' && !(field in input)) continue
    out[field] = normalize(input[field])
  }
  return out
}
