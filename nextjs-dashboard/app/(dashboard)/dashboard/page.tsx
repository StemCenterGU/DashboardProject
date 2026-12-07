"use client"

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { StatsCard } from "@/components/dashboard"
import { Calendar, Users, BookOpen, Clock, Loader2, AlertCircle } from "lucide-react"
import Link from "next/link"
import { useCallback, useEffect, useState } from "react"

interface DashboardStats {
  total_appointments: number
  total_hours: number
  unique_tutors: number
  unique_courses: number
  active_courses?: number
  active_tutors: number
}

interface RecentActivity {
  appointment_id?: string
  date: string
  tutor_name: string
  student_name: string
  start_time: string
  end_time: string
  status: string
  course_name: string
}

interface DashboardAlert {
  type: string
  title: string
  message: string
}

/** "14:30:00" -> "2:30 PM" */
function formatTime(time: string | null | undefined): string {
  if (!time) return ""
  const [h, m] = time.split(":").map(Number)
  if (!Number.isFinite(h) || !Number.isFinite(m)) return time
  const suffix = h >= 12 ? "PM" : "AM"
  const hour12 = h % 12 === 0 ? 12 : h % 12
  return `${hour12}:${String(m).padStart(2, "0")} ${suffix}`
}

/** "2025-03-04" -> "Mar 4, 2025" without timezone shifting */
function formatDate(date: string | null | undefined): string {
  if (!date) return ""
  const [y, m, d] = date.split("T")[0].split("-").map(Number)
  if (!y || !m || !d) return date
  return new Date(y, m - 1, d).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })
}

function formatStatus(status: string): string {
  return status.split("_").map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(" ")
}

export default function DashboardPage() {
  const [stats, setStats] = useState<DashboardStats | null>(null)
  const [recentActivity, setRecentActivity] = useState<RecentActivity[]>([])
  const [alerts, setAlerts] = useState<DashboardAlert[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetchDashboardData = useCallback(async (signal?: AbortSignal) => {
    setLoading(true)
    setError(null)
    try {
      const response = await fetch("/api/dashboard-data", { signal })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) {
        throw new Error(
          response.status === 401 ? "Your session has expired. Please sign in again." :
          response.status === 403 ? "You do not have access to the dashboard." :
          data.error || "Failed to load dashboard data"
        )
      }
      setStats(data.summary ?? null)
      setRecentActivity(Array.isArray(data.logs_for_collapsible_view) ? data.logs_for_collapsible_view : [])
      setAlerts(Array.isArray(data.alerts) ? data.alerts : [])
    } catch (err) {
      if ((err as Error).name === "AbortError") return
      setError((err as Error).message || "Failed to load dashboard data")
    } finally {
      if (!signal?.aborted) setLoading(false)
    }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    fetchDashboardData(controller.signal)
    return () => controller.abort()
  }, [fetchDashboardData])

  const hasNoAppointments = !loading && !error && stats !== null && stats.total_appointments === 0

  return (
    <div className="container mx-auto space-y-6 p-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Dashboard</h1>
        <p className="text-muted-foreground">Overview of tutoring activity across the center.</p>
      </div>

      {error && (
        <Card className="border-destructive/40">
          <CardContent className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2 text-sm text-destructive">
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              {error}
            </div>
            <Button variant="outline" size="sm" onClick={() => fetchDashboardData()}>
              Retry
            </Button>
          </CardContent>
        </Card>
      )}

      {alerts.length > 0 && (
        <div className="space-y-2">
          {alerts.map(alert => (
            <div
              key={alert.title}
              className="flex items-start gap-2 rounded-md border border-brand-200 bg-brand-50 px-4 py-3 text-sm text-brand-900"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-brand-700" aria-hidden="true" />
              <div>
                <p className="font-medium">{alert.title}</p>
                <p className="text-brand-800">{alert.message}</p>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <StatsCard
          title="Total Appointments"
          icon={Calendar}
          loading={loading}
          value={error && !stats ? null : stats?.total_appointments ?? 0}
          description={hasNoAppointments ? "No appointments recorded yet" : "All recorded appointments"}
        />
        <StatsCard
          title="Active Tutors"
          icon={Users}
          loading={loading}
          value={error && !stats ? null : stats?.active_tutors ?? stats?.unique_tutors ?? 0}
          description="Tutors with at least one appointment"
        />
        <StatsCard
          title="Courses"
          icon={BookOpen}
          loading={loading}
          value={error && !stats ? null : stats?.active_courses ?? stats?.unique_courses ?? 0}
          description={
            stats && stats.active_courses !== undefined
              ? `${stats.unique_courses} with appointments`
              : "Courses offered"
          }
        />
        <StatsCard
          title="Total Hours"
          icon={Clock}
          loading={loading}
          value={error && !stats ? null : Math.round(stats?.total_hours ?? 0)}
          description="Scheduled tutoring hours"
        />
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Recent Activity</CardTitle>
            <CardDescription>Latest appointments up to today</CardDescription>
          </CardHeader>
          <CardContent>
            {loading ? (
              <div className="flex items-center justify-center py-8">
                <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" aria-label="Loading" />
              </div>
            ) : recentActivity.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">
                {error ? "Recent activity could not be loaded." : "No recent activity"}
              </p>
            ) : (
              <ul className="divide-y">
                {recentActivity.slice(0, 5).map((activity, index) => (
                  <li
                    key={activity.appointment_id ?? `${activity.date}-${activity.start_time}-${index}`}
                    className="flex items-center justify-between gap-4 py-2 first:pt-0 last:pb-0"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{activity.student_name}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        {activity.tutor_name} · {activity.course_name || "No course"}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="text-xs font-medium">{formatDate(activity.date)}</p>
                      <p className="text-xs text-muted-foreground">
                        {formatTime(activity.start_time)}–{formatTime(activity.end_time)}
                      </p>
                      <p className={`text-xs ${["cancelled", "missed", "no_show"].includes(activity.status) ? "text-destructive" : "text-muted-foreground"}`}>
                        {formatStatus(activity.status)}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Quick Actions</CardTitle>
            <CardDescription>Common tasks and shortcuts</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-2">
            <Button asChild className="w-full" variant="outline">
              <Link href="/scheduling">Schedule Appointment</Link>
            </Button>
            <Button asChild className="w-full" variant="outline">
              <Link href="/calendar">View Calendar</Link>
            </Button>
            <Button asChild className="w-full" variant="outline">
              <Link href="/charts">View Analytics</Link>
            </Button>
            <Button asChild className="w-full" variant="outline">
              <Link href="/profile">Manage Profile</Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
