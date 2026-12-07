/**
 * Analytics filter parsing, validation and date helpers.
 * Shared by every /api/analytics route so bad query params get a 400
 * instead of a silent empty result or a 500.
 */

import { NextResponse } from 'next/server'
import type { AnalyticsFilters } from './scheduling'

export class FilterValidationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'FilterValidationError'
  }
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const MAX_LIST_ITEMS = 200
const MAX_TEXT_LENGTH = 200

/** True for a real calendar date in YYYY-MM-DD form (rejects 2025-02-30). */
export function isValidISODate(value: string): boolean {
  if (!DATE_RE.test(value)) return false
  const [y, m, d] = value.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d))
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d
}

/**
 * Day of week (0 = Sunday) for a DATE column value ("YYYY-MM-DD" or an ISO string).
 * Computed from the calendar parts so it never shifts with the server timezone
 * (new Date('2025-01-06').getDay() is Sunday in US timezones).
 */
export function dayOfWeekFromDateString(value: string | null | undefined): number | null {
  if (!value) return null
  const datePart = String(value).split('T')[0]
  if (!isValidISODate(datePart)) return null
  const [y, m, d] = datePart.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay()
}

/** "YYYY-MM" month key for a DATE column value, timezone-safe. */
export function monthKeyFromDateString(value: string | null | undefined): string | null {
  if (!value) return null
  const datePart = String(value).split('T')[0]
  return isValidISODate(datePart) ? datePart.slice(0, 7) : null
}

/** Hour (0-23) of a TIME value such as "14:30:00", or null when unparseable. */
export function hourFromTime(value: string | null | undefined): number | null {
  if (!value) return null
  const hour = parseInt(String(value).split(':')[0], 10)
  return Number.isInteger(hour) && hour >= 0 && hour <= 23 ? hour : null
}

