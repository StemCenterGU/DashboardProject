import { NextRequest, NextResponse } from "next/server"
import { createServerClient, createAdminClient } from "@/lib/supabase-server"
import { randomUUID } from "crypto"
import { requireAuth, type User } from "@/lib/auth"
import { hasPermission, isStudent } from "@/lib/roles"
import { getAppointmentAccess, canEditAppointment, ownAppointmentsFilter } from "@/lib/appointment-access"
import { createAppointmentSchema, updateAppointmentSchema, validateBody, appointmentQuerySchema, parseSearchParams, recurrencePatternSchema } from "@/lib/validation"
import {
  INACTIVE_STATUSES,
  dbError,
  isInPast,
  isValidDateString,
  isValidTimeString,
  normalizeTime,
  parseDateString,
  serverError,
  timeToMinutes,
  toDateString,
} from "../_shared"

/** Most appointments one recurring booking may create */
const MAX_RECURRING_OCCURRENCES = 52

type DbClient = NonNullable<ReturnType<typeof createAdminClient>>

/**
 * Find active appointments that overlap [start, end) on any of the given dates,
 * either for the same tutor or (when given) the same student.
 * Reads with the admin client so other people's bookings are visible.
 */
async function findConflicts(
  db: DbClient,
  opts: { tutorId: string; studentEmail?: string | null; dates: string[]; start: string; end: string; excludeId?: string }
): Promise<{ conflicts: { appointment_id: string; appointment_date: string; tutor_id: string | null }[]; error: unknown }> {
  const ownerFilter = [`tutor_id.eq.${opts.tutorId}`]
  if (opts.studentEmail) {
    ownerFilter.push(`student_email.ilike."${opts.studentEmail.replace(/["\\,()]/g, "")}"`)
  }
  let query = db
    .from("appointments")
    .select("appointment_id, appointment_date, tutor_id")
    .in("appointment_date", opts.dates)
    .not("status", "in", `(${INACTIVE_STATUSES.join(",")})`)
    .lt("start_time", opts.end)
    .gt("end_time", opts.start)
    .or(ownerFilter.join(","))
    .limit(50)
  if (opts.excludeId) {
    query = query.neq("appointment_id", opts.excludeId)
  }
  const { data, error } = await query
  return { conflicts: data ?? [], error }
}

/**
 * Create a new appointment
 * POST /api/scheduling/appointments
 * Requires: Authentication
 * - Students book only for themselves (name/email come from their account)
 * - Staff without EDIT_ALL_APPOINTMENTS book only with themselves as the tutor
 * - Rejects past times, invalid dates and slots that overlap an existing booking
 */
