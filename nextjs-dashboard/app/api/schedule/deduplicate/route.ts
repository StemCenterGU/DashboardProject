import { NextRequest, NextResponse } from "next/server"
import { createServerClient, createAdminClient } from "@/lib/supabase-server"
import { requirePermission, authErrorStatus } from "@/lib/auth"
import { removeAvailability, serverError } from "../_shared"

/**
 * Remove duplicate availability slots
 * POST /api/schedule/deduplicate
 * Requires: BULK_SCHEDULE_OPERATIONS (admin, project manager)
 *
 * Identifies and removes duplicate slots (same tutor, day, start time, end time)
 * Keeps only one instance of each unique slot
 */
export async function POST(request: NextRequest) {
  try {
    // Require authentication
    await requirePermission("BULK_SCHEDULE_OPERATIONS")
  } catch (error) {
    const status = authErrorStatus(error)
    return NextResponse.json(
      { error: status === 401 ? "Authentication required" : "You do not have permission for bulk schedule operations" },
      { status }
    )
  }

  try {
    const supabase = await createServerClient()
    if (!supabase) {
      return NextResponse.json({ error: "Database connection failed" }, { status: 500 })
    }

    // Get all availability slots
    const { data: allSlots, error: fetchError } = await supabase
      .from("tutor_availability")
      .select("*")
      .eq("is_available", true)
      .order("tutor_id")
      .order("day_of_week")
      .order("start_time")

    if (fetchError) {
      return serverError("Deduplicate fetch error", fetchError, "Failed to load schedules")
    }

    if (!allSlots || allSlots.length === 0) {
      return NextResponse.json({
        message: "No slots found",
        duplicatesRemoved: 0,
      })
    }

    // Track unique slots and duplicates
    const uniqueSlots = new Map<string, string>() // key -> availability_id to keep
    const duplicateIds: string[] = []

    for (const slot of allSlots) {
      // Create unique key: tutor_id + day + start + end
      const key = `${slot.tutor_id}|${slot.day_of_week}|${slot.start_time}|${slot.end_time}`

      if (uniqueSlots.has(key)) {
        // This is a duplicate, mark for deletion
        duplicateIds.push(slot.availability_id)
      } else {
        // First occurrence, keep it
        uniqueSlots.set(key, slot.availability_id)
      }
    }

    // If no duplicates found
    if (duplicateIds.length === 0) {
      return NextResponse.json({
        message: "No duplicates found",
        duplicatesRemoved: 0,
        totalSlots: allSlots.length,
      })
    }

    // Use admin client to bypass RLS policies for deletions
    const adminClient = createAdminClient()
    if (!adminClient) {
      console.error("Deduplicate: SUPABASE_SERVICE_ROLE_KEY is not configured")
      return NextResponse.json({
        error: "Server is not configured for bulk operations",
        duplicatesFound: duplicateIds.length,
      }, { status: 500 })
    }

    // Delete in batches; a batch blocked by references is hidden instead of deleted
    let deletedCount = 0
    let errorCount = 0
    const BATCH = 200
    for (let i = 0; i < duplicateIds.length; i += BATCH) {
      const batch = duplicateIds.slice(i, i + BATCH)
      try {
        await removeAvailability(adminClient, batch)
        deletedCount += batch.length
      } catch (deleteError) {
        console.error("Deduplicate batch error:", deleteError)
        errorCount += batch.length
      }
    }

    const responseData = {
      success: deletedCount > 0,
      message: deletedCount > 0
        ? `Removed ${deletedCount} duplicate slots`
        : "No duplicates were removed",
      duplicatesRemoved: deletedCount,
      duplicatesFound: duplicateIds.length,
      totalSlots: allSlots.length,
      uniqueSlots: uniqueSlots.size,
      errorCount,
    }

    if (errorCount > 0 && deletedCount === 0) {
      return NextResponse.json({ ...responseData, error: "Failed to remove duplicates" }, { status: 500 })
    }

    return NextResponse.json(responseData)

  } catch (error) {
    return serverError("Deduplication error", error, "An error occurred while removing duplicates")
  }
}
