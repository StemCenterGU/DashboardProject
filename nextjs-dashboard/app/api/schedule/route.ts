import { NextRequest, NextResponse } from "next/server"
import { createServerClient } from "@/lib/supabase-server"
import { requirePermission, hasPermissionCheck, authErrorStatus } from "@/lib/auth"
import { getOwnTutorIds, serverError } from "./_shared"

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

/**
 * Get tutor availability schedules
 * GET /api/schedule
 * Query parameters:
 * - viewMode: 'own' | 'all' (default: 'all' for oversight roles, 'own' otherwise)
 * - role: filter by the tutor's position in the tutors table (e.g. 'lead_tutor'), 'all' view only
 *
 * Requires: VIEW_OWN_SCHEDULE (staff). 'all' also requires VIEW_ALL_SCHEDULES.
 *
 * Returns schedules grouped by tutor and day, plus the caller's own tutor ids so the
 * UI only offers edit controls the API will accept.
 */
export async function GET(request: NextRequest) {
  let user
  try {
    user = await requirePermission('VIEW_OWN_SCHEDULE')
  } catch (error) {
    const status = authErrorStatus(error)
    return NextResponse.json(
      { error: status === 401 ? "Authentication required" : "You do not have access to schedules" },
      { status }
    )
  }

  try {
    const supabase = await createServerClient()
    if (!supabase) {
      return NextResponse.json({ error: "Database connection failed" }, { status: 500 })
    }

    const { searchParams } = new URL(request.url)
    const roleFilter = searchParams.get('role')
    const viewModeParam = searchParams.get('viewMode')
    const viewMode = viewModeParam === 'own' || viewModeParam === 'all' ? viewModeParam : null

    const canViewAll = hasPermissionCheck(user, 'VIEW_ALL_SCHEDULES')
    const canEditAll = hasPermissionCheck(user, 'EDIT_ALL_SCHEDULES')
    const ownTutorIds = await getOwnTutorIds(user)

    if (viewMode === 'all' && !canViewAll) {
      return NextResponse.json(
        { error: "Permission denied - cannot view all schedules" },
        { status: 403 }
      )
    }

    const showOwn = viewMode === 'own' || (!viewMode && !canViewAll)

    if (showOwn && ownTutorIds.length === 0) {
      return NextResponse.json({
        schedules: [],
        totalTutors: 0,
        totalSlots: 0,
        viewMode: 'own',
        canViewAll,
        canEditAll,
        ownTutorIds,
        noTutorProfile: true,
        message: "No tutor profile is linked to your account",
      })
    }

    // Availability
    let availabilityQuery = supabase
      .from("tutor_availability")
      .select("availability_id, tutor_id, day_of_week, start_time, end_time, created_at, updated_at")
      .eq("is_available", true)

    if (showOwn) {
      availabilityQuery = availabilityQuery.in("tutor_id", ownTutorIds)
    }

    const { data: availability, error: availError } = await availabilityQuery
      .order("tutor_id")
      .order("day_of_week")
      .order("start_time")

    if (availError) {
      return serverError("Availability query error", availError, "Failed to load schedules")
    }

    // Tutors
    let tutorsQuery = supabase
      .from("tutors")
      .select("tutor_id, tutor_name, username, role")
      .order("tutor_name")

    if (showOwn) {
      tutorsQuery = tutorsQuery.in("tutor_id", ownTutorIds)
    } else if (roleFilter) {
      tutorsQuery = tutorsQuery.eq("role", roleFilter)
    }

    const { data: tutors, error: tutorsError } = await tutorsQuery

    if (tutorsError) {
      return serverError("Tutors query error", tutorsError, "Failed to load tutor information")
    }

    const tutorMap: Record<string, { name: string; role: string }> = {}
    for (const tutor of tutors || []) {
      tutorMap[tutor.tutor_id] = { name: tutor.tutor_name, role: tutor.role || 'tutor' }
    }

    // Group by tutor, then by day
    const grouped: Record<string, any> = {}
    let totalSlots = 0

    for (const slot of availability || []) {
      const tutor = tutorMap[slot.tutor_id]
      // Skip availability for tutors outside the filtered list (or orphaned rows)
      if (!tutor) continue

      const dayName = DAY_NAMES[slot.day_of_week]
      if (!dayName) continue

      if (!grouped[slot.tutor_id]) {
        grouped[slot.tutor_id] = {
          tutorId: slot.tutor_id,
          tutorName: tutor.name,
          role: tutor.role,
          days: {},
          totalSlots: 0,
        }
      }

      if (!grouped[slot.tutor_id].days[dayName]) {
        grouped[slot.tutor_id].days[dayName] = []
      }

      grouped[slot.tutor_id].days[dayName].push({
        id: slot.availability_id,
        dayOfWeek: slot.day_of_week,
        dayName,
        startTime: slot.start_time,
        endTime: slot.end_time,
        createdAt: slot.created_at,
        updatedAt: slot.updated_at,
      })

      grouped[slot.tutor_id].totalSlots++
      totalSlots++
    }

    let schedules = Object.values(grouped)

    // Own view: always show the caller's tutor profile(s), even with zero slots,
    // so they can add availability to an empty schedule
    if (showOwn) {
      for (const tutor of tutors || []) {
        if (!grouped[tutor.tutor_id]) {
          schedules.push({
            tutorId: tutor.tutor_id,
            tutorName: tutor.tutor_name,
            role: tutor.role || 'tutor',
            days: {},
            totalSlots: 0,
            isEmpty: true,
          })
        }
      }
    }

    schedules = schedules.sort((a: any, b: any) => String(a.tutorName).localeCompare(String(b.tutorName)))

    return NextResponse.json({
      schedules,
      totalTutors: schedules.length,
      totalSlots,
      viewMode: showOwn ? 'own' : 'all',
      canViewAll,
      canEditAll,
      ownTutorIds,
    })
  } catch (error) {
    return serverError("Get schedules error", error, "An error occurred while fetching schedules")
  }
}
