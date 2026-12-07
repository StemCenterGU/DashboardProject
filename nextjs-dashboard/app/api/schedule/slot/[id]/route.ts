import { NextRequest, NextResponse } from "next/server"
import { createServerClient } from "@/lib/supabase-server"
import { requirePermission, hasPermissionCheck, authErrorStatus, type User } from "@/lib/auth"
import {
  findOverlappingSlot,
  formatTime12,
  getOwnTutorIds,
  isUuid,
  readJson,
  removeAvailability,
  serverError,
  validateSlotTimes,
} from "../../_shared"

type SlotRow = {
  availability_id: string
  tutor_id: string
  day_of_week: number
  start_time: string
  end_time: string
}

/**
 * Load a slot and check the caller may change it.
 * Returns the slot or a ready-made error response.
 */
async function loadEditableSlot(
  supabase: any,
  user: User,
  id: string
): Promise<{ slot: SlotRow } | { response: NextResponse }> {
  if (!isUuid(id)) {
    return { response: NextResponse.json({ error: "Slot not found" }, { status: 404 }) }
  }

  const { data: slot, error } = await supabase
    .from("tutor_availability")
    .select("availability_id, tutor_id, day_of_week, start_time, end_time")
    .eq("availability_id", id)
    .eq("is_available", true)
    .maybeSingle()

  if (error) {
    return { response: serverError("Slot lookup error", error) }
  }
  if (!slot) {
    return { response: NextResponse.json({ error: "Slot not found" }, { status: 404 }) }
  }

  if (!hasPermissionCheck(user, 'EDIT_ALL_SCHEDULES')) {
    const ownTutorIds = await getOwnTutorIds(user)
    if (!ownTutorIds.includes(slot.tutor_id)) {
      return {
        response: NextResponse.json(
          { error: "You can only change your own schedule" },
          { status: 403 }
        ),
      }
    }
  }

  return { slot }
}

function authFailure(error: unknown) {
  const status = authErrorStatus(error)
  return NextResponse.json(
    { error: status === 401 ? "Authentication required" : "You do not have permission to edit schedules" },
    { status }
  )
}

/**
 * Update an availability slot
 * PUT /api/schedule/slot/[id]
 * Body: any of { day_of_week, start_time, end_time }
 * Requires: EDIT_OWN_SCHEDULE for your own slot, EDIT_ALL_SCHEDULES for anyone else's
 */
export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  let user
  try {
    user = await requirePermission('EDIT_OWN_SCHEDULE')
  } catch (error) {
    return authFailure(error)
  }

  try {
    const supabase = await createServerClient()
    if (!supabase) {
      return NextResponse.json({ error: "Database connection failed" }, { status: 500 })
    }

    const { id } = await params
    const body = await readJson(request)
    if (!body) {
      return NextResponse.json({ error: "Invalid request body" }, { status: 400 })
    }

    const loaded = await loadEditableSlot(supabase, user, id)
    if ('response' in loaded) return loaded.response
    const existing = loaded.slot

    if (body.day_of_week === undefined && body.start_time === undefined && body.end_time === undefined) {
      return NextResponse.json({ error: "No changes provided" }, { status: 400 })
    }

    // Merge with the current values so partial updates are validated as a whole
    const validation = validateSlotTimes({
      day_of_week: body.day_of_week ?? existing.day_of_week,
      start_time: body.start_time ?? existing.start_time,
      end_time: body.end_time ?? existing.end_time,
    })
    if (!validation.ok) {
      return NextResponse.json({ error: validation.error }, { status: 400 })
    }
    const next = validation.value

    const overlap = await findOverlappingSlot(supabase, existing.tutor_id, next, existing.availability_id)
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
      .update({
        day_of_week: next.day_of_week,
        start_time: next.start_time,
        end_time: next.end_time,
        updated_at: new Date().toISOString(),
      })
      .eq("availability_id", existing.availability_id)
      .select()
      .maybeSingle()

    if (error) {
      if (error.code === '23505') {
        return NextResponse.json({ error: "This time slot already exists for this tutor" }, { status: 409 })
      }
      return serverError("Update slot error", error, "Failed to update the slot")
    }
    if (!data) {
      return NextResponse.json({ error: "Slot not found" }, { status: 404 })
    }

    return NextResponse.json({ success: true, slot: data })
  } catch (error) {
    return serverError("Update slot error", error, "An error occurred while updating the slot")
  }
}

/**
 * Delete an availability slot
 * DELETE /api/schedule/slot/[id]
 * Requires: EDIT_OWN_SCHEDULE for your own slot, EDIT_ALL_SCHEDULES for anyone else's
 */
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  let user
  try {
    user = await requirePermission('EDIT_OWN_SCHEDULE')
  } catch (error) {
    return authFailure(error)
  }

  try {
    const supabase = await createServerClient()
    if (!supabase) {
      return NextResponse.json({ error: "Database connection failed" }, { status: 500 })
    }

    const { id } = await params
    const loaded = await loadEditableSlot(supabase, user, id)
    if ('response' in loaded) return loaded.response

    await removeAvailability(supabase, [loaded.slot.availability_id])

    return NextResponse.json({ success: true, message: "Slot deleted successfully" })
  } catch (error) {
    return serverError("Delete slot error", error, "An error occurred while deleting the slot")
  }
}
