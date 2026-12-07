import { NextRequest, NextResponse } from "next/server"
import { createServerClient, createAdminClient } from "@/lib/supabase-server"
import { requireAuth, type User } from "@/lib/auth"
import { getAppointmentAccess, canViewAppointment, redactAppointment } from "@/lib/appointment-access"
import { dbError, isValidDateString, serverError, toDateString } from "../_shared"

/**
 * Get schedule grid for a specific date
 * GET /api/scheduling/schedule-grid
 * Requires: Authentication
 * Appointments the user cannot view come back redacted ("Booked" only).
 */
export async function GET(request: NextRequest) {
  let user: User
  try {
    // Require authentication
    user = await requireAuth()
  } catch (error) {
    return NextResponse.json(
      { error: "Unauthorized - authentication required" },
      { status: 401 }
    )
  }

  try {
    // All bookings are needed to show taken slots; redact below
    const supabase = createAdminClient() ?? await createServerClient()
    if (!supabase) {
      return NextResponse.json({ error: "Database connection failed" }, { status: 500 })
    }

    const searchParams = request.nextUrl.searchParams
    // Default to today's local date (toISOString would give tomorrow's date in the evening)
    const date = searchParams.get("date") || toDateString(new Date())
    if (!isValidDateString(date)) {
      return NextResponse.json({ error: "Invalid date. Use YYYY-MM-DD" }, { status: 400 })
    }

    // Fetch available slots for the specific date (from available_slots table)
    // These are the white/light grey boxes in the grid (excludes booked appointments)
    const { data: availableSlots, error: availableSlotsError } = await supabase
      .from("available_slots")
      .select("tutor_id, start_time, end_time")
      .eq("slot_date", date)
      .eq("is_booked", false)

    if (availableSlotsError) {
      return dbError("GET schedule-grid: available_slots", availableSlotsError)
    }

    // Fetch appointments for the selected date first
    const { data: appointments, error: appointmentsError } = await supabase
      .from("appointments")
      .select("appointment_id, tutor_id, tutor_name, start_time, end_time, student_name, student_email, course_name, status, is_online, is_walk_in, is_missed")
      .eq("appointment_date", date)
      .order("start_time")

    if (appointmentsError) {
      return dbError("GET schedule-grid: appointments", appointmentsError)
    }

    const access = await getAppointmentAccess(user)

    // Get unique tutor IDs from both available slots and appointments
    const availableTutorIds = new Set((availableSlots || []).map(slot => slot.tutor_id))
    const appointmentTutorIds = new Set((appointments || []).map(apt => apt.tutor_id))
    const allTutorIds = new Set([...availableTutorIds, ...appointmentTutorIds])

    // Fetch tutors who have either available slots or appointments for this day
    const { data: tutors, error: tutorsError } = allTutorIds.size === 0
      ? { data: [], error: null }
      : await supabase
        .from("tutors")
        .select("tutor_id, tutor_name")
        .in("tutor_id", Array.from(allTutorIds).filter(Boolean))
        .order("tutor_name")

    if (tutorsError) {
      return dbError("GET schedule-grid: tutors", tutorsError)
    }

    return NextResponse.json({
      date,
      tutors: tutors || [],
      appointments: (appointments || []).map(({ student_email, ...apt }) =>
        canViewAppointment(access, { tutor_id: apt.tutor_id, student_email }) ? apt : redactAppointment(apt)
      ),
      availability: availableSlots || [], // Available slots (white boxes - excludes booked appointments)
    })
  } catch (error) {
    return serverError("GET schedule-grid", error)
  }
}

