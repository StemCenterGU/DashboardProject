/**
 * Shared helpers for /api/scheduling routes (not a route itself).
 */

import { NextResponse } from "next/server"

/** Statuses that no longer hold a time slot */
export const INACTIVE_STATUSES = ["cancelled", "no_show", "missed"] as const

/** True for a real calendar date in YYYY-MM-DD form (rejects 2026-02-30 etc.) */
export function isValidDateString(value: string | null | undefined): value is string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const [y, m, d] = value.split("-").map(Number)
  const dt = new Date(y, m - 1, d)
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d
}

/** True for HH:MM or HH:MM:SS with a real time of day */
export function isValidTimeString(value: string | null | undefined): value is string {
  const m = /^(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(value ?? "")
  if (!m) return false
  return Number(m[1]) <= 23 && Number(m[2]) <= 59 && (m[3] === undefined || Number(m[3]) <= 59)
}

/** "HH:MM" -> "HH:MM:00" */
export function normalizeTime(value: string): string {
  return value.length === 5 ? `${value}:00` : value
}

export function timeToMinutes(value: string): number {
  const [h, m] = value.split(":").map(Number)
  return h * 60 + (m || 0)
}

/** Local-time YYYY-MM-DD (never toISOString, which shifts to UTC) */
export function toDateString(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
}

/** Parse YYYY-MM-DD as a local date at midnight */
export function parseDateString(value: string): Date {
  const [y, m, d] = value.split("-").map(Number)
  return new Date(y, m - 1, d)
}

/** True when the given local date + time is earlier than now */
export function isInPast(date: string, time: string): boolean {
  const dt = parseDateString(date)
  const [h, m] = time.split(":").map(Number)
  dt.setHours(h, m || 0, 0, 0)
  return dt.getTime() < Date.now()
}

/**
 * Log a database error server-side and return a generic 500
 * (don't leak table/column names or SQL details to the client).
 */
export function dbError(context: string, error: unknown) {
  console.error(`[scheduling] ${context}:`, error)
  return NextResponse.json({ error: "A database error occurred. Please try again." }, { status: 500 })
}

/** Generic 500 for unexpected exceptions */
export function serverError(context: string, error: unknown) {
  console.error(`[scheduling] ${context}:`, error)
  return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 })
}
