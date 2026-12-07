import { NextRequest, NextResponse } from "next/server"
import { createServerClient } from "@/lib/supabase-server"
import { requireFullAccess, requireAuth, authErrorStatus } from "@/lib/auth"
import { dbError, serverError } from "../_shared"

/**
 * Create a new tutor
 * POST /api/scheduling/tutors
 * Requires: admin or project manager role
 */
export async function POST(request: NextRequest) {
  try {
    // Require full access (admin or project manager)
    await requireFullAccess()
  } catch (error) {
    return NextResponse.json(
      { error: "Admin or project manager role required" },
      { status: authErrorStatus(error) }
    )
  }

  try {
    const supabase = await createServerClient()
    if (!supabase) {
      return NextResponse.json({ error: "Database connection failed" }, { status: 500 })
    }

    let body: { tutor_name?: unknown }
    try {
      body = await request.json()
    } catch {
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 })
    }
    const tutor_name = body?.tutor_name

    if (!tutor_name || typeof tutor_name !== "string" || !tutor_name.trim() || tutor_name.trim().length > 255) {
      return NextResponse.json({ error: "Missing or invalid tutor_name" }, { status: 400 })
    }

    const { data, error } = await supabase
      .from("tutors")
      .insert({ tutor_name: tutor_name.trim() })
      .select("tutor_id, tutor_name")
      .single()

    if (error) {
      if (error.code === "23505") {
        return NextResponse.json({ error: "A tutor with this name already exists" }, { status: 409 })
      }
      return dbError("POST tutors", error)
    }

    return NextResponse.json({ tutor: data, created: true })
  } catch (error) {
    return serverError("tutors", error)
  }
}

/**
 * Get all tutors
 * GET /api/scheduling/tutors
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

    const { data: tutors, error } = await supabase
      .from("tutors")
      .select("tutor_id, tutor_name")
      .order("tutor_name")

    if (error) {
      return dbError("GET tutors", error)
    }

    return NextResponse.json({
      tutors: tutors || [],
      count: tutors?.length || 0
    })
  } catch (error) {
    return serverError("tutors", error)
  }
}

