/**
 * Server-side helpers shared by the /api/schedule routes and the
 * schedule-request review routes. Not a route (no route.ts), so it is never served.
 */
import { NextResponse } from "next/server"
import { getUserTutor, getUserTutorIds, type User } from "@/lib/auth"
import { TUTOR_ROLES, type Role } from "@/lib/roles"
import { isValidDayOfWeek, normalizeTime, timeToMinutes } from "@/lib/scheduleParser"

// Supabase client type is loose across this codebase; keep it loose here too.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type DbClient = any

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_RE.test(value)
}

/** Generic 500 that never leaks database internals to the client */
export function serverError(context: string, error: unknown, message = "Something went wrong. Please try again.") {
  console.error(`${context}:`, error)
  return NextResponse.json({ error: message }, { status: 500 })
}

/** Parse a JSON body, returning null instead of throwing on malformed input */
export async function readJson(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const body = await request.json()
    return body && typeof body === "object" && !Array.isArray(body) ? body : null
  } catch {
    return null
  }
}

/**
 * The tutor rows the signed-in user owns.
 * Primary source is getUserTutorIds (tutors.user_id). If none is linked yet, fall back to
 * getUserTutor, which links a @gannon.edu account to its tutor row by username.
 */
export async function getOwnTutorIds(user: User): Promise<string[]> {
  const ids = await getUserTutorIds(user)
  if (ids.length > 0) return ids
  if (!user.role || !TUTOR_ROLES.includes(user.role as Role)) return []
  const tutor = await getUserTutor(user.user_id)
  return tutor ? [tutor.tutor_id] : []
}

export interface SlotTimes {
  day_of_week: number
  start_time: string
  end_time: string
}

/**
 * Validate day/start/end. Returns normalized values or an error message.
 */
export function validateSlotTimes(input: {
  day_of_week: unknown
  start_time: unknown
  end_time: unknown
}): { ok: true; value: SlotTimes } | { ok: false; error: string } {
  const day = typeof input.day_of_week === "string" && input.day_of_week.trim() !== ""
    ? Number(input.day_of_week)
    : input.day_of_week
  if (!isValidDayOfWeek(day)) {
    return { ok: false, error: "day_of_week must be a whole number from 0 (Sunday) to 6 (Saturday)" }
  }
  const start = normalizeTime(input.start_time)
  const end = normalizeTime(input.end_time)
  if (!start || !end) {
    return { ok: false, error: "start_time and end_time must be valid times (HH:MM)" }
  }
  if (timeToMinutes(end) <= timeToMinutes(start)) {
    return { ok: false, error: "End time must be after start time" }
  }
  return { ok: true, value: { day_of_week: day, start_time: start, end_time: end } }
}

/**
 * Find an existing available slot for the tutor that overlaps the given range.
 * excludeId skips the slot being edited.
 */
export async function findOverlappingSlot(
  client: DbClient,
  tutorId: string,
  slot: SlotTimes,
  excludeId?: string
): Promise<{ availability_id: string; start_time: string; end_time: string } | null> {
  let query = client
    .from("tutor_availability")
    .select("availability_id, start_time, end_time")
    .eq("tutor_id", tutorId)
    .eq("day_of_week", slot.day_of_week)
    .eq("is_available", true)
    .lt("start_time", slot.end_time)
    .gt("end_time", slot.start_time)
    .limit(1)
  if (excludeId) {
    query = query.neq("availability_id", excludeId)
  }
  const { data, error } = await query
  if (error) throw error
  return data && data.length > 0 ? data[0] : null
}

/**
 * Remove availability slots. A hard delete can be blocked by rows that reference the slot
 * (schedule_change_slots.original_slot_id is ON DELETE SET NULL, which its CHECK constraint
 * rejects for modify/delete changes). In that case the slot is hidden instead
 * (is_available = false), which every schedule read already filters out.
 */
export async function removeAvailability(client: DbClient, ids: string[]): Promise<void> {
  if (ids.length === 0) return
  const { error } = await client.from("tutor_availability").delete().in("availability_id", ids)
  if (!error) return
  if (error.code === "23514" || error.code === "23503") {
    const { error: softError } = await client
      .from("tutor_availability")
      .update({ is_available: false, updated_at: new Date().toISOString() })
      .in("availability_id", ids)
    if (softError) throw softError
    return
  }
  throw error
}

export function formatTime12(time: string): string {
  const [h, m] = time.split(":").map(Number)
  const period = h >= 12 ? "PM" : "AM"
  const hour = h % 12 === 0 ? 12 : h % 12
  return `${hour}:${String(m).padStart(2, "0")} ${period}`
}