export async function POST(request: NextRequest) {
  let currentUser: User
  try {
    // Require authentication
    currentUser = await requireAuth()
  } catch (error) {
    return NextResponse.json(
      { error: "Unauthorized - authentication required" },
      { status: 401 }
    )
  }

  try {
    const supabase = await createServerClient()
    if (!supabase) {
      return NextResponse.json({ error: "Database connection failed" }, { status: 500 })
    }

    let body: unknown
    try {
      body = await request.json()
    } catch {
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 })
    }

    // Validate request body
    const validation = validateBody(body, createAppointmentSchema)
    if (!validation.success) {
      return NextResponse.json(
        { error: validation.error },
        { status: 400 }
      )
    }

    let {
      student_name,
      student_email,
    } = validation.data
    const {
      tutor_id,
      tutor_name,
      course_id,
      course_name,
      course_code,
      focus,
      course_instructor,
      appointment_date,
      start_time,
      end_time,
      status,
      is_online,
      is_walk_in,
      is_missed,
      is_placeholder,
      is_no_show,
      notify_client,
      notes,
      attachment_path,
      recurrence_pattern,
      recurrence_end_date,
    } = validation.data

    if (!isValidDateString(appointment_date) || (recurrence_end_date && !isValidDateString(recurrence_end_date))) {
      return NextResponse.json({ error: "Invalid date" }, { status: 400 })
    }
    if (!isValidTimeString(start_time) || !isValidTimeString(end_time)) {
      return NextResponse.json({ error: "Invalid time" }, { status: 400 })
    }

    const access = await getAppointmentAccess(currentUser)

    if (isStudent(currentUser.role)) {
      // Students always book for themselves and cannot use staff-only options
      student_name = currentUser.full_name || currentUser.email
      student_email = currentUser.email
      if (recurrence_pattern || is_walk_in || is_placeholder || is_no_show || is_missed || status !== "scheduled") {
        return NextResponse.json(
          { error: "Students can only book single, regular appointments" },
          { status: 403 }
        )
      }
    } else if (!access.editAll && !access.tutorIds.includes(tutor_id)) {
      return NextResponse.json(
        { error: "You can only book appointments where you are the tutor" },
        { status: 403 }
      )
    }

    // Validate restricted fields
    if ((is_no_show || is_missed || status === "no_show" || status === "missed") && !hasPermission(currentUser.role, "MARK_NO_SHOW")) {
      return NextResponse.json(
        { error: "You do not have permission to mark appointments as no-show" },
        { status: 403 }
      )
    }

    // Prevent booking appointments in the past (date, or earlier time today)
    if (isInPast(appointment_date, start_time)) {
      return NextResponse.json(
        { error: "Cannot book appointments in the past" },
        { status: 400 }
      )
    }

    const db = createAdminClient() ?? supabase

    // The tutor must exist
    const { data: tutorRow, error: tutorError } = await db
      .from("tutors")
      .select("tutor_id, tutor_name")
      .eq("tutor_id", tutor_id)
      .maybeSingle()
    if (tutorError) return dbError("POST appointments: tutor lookup", tutorError)
    if (!tutorRow) {
      return NextResponse.json({ error: "Tutor not found" }, { status: 404 })
    }

    // Students may only book inside the tutor's posted availability (the grid only
    // offers those slots; this stops direct API calls from booking any time).
    if (isStudent(currentUser.role)) {
      const { data: avail, error: availError } = await db
        .from("tutor_availability")
        .select("start_time, end_time")
        .eq("tutor_id", tutor_id)
        .eq("day_of_week", parseDateString(appointment_date).getDay())
        .eq("is_available", true)
      if (availError) return dbError("POST appointments: availability lookup", availError)
      // Merge back-to-back slots, then require [start, end) to be fully covered
      const want = [timeToMinutes(normalizeTime(start_time)), timeToMinutes(normalizeTime(end_time))]
      const ranges = (avail ?? [])
        .map((a) => [timeToMinutes(String(a.start_time).slice(0, 5)), timeToMinutes(String(a.end_time).slice(0, 5))])
        .sort((a, b) => a[0] - b[0])
      let coveredUntil = want[0]
      for (const [s, e] of ranges) {
        if (s <= coveredUntil && e > coveredUntil) coveredUntil = e
      }
      if (coveredUntil < want[1]) {
        return NextResponse.json(
          { error: "This tutor isn't available at that time. Please pick an open slot." },
          { status: 400 }
        )
      }
    }

    // Work out every date to book (single or recurring)
    const dates: string[] = []
    let isRecurring = false
    if (recurrence_pattern) {
      let pattern
      try {
        const parsed = recurrencePatternSchema.safeParse(JSON.parse(recurrence_pattern))
        pattern = parsed.success ? parsed.data : null
      } catch {
        pattern = null
      }
      if (!pattern || !recurrence_end_date) {
        return NextResponse.json({ error: "Invalid recurrence pattern" }, { status: 400 })
      }
      if (pattern.frequency === "weekly" && (!pattern.daysOfWeek || pattern.daysOfWeek.length === 0)) {
        return NextResponse.json({ error: "Select at least one day of the week to repeat on" }, { status: 400 })
      }
      const interval = pattern.interval ?? 1
      const startDate = parseDateString(appointment_date)
      const endDate = parseDateString(recurrence_end_date)
      // Date arithmetic with setDate() keeps local midnight across DST changes
      for (let d = new Date(startDate), i = 0; d <= endDate; d.setDate(d.getDate() + 1), i++) {
        const include =
          pattern.frequency === "daily"
            ? i % interval === 0
            : pattern.daysOfWeek!.includes(d.getDay()) && Math.floor(i / 7) % interval === 0
        if (include) dates.push(toDateString(d))
        if (dates.length > MAX_RECURRING_OCCURRENCES) break
      }
      if (dates.length === 0) {
        return NextResponse.json({ error: "The repeat options don't produce any dates" }, { status: 400 })
      }
      if (dates.length > MAX_RECURRING_OCCURRENCES) {
        return NextResponse.json(
          { error: `Too many occurrences. A repeating booking can create at most ${MAX_RECURRING_OCCURRENCES} appointments.` },
          { status: 400 }
        )
      }
      isRecurring = true
    } else {
      dates.push(appointment_date)
    }

    const start = normalizeTime(start_time)
    const end = normalizeTime(end_time)

    // Prevent double booking the tutor, or the student, at an overlapping time.
    // Placeholders and walk-ins are staff tools and may intentionally overlap.
    if (!is_placeholder && !is_walk_in) {
      const { conflicts, error: conflictError } = await findConflicts(db, {
        tutorId: tutor_id,
        studentEmail: student_email,
        dates,
        start,
        end,
      })
      if (conflictError) return dbError("POST appointments: conflict check", conflictError)
      if (conflicts.length > 0) {
        const tutorClash = conflicts.some((c) => c.tutor_id === tutor_id)
        const conflictDates = Array.from(new Set(conflicts.map((c) => c.appointment_date))).sort()
        return NextResponse.json(
          {
            error: tutorClash
              ? `This time is already booked for ${tutorRow.tutor_name || "this tutor"}${isRecurring ? ` on ${conflictDates.slice(0, 5).join(", ")}${conflictDates.length > 5 ? "..." : ""}` : ""}. Please choose another slot.`
              : `${isStudent(currentUser.role) ? "You already have" : "This student already has"} an appointment at this time${isRecurring ? ` on ${conflictDates.slice(0, 5).join(", ")}` : ""}.`,
            conflicts: conflictDates,
          },
          { status: 409 }
        )
      }
    }

    // The chosen focus decides the course: it must be an active option, and options tied to a
    // course fill in course_code and course_name ("MATH141 Calculus 2", as in imported bookings)
    let courseId: number | null = course_id ?? null
    let courseCode = course_code?.trim() || null
    let courseName = course_name?.trim() || null
    const focusText = focus?.trim() || null
    if (focusText) {
      const { data: option, error: optionError } = await db
        .from("course_focus_options")
        .select("course_code")
        .eq("focus_label", focusText)
        .eq("active", true)
        .limit(1)
        .maybeSingle()
      if (optionError) return dbError("POST appointments: focus lookup", optionError)
      if (!option) {
        return NextResponse.json({ error: "Choose the course or topic from the list" }, { status: 400 })
      }
      if (option.course_code) {
        courseCode = option.course_code
        const { data: course } = await db
          .from("courses")
          .select("id, name")
          .eq("code", option.course_code)
          .limit(1)
          .maybeSingle()
        courseName = course?.name ? `${option.course_code} ${course.name}` : option.course_code
        courseId = course?.id ?? null
      }
    }

    const parent_appointment_id = `replica-${randomUUID()}`
    const appointmentsToCreate = dates.map((dateStr) => ({
      appointment_id: isRecurring ? `replica-${randomUUID()}` : parent_appointment_id,
      tutor_id,
      tutor_name: tutorRow.tutor_name || tutor_name || null,
      student_name,
      student_email: student_email || null,
      course_id: courseId,
      course_name: courseName,
      course_code: courseCode,
      focus: focusText,
      course_instructor: course_instructor?.trim() || null,
      appointment_date: dateStr,
      start_time: start,
      end_time: end,
      status,
      source: "replica",
      is_online,
      is_walk_in,
      is_missed,
      is_placeholder,
      is_no_show,
      notify_client,
      notes: notes || null,
      // Only the first appointment of a series gets the attachment
      attachment_path: dateStr === dates[0] ? (attachment_path || null) : null,
      is_repeating: isRecurring,
      ...(isRecurring ? { recurrence_pattern, recurrence_end_date, parent_appointment_id } : {}),
    }))

    // Insert all appointments
    const { error } = await supabase
      .from("appointments")
      .insert(appointmentsToCreate)
      .select("appointment_id")

    if (error) {
      return dbError("POST appointments: insert", error)
    }

    // Send email notification if requested (forward the caller's session so
    // the notifications route can authorize the request)
    if (notify_client && student_email) {
      try {
        const res = await fetch(`${request.nextUrl.origin}/api/notifications/send-email`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            cookie: request.headers.get("cookie") ?? "",
          },
          body: JSON.stringify({
            to: student_email,
            student_name,
            tutor_name: tutorRow.tutor_name || tutor_name || "Your Tutor",
            appointment_date,
            start_time,
            end_time,
            is_online,
          }),
        })
        if (!res.ok) {
          console.error("Email notification failed with status", res.status)
        }
      } catch (emailError) {
        console.error("Email notification failed:", emailError)
        // Don't fail the appointment creation if email fails
      }
    }

    return NextResponse.json({
      appointment_id: parent_appointment_id,
      created: true,
      count: appointmentsToCreate.length,
      recurring: isRecurring,
    })
  } catch (error) {
    return serverError("POST appointments", error)
  }
}

