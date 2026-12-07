import { NextRequest, NextResponse } from "next/server"
import { createServerClient } from "@/lib/supabase-server"
import { requirePermission, authErrorStatus } from "@/lib/auth"
import { parseScheduleFile, MAX_SCHEDULE_FILE_BYTES, SCHEDULE_FILE_EXTENSIONS } from "@/lib/scheduleParser"
import { removeAvailability, serverError } from "../_shared"

/** Rows per insert request, to keep each PostgREST call small */
const INSERT_BATCH = 500

/**
 * Upload and parse tutor schedule file (CSV/Excel)
 * POST /api/schedule/upload  (multipart/form-data, field "file")
 * Requires: UPLOAD_CSV_SCHEDULES (admin, project manager)
 *
 * Replaces the availability of every tutor named in the file.
 */
export async function POST(request: NextRequest) {
  try {
    await requirePermission("UPLOAD_CSV_SCHEDULES")
  } catch (error) {
    const status = authErrorStatus(error)
    return NextResponse.json(
      { error: status === 401 ? "Authentication required" : "You do not have permission to upload schedules" },
      { status }
    )
  }

  try {
    const supabase = await createServerClient()
    if (!supabase) {
      return NextResponse.json({ error: "Database connection failed" }, { status: 500 })
    }

    let formData: FormData
    try {
      formData = await request.formData()
    } catch {
      return NextResponse.json({ error: "Expected a multipart form upload with a file" }, { status: 400 })
    }

    const file = formData.get("file")
    if (!file || typeof file === "string") {
      return NextResponse.json({ error: "No file provided" }, { status: 400 })
    }
    if (file.size === 0) {
      return NextResponse.json({ error: "The file is empty" }, { status: 400 })
    }
    if (file.size > MAX_SCHEDULE_FILE_BYTES) {
      return NextResponse.json(
        { error: `File is too large (max ${Math.round(MAX_SCHEDULE_FILE_BYTES / 1024 / 1024)} MB)` },
        { status: 413 }
      )
    }
    // Extension is the reliable signal (browsers report CSV MIME types inconsistently)
    if (!SCHEDULE_FILE_EXTENSIONS.test(file.name || "")) {
      return NextResponse.json(
        { error: "Invalid file type. Only CSV and Excel files are supported." },
        { status: 400 }
      )
    }

    const parseResult = await parseScheduleFile(file as File)

    if (!parseResult.success || parseResult.errors.length > 0) {
      return NextResponse.json(
        {
          error: parseResult.errors[0] || "File parsing failed",
          details: parseResult.errors,
          warnings: parseResult.warnings,
        },
        { status: 400 }
      )
    }

    if (parseResult.slots.length === 0) {
      return NextResponse.json(
        { error: "No availability slots found in file", warnings: parseResult.warnings },
        { status: 400 }
      )
    }

    // Match tutors by username in one query
    const tutorIdMap: Record<string, string> = {} // username -> tutor_id
    const unmatchedUsernames: string[] = []
    const createdTutors: string[] = []

    const { data: existingTutors, error: lookupError } = await supabase
      .from("tutors")
      .select("tutor_id, username")
      .in("username", parseResult.tutors)
    if (lookupError) {
      return serverError("Upload tutor lookup error", lookupError, "Failed to match tutors")
    }
    for (const t of existingTutors || []) {
      if (t.username) tutorIdMap[t.username] = t.tutor_id
    }

    // Create tutors that are not in the database yet (name defaults to the username)
    for (const username of parseResult.tutors) {
      if (tutorIdMap[username]) continue
      const { data: newTutor, error: createError } = await supabase
        .from("tutors")
        .insert({ tutor_name: username, username, role: 'tutor' })
        .select("tutor_id")
        .single()

      if (createError || !newTutor) {
        console.error(`Failed to create tutor for username ${username}:`, createError)
        unmatchedUsernames.push(username)
      } else {
        tutorIdMap[username] = newTutor.tutor_id
        createdTutors.push(username)
      }
    }

    const slotsToInsert = parseResult.slots
      .filter(slot => tutorIdMap[slot.tutorId])
      .map(slot => ({
        tutor_id: tutorIdMap[slot.tutorId],
        day_of_week: slot.dayOfWeek,
        start_time: slot.startTime,
        end_time: slot.endTime,
        is_available: true,
      }))

    if (slotsToInsert.length === 0) {
      return NextResponse.json(
        {
          error: "No valid slots to insert",
          tutorsFound: parseResult.tutors.length,
          warnings: parseResult.warnings,
        },
        { status: 400 }
      )
    }

    // Replace existing availability for these tutors. Abort if this fails, otherwise
    // the import would stack duplicates on top of the old schedule.
    const tutorUUIDs = Object.values(tutorIdMap)
    const { data: oldSlots, error: oldError } = await supabase
      .from("tutor_availability")
      .select("availability_id")
      .in("tutor_id", tutorUUIDs)
      .eq("is_available", true)
    if (oldError) {
      return serverError("Upload old slot lookup error", oldError, "Failed to replace existing schedules")
    }
    try {
      await removeAvailability(supabase, (oldSlots || []).map((s: { availability_id: string }) => s.availability_id))
    } catch (deleteError) {
      return serverError("Upload delete error", deleteError, "Failed to replace existing schedules")
    }

    let slotsCreated = 0
    for (let i = 0; i < slotsToInsert.length; i += INSERT_BATCH) {
      const batch = slotsToInsert.slice(i, i + INSERT_BATCH)
      const { data: inserted, error: insertError } = await supabase
        .from("tutor_availability")
        .insert(batch)
        .select("availability_id")
      if (insertError) {
        console.error("Upload insert error:", insertError)
        return NextResponse.json(
          {
            error: slotsCreated > 0
              ? `Import stopped part-way: ${slotsCreated} of ${slotsToInsert.length} slots were saved. Please re-upload the file.`
              : "Failed to save availability slots",
          },
          { status: 500 }
        )
      }
      slotsCreated += inserted?.length || 0
    }

    const allWarnings = [...parseResult.warnings]
    if (createdTutors.length > 0) {
      allWarnings.push(`${createdTutors.length} new tutor(s) created: ${createdTutors.join(', ')}`)
    }
    if (unmatchedUsernames.length > 0) {
      allWarnings.push(`${unmatchedUsernames.length} username(s) could not be created: ${unmatchedUsernames.join(', ')}`)
    }

    return NextResponse.json({
      success: true,
      tutorsMatched: Object.keys(tutorIdMap).length - createdTutors.length,
      tutorsCreated: createdTutors.length,
      tutorsNotMatched: unmatchedUsernames.length,
      slotsCreated,
      tutors: parseResult.tutors,
      matchedTutors: Object.keys(tutorIdMap).filter(u => !createdTutors.includes(u)),
      createdTutors,
      unmatchedUsernames,
      warnings: allWarnings,
    })
  } catch (error) {
    return serverError("Schedule upload error", error, "An error occurred during file upload")
  }
}