/** Format a Date as YYYY-MM-DD in local time (toISOString() would use UTC). */
export function formatLocalDate(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

/** Every YYYY-MM-DD date from start to end inclusive (capped to avoid runaway loops). */
export function eachDateInRange(start: string, end: string, maxDays = 3660): string[] {
  if (!isValidISODate(start) || !isValidISODate(end)) return []
  const [sy, sm, sd] = start.split('-').map(Number)
  const [ey, em, ed] = end.split('-').map(Number)
  const cur = new Date(Date.UTC(sy, sm - 1, sd))
  const last = new Date(Date.UTC(ey, em - 1, ed))
  const out: string[] = []
  while (cur <= last && out.length < maxDays) {
    out.push(cur.toISOString().slice(0, 10))
    cur.setUTCDate(cur.getUTCDate() + 1)
  }
  return out
}

function splitList(raw: string, name: string): string[] {
  const items = raw.split(',').map(s => s.trim()).filter(Boolean)
  if (items.length > MAX_LIST_ITEMS) {
    throw new FilterValidationError(`Too many values for ${name} (max ${MAX_LIST_ITEMS})`)
  }
  for (const item of items) {
    if (item.length > MAX_TEXT_LENGTH) {
      throw new FilterValidationError(`Value too long for ${name}`)
    }
  }
  return items
}

function parseUuidList(raw: string, name: string): string[] {
  const items = splitList(raw, name)
  for (const id of items) {
    if (!UUID_RE.test(id)) {
      throw new FilterValidationError(`Invalid id in ${name}`)
    }
  }
  return items
}

/** Comma-separated positive integer ids (courses.id), kept as strings */
function parseIntIdList(raw: string, name: string): string[] {
  const items = splitList(raw, name)
  for (const id of items) {
    if (!/^[1-9]\d{0,9}$/.test(id)) {
      throw new FilterValidationError(`Invalid id in ${name}`)
    }
  }
  return items
}

function parseBool(raw: string, name: string): boolean {
  if (raw === 'true') return true
  if (raw === 'false') return false
  throw new FilterValidationError(`${name} must be "true" or "false"`)
}

function parseNonNegativeNumber(raw: string, name: string): number {
  const n = Number(raw)
  if (!Number.isFinite(n) || n < 0) {
    throw new FilterValidationError(`${name} must be a non-negative number`)
  }
  return n
}

export function parseDate(raw: string | null, name: string): string | undefined {
  if (raw === null || raw === '') return undefined
  if (!isValidISODate(raw)) {
    throw new FilterValidationError(`${name} must be a valid date (YYYY-MM-DD)`)
  }
  return raw
}

/** Validate a start/end date pair (both optional). */
export function parseDateRange(
  startRaw: string | null,
  endRaw: string | null
): { start_date?: string; end_date?: string } {
  const start_date = parseDate(startRaw, 'start_date')
  const end_date = parseDate(endRaw, 'end_date')
  if (start_date && end_date && start_date > end_date) {
    throw new FilterValidationError('start_date must be on or before end_date')
  }
  return { start_date, end_date }
}

/** Parse an integer query param, falling back to a default and clamping to [min, max]. */
export function parseIntParam(raw: string | null, fallback: number, min: number, max: number): number {
  if (raw === null || raw === '') return fallback
  const n = Number(raw)
  if (!Number.isInteger(n)) {
    throw new FilterValidationError('Expected a whole number')
  }
  return Math.min(max, Math.max(min, n))
}

/**
 * Parse the common analytics filters from URL search params.
 * Throws FilterValidationError on malformed input.
 * Accepts custom_start_date/custom_end_date as aliases (used by older CSV links).
 */
export function parseAnalyticsFilters(sp: URLSearchParams): AnalyticsFilters {
  const filters: AnalyticsFilters = {}

  const { start_date, end_date } = parseDateRange(
    sp.get('start_date') ?? sp.get('custom_start_date'),
    sp.get('end_date') ?? sp.get('custom_end_date')
  )
  if (start_date) filters.start_date = start_date
  if (end_date) filters.end_date = end_date

  const tutorIds = sp.get('tutor_ids')
  if (tutorIds) filters.tutor_ids = parseUuidList(tutorIds, 'tutor_ids')

  const courseIds = sp.get('course_ids')
  if (courseIds) filters.course_ids = parseIntIdList(courseIds, 'course_ids')

  const status = sp.get('status')
  if (status) {
    const list = splitList(status, 'status')
    if (list.length > 0) filters.status = list
  }

  const instructors = sp.get('course_instructor')
  if (instructors) {
    const list = splitList(instructors, 'course_instructor')
    if (list.length > 0) filters.course_instructor = list
  }

  const isOnline = sp.get('is_online')
  if (isOnline) filters.is_online = parseBool(isOnline, 'is_online')
  const isWalkIn = sp.get('is_walk_in')
  if (isWalkIn) filters.is_walk_in = parseBool(isWalkIn, 'is_walk_in')
  const isRepeating = sp.get('is_repeating')
  if (isRepeating) filters.is_repeating = parseBool(isRepeating, 'is_repeating')

  const startTime = sp.get('start_time')
  if (startTime) {
    if (!TIME_RE.test(startTime)) throw new FilterValidationError('start_time must be HH:MM')
    filters.start_time = startTime
  }
  const endTime = sp.get('end_time')
  if (endTime) {
    if (!TIME_RE.test(endTime)) throw new FilterValidationError('end_time must be HH:MM')
    filters.end_time = endTime
  }

  const minDuration = sp.get('min_duration')
  if (minDuration) filters.min_duration = parseNonNegativeNumber(minDuration, 'min_duration')
  const maxDuration = sp.get('max_duration')
  if (maxDuration) filters.max_duration = parseNonNegativeNumber(maxDuration, 'max_duration')
  if (
    filters.min_duration !== undefined &&
    filters.max_duration !== undefined &&
    filters.min_duration > filters.max_duration
  ) {
    throw new FilterValidationError('min_duration must not exceed max_duration')
  }

  const dayOfWeek = sp.get('day_of_week')
  if (dayOfWeek) {
    const days = splitList(dayOfWeek, 'day_of_week').map(Number)
    if (days.some(d => !Number.isInteger(d) || d < 0 || d > 6)) {
      throw new FilterValidationError('day_of_week values must be 0-6')
    }
    if (days.length > 0) filters.day_of_week = days
  }

  return filters
}

/**
 * Turn an error thrown while serving an analytics request into a safe JSON response:
 * 400 with the message for bad input, otherwise a generic 500 (details only in the server log).
 */
export function analyticsErrorResponse(error: unknown, context: string, extra: Record<string, unknown> = {}) {
  if (error instanceof FilterValidationError) {
    return NextResponse.json({ error: error.message, ...extra }, { status: 400 })
  }
  console.error(`Analytics error (${context}):`, error)
  return NextResponse.json({ error: `Failed to load ${context}`, ...extra }, { status: 500 })
}