/**
 * Get appointments with filtering and pagination
 * GET /api/scheduling/appointments
 * Requires: Authentication
 * Returns only the user's own appointments unless they can view all.
 */
export async function GET(request: NextRequest) {
  let currentUser: User
  try {
    // Require authentication
    currentUser = await requireAuth()
  } catch (error) {
    return NextResponse.json(
      { error: "Unauthorized - authentication required" },
      { status: 401 }
    )
  }

  try {
    const supabase = await createServerClient()
    if (!supabase) {
      return NextResponse.json({ error: "Database connection failed" }, { status: 500 })
    }

    // Validate query parameters
    const validation = parseSearchParams(request.nextUrl.searchParams, appointmentQuerySchema)
    if (!validation.success) {
      return NextResponse.json(
        { error: validation.error },
        { status: 400 }
      )
    }

    const { limit = 10, page = 1, status, start_date, end_date, sort = 'desc' } = validation.data
    const offset = (page - 1) * limit
    const sortOrder = sort === "asc"

    // Build query for data
    let query = supabase
      .from("appointments")
      .select("appointment_id, tutor_id, tutor_name, student_name, course_name, appointment_date, start_time, end_time, status")
      .order("appointment_date", { ascending: sortOrder })
      .order("start_time", { ascending: sortOrder })
      .range(offset, offset + limit - 1)

    // Build count query with same filters
    let countQuery = supabase
      .from("appointments")
      .select("*", { count: "exact", head: true })

    const ownFilter = ownAppointmentsFilter(await getAppointmentAccess(currentUser))
    if (ownFilter) {
      query = query.or(ownFilter)
      countQuery = countQuery.or(ownFilter)
    }

    if (status) {
      query = query.eq("status", status)
      countQuery = countQuery.eq("status", status)
    }

    if (start_date) {
      query = query.gte("appointment_date", start_date)
      countQuery = countQuery.gte("appointment_date", start_date)
    }

    if (end_date) {
      query = query.lte("appointment_date", end_date)
      countQuery = countQuery.lte("appointment_date", end_date)
    }

    // Execute both queries
    const [dataResult, countResult] = await Promise.all([query, countQuery])

    if (dataResult.error) {
      return dbError("GET appointments", dataResult.error)
    }

    const totalCount = countResult.count || 0
    const totalPages = Math.ceil(totalCount / limit)

    return NextResponse.json({
      appointments: dataResult.data || [],
      count: dataResult.data?.length || 0,
      total: totalCount,
      page,
      limit,
      totalPages
    })
  } catch (error) {
    return serverError("GET appointments", error)
  }
}

