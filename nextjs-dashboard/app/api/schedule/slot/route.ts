import { NextRequest, NextResponse } from "next/server"
import { createServerClient } from "@/lib/supabase-server"
import { requirePermission, hasPermissionCheck, authErrorStatus } from "@/lib/auth"
import {
  findOverlappingSlot,
  formatTime12,
  getOwnTutorIds,
  isUuid,
  readJson,
  serverError,
  validateSlotTimes,
} from "../_shared"

/**
 * Create a new availability slot
 * POST /api/schedule/slot
 * Body: { tutor_id, day_of_week, start_time, end_time }
 * Requires: EDIT_OWN_SCHEDULE for your own tutor profile, EDIT_ALL_SCHEDULES for anyone else's
 */
export async function POST(request: NextRequest) {
  let user
  try {
    user = await requirePermission('EDIT_OWN_SCHEDULE')
  } catch (error) {
    const status = authErrorStatus(error)
    return NextResponse.json(
      { error: status === 401 ? "Authentication required" : "You do not have permission to edit schedules" },
      { status }
    )
  }

  try {
    const supabase = await createServerClient()
    if (!supabase) {
      return NextResponse.json({ error: "Database connection failed" }, { status: 500 })
    }

    const body = await readJson(request)
    if (!body) {
      return NextResponse.json({ error: "Invalid request body" }, { status: 400 })
    }

    const tutorId = body.tutor_id
    if (!isUuid(tutorId)) {
      return NextResponse.json({ error: "A valid tutor_id is required" }, { status: 400 })
    }

    const validation = validateSlotTimes({
      day_of_week: body.day_of_week,
      start_time: body.start_time,
      end_time: body.end_time,
    })
    if (!validation.ok) {
      return NextResponse.json({ error: validation.error }, { status: 400 })
    }
    const slot = validation.value

    // Ownership: only full-access roles may create slots for other tutors
    if (!hasPermissionCheck(user, 'EDIT_ALL_SCHEDULES')) {
      const ownTutorIds = await getOwnTutorIds(user)
      if (ownTutorIds.length === 0) {
        return NextResponse.json({ error: "No tutor profile is linked to your account" }, { status: 403 })
      }
      if (!ownTutorIds.includes(tutorId)) {
        return NextResponse.json(
          { error: "You can only add slots to your own schedule" },
          { status: 403 }
        )
      }
    }

    const { data: tutor, error: tutorError } = await supabase
      .from("tutors")
      .select("tutor_id")
      .eq("tutor_id", tutorId)
      .maybeSingle()

    if (tutorError) {
      return serverError("Create slot tutor lookup error", tutorError)
    }
    if (!tutor) {
      return NextResponse.json({ error: "Tutor not found" }, { status: 404 })
    }

    const overlap = await findOverlappingSlot(supabase, tutorId, slot)
    if (overlap) {
      return NextResponse.json(
        {
          error: `This overlaps an existing slot (${formatTime12(overlap.start_time)} - ${formatTime12(overlap.end_time)})`,
        },
        { status: 409 }
      )
    }

    const { data, error } = await supabase
      .from("tutor_availability")
      .insert({
        tutor_id: tutorId,
        day_of_week: slot.day_of_week,
        start_time: slot.start_time,
        end_time: slot.end_time,
        is_available: true,
      })
      .select()
      .single()

    if (error) {
      if (error.code === '23505') {
        return NextResponse.json(
          { error: "This time slot already exists for this tutor" },
          { status: 409 }
        )
      }
      return serverError("Create slot insert error", error, "Failed to create the slot")
    }

    return NextResponse.json({ success: true, slot: data })
  } catch (error) {
    return serverError("Create slot error", error, "An error occurred while creating the slot")
  }
}
