import { NextResponse } from "next/server"
import { createServerClient } from "@/lib/supabase-server"
import { requirePermission, authErrorStatus } from "@/lib/auth"
import { serverError } from "../_shared"

/**
 * Get list of all tutors with schedule counts
 * GET /api/schedule/tutors
 * Requires: VIEW_ALL_SCHEDULES (student manager and above)
 */
export async function GET() {
  try {
    await requirePermission("VIEW_ALL_SCHEDULES")
  } catch (error) {
    const status = authErrorStatus(error)
    return NextResponse.json(
      { error: status === 401 ? "Authentication required" : "You do not have permission to view all tutors" },
      { status }
    )
  }

  try {
    const supabase = await createServerClient()
    if (!supabase) {
      return NextResponse.json({ error: "Database connection failed" }, { status: 500 })
    }

    const { data: tutors, error } = await supabase
      .from("tutors")
      .select(`
        tutor_id,
        tutor_name,
        tutor_availability (count)
      `)
      .order("tutor_name")

    if (error) {
      return serverError("Get tutors error", error, "Failed to load tutors")
    }

    const formattedTutors = (tutors || []).map((tutor: any) => ({
      tutorId: tutor.tutor_id,
      tutorName: tutor.tutor_name,
      slotCount: tutor.tutor_availability?.[0]?.count || 0,
    }))

    return NextResponse.json({
      tutors: formattedTutors,
      total: formattedTutors.length,
    })
  } catch (error) {
    return serverError("Get tutors error", error, "An error occurred while fetching tutors")
  }
}