/**
 * Update an existing appointment
 * PATCH /api/scheduling/appointments
 * Requires: Authentication, and the appointment must be the user's own
 * unless they have EDIT_ALL_APPOINTMENTS. Students can only cancel or add notes.
 */
export async function PATCH(request: NextRequest) {
  let currentUser: User
  try {
    currentUser = await requireAuth()
  } catch (error) {
    return NextResponse.json(
      { error: "Unauthorized - authentication required" },
      { status: 401 }
    )
  }

  try {
    const supabase = await createServerClient()
    if (!supabase) {
      return NextResponse.json({ error: "Database connection failed" }, { status: 500 })
    }

    let body: unknown
    try {
      body = await request.json()
    } catch {
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 })
    }

    const validation = validateBody(body, updateAppointmentSchema)
    if (!validation.success) {
      return NextResponse.json(
        { error: validation.error },
        { status: 400 }
      )
    }

    const { appointment_id, ...updateFields } = validation.data

    // Ownership check (admin client so the lookup isn't hidden by RLS)
    const lookupClient = createAdminClient() ?? supabase
    const { data: existing, error: lookupError } = await lookupClient
      .from("appointments")
      .select("appointment_id, tutor_id, student_email, appointment_date, start_time, end_time, status, is_placeholder, is_walk_in")
      .eq("appointment_id", appointment_id)
      .maybeSingle()

    if (lookupError) {
      return dbError("PATCH appointments: lookup", lookupError)
    }

    const access = await getAppointmentAccess(currentUser)
    if (!existing || !canEditAppointment(access, existing)) {
      return NextResponse.json({ error: "Appointment not found" }, { status: 404 })
    }

    if (updateFields.appointment_date !== undefined && !isValidDateString(updateFields.appointment_date)) {
      return NextResponse.json({ error: "Invalid date" }, { status: 400 })
    }
    if (
      (updateFields.start_time !== undefined && !isValidTimeString(updateFields.start_time)) ||
      (updateFields.end_time !== undefined && !isValidTimeString(updateFields.end_time))
    ) {
      return NextResponse.json({ error: "Invalid time" }, { status: 400 })
    }

    // Resulting date/time after this update (fields not sent keep their current value)
    const newDate: string = updateFields.appointment_date ?? existing.appointment_date
    const newStart = normalizeTime(updateFields.start_time ?? String(existing.start_time).slice(0, 8))
    const newEnd = normalizeTime(updateFields.end_time ?? String(existing.end_time).slice(0, 8))
    const timeChanged =
      (updateFields.appointment_date !== undefined && updateFields.appointment_date !== existing.appointment_date) ||
      (updateFields.start_time !== undefined && normalizeTime(updateFields.start_time) !== String(existing.start_time).slice(0, 8)) ||
      (updateFields.end_time !== undefined && normalizeTime(updateFields.end_time) !== String(existing.end_time).slice(0, 8))

    if (timeChanged) {
      if (timeToMinutes(newEnd) <= timeToMinutes(newStart)) {
        return NextResponse.json({ error: "End time must be after start time" }, { status: 400 })
      }
      if (isInPast(newDate, newStart)) {
        return NextResponse.json({ error: "Cannot move an appointment into the past" }, { status: 400 })
      }
    }

    // Re-activating or moving an appointment must not double book the tutor
    const willBeActive = !(INACTIVE_STATUSES as readonly string[]).includes(updateFields.status ?? existing.status)
    const wasActive = !(INACTIVE_STATUSES as readonly string[]).includes(existing.status)
    if (willBeActive && (timeChanged || !wasActive) && existing.tutor_id && !existing.is_placeholder && !existing.is_walk_in) {
      const { conflicts, error: conflictError } = await findConflicts(lookupClient as DbClient, {
        tutorId: existing.tutor_id,
        dates: [newDate],
        start: newStart,
        end: newEnd,
        excludeId: appointment_id,
      })
      if (conflictError) return dbError("PATCH appointments: conflict check", conflictError)
      if (conflicts.length > 0) {
        return NextResponse.json(
          { error: "That time overlaps another appointment for this tutor" },
          { status: 409 }
        )
      }
    }

    if (isStudent(currentUser.role)) {
      const changed = Object.entries(updateFields).filter(([, v]) => v !== undefined).map(([k]) => k)
      const allowed = changed.every((k) => k === "notes" || (k === "status" && updateFields.status === "cancelled"))
      if (!allowed) {
        return NextResponse.json(
          { error: "Students can only cancel their appointment or update notes" },
          { status: 403 }
        )
      }
      if (updateFields.status === "cancelled" && isInPast(existing.appointment_date, String(existing.start_time).slice(0, 5))) {
        return NextResponse.json(
          { error: "Appointments that have already started can't be cancelled" },
          { status: 400 }
        )
      }
    }

    if ((updateFields.status === "no_show" || updateFields.status === "missed") && !hasPermission(currentUser.role, "MARK_NO_SHOW")) {
      return NextResponse.json(
        { error: "You do not have permission to mark appointments as no-show" },
        { status: 403 }
      )
    }

    const updateData: Record<string, any> = {}

    if (updateFields.student_name !== undefined) {
      updateData.student_name = updateFields.student_name
    }
    if (updateFields.student_email !== undefined) {
      updateData.student_email = updateFields.student_email
    }
    if (updateFields.course_name !== undefined) {
      updateData.course_name = updateFields.course_name
    }
    if (updateFields.course_code !== undefined) {
      updateData.course_code = updateFields.course_code
    }
    if (updateFields.appointment_date !== undefined) {
      updateData.appointment_date = updateFields.appointment_date
    }
    if (updateFields.start_time !== undefined) {
      updateData.start_time = updateFields.start_time.length === 5 
        ? `${updateFields.start_time}:00` 
        : updateFields.start_time
    }
    if (updateFields.end_time !== undefined) {
      updateData.end_time = updateFields.end_time.length === 5 
        ? `${updateFields.end_time}:00` 
        : updateFields.end_time
    }
    if (updateFields.notes !== undefined) {
      updateData.notes = updateFields.notes
    }
    if (updateFields.is_online !== undefined) {
      updateData.is_online = updateFields.is_online
    }
    if (updateFields.status !== undefined) {
      updateData.status = updateFields.status
      if (updateFields.status === 'no_show' || updateFields.status === 'missed') {
        updateData.is_missed = true
        updateData.is_no_show = true
      } else if (['booked', 'scheduled', 'confirmed', 'completed'].includes(updateFields.status)) {
        // Restore appointment from no-show/missed status
        updateData.is_missed = false
        updateData.is_no_show = false
      }
    }

    updateData.updated_at = new Date().toISOString()

    if (Object.keys(updateData).length === 1) {
      return NextResponse.json(
        { error: "No fields to update" },
        { status: 400 }
      )
    }

    const { data, error } = await supabase
      .from("appointments")
      .update(updateData)
      .eq("appointment_id", appointment_id)
      .select("appointment_id, status")
      .single()

    if (error) {
      return dbError("PATCH appointments: update", error)
    }

    if (!data) {
      return NextResponse.json({ error: "Appointment not found" }, { status: 404 })
    }

    return NextResponse.json({ 
      appointment_id: data.appointment_id, 
      status: data.status,
      updated: true 
    })
  } catch (error) {
    return serverError("PATCH appointments", error)
  }
}
