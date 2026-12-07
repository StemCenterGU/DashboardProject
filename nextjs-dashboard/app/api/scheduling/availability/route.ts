import { NextRequest, NextResponse } from "next/server"
import { createServerClient } from "@/lib/supabase-server"
import { requireAuth } from "@/lib/auth"
import { dbError, serverError } from "../_shared"

/**
 * Get tutor availability
 * GET /api/scheduling/availability
 * Requires: Authentication
 */
export async function GET(request: NextRequest) {
  try {
    // Require authentication
    await requireAuth()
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

    const searchParams = request.nextUrl.searchParams
    const tutorId = searchParams.get("tutor_id")
    const dayOfWeek = searchParams.get("day_of_week")

    let query = supabase
      .from("tutor_availability")
      .select("availability_id, tutor_id, day_of_week, start_time, end_time, is_available")
      .eq("is_available", true)
      .order("day_of_week")
      .order("start_time")

    if (tutorId) {
      query = query.eq("tutor_id", tutorId)
    }

    if (tutorId && !/^[0-9a-f-]{36}$/i.test(tutorId)) {
      return NextResponse.json({ error: "Invalid tutor_id" }, { status: 400 })
    }

    if (dayOfWeek) {
      const day = Number(dayOfWeek)
      if (!Number.isInteger(day) || day < 0 || day > 6) {
        return NextResponse.json({ error: "day_of_week must be 0-6" }, { status: 400 })
      }
      query = query.eq("day_of_week", day)
    }

    const { data: availability, error } = await query

    if (error) {
      return dbError("GET availability", error)
    }

    return NextResponse.json({
      availability: availability || [],
      count: availability?.length || 0
    })
  } catch (error) {
    return serverError("GET availability", error)
  }
}

