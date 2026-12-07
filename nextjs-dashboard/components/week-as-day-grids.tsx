"use client"

import { useState, useEffect } from "react"
import { Card, CardContent } from "@/components/ui/card"
import { Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { format, parseISO } from "date-fns"

/** Same as ScheduleGrid: "Feb. 16: Monday" */
function formatDateHeader(dateString: string): string {
  try {
    const date = parseISO(dateString)
    const dayName = format(date, "EEEE")
    const monthDay = format(date, "MMM. d")
    return `${monthDay}: ${dayName}`
  } catch {
    return dateString
  }
}

/** Same as ScheduleGrid: "8:00 am", "12:00 pm" */
function formatTimeLabel(hour: number): string {
  const period = hour >= 12 ? "pm" : "am"
  const displayHour = hour > 12 ? hour - 12 : hour === 0 ? 12 : hour
  return `${displayHour}:00 ${period}`
}

interface Tutor {
  tutor_id: string
  tutor_name: string
}

interface Day {
  date: string
  label: string
  dayOfWeek: number
}

export interface AppointmentDetail {
  appointment_id: string
  tutor_id: string
  tutor_name: string | null
  student_name: string
  student_email: string | null
  course_name: string | null
  course_code: string | null
  start_time: string
  end_time: string
  status: string
  is_online: boolean | null
  is_walk_in: boolean | null
  notes: string | null
  /** Someone else's booking: details hidden by the API, cannot be opened */
  is_restricted?: boolean
  can_edit?: boolean
  can_use_staff_tools?: boolean
}

interface WeekData {
  week_start: string
  week_end: string
  week_label: string
  tutors: Tutor[]
  days: Day[]
  hours: number[]
  slotStatus: Record<string, "available" | "booked">
  slotAppointments: Record<string, AppointmentDetail>
}

interface WeekAsDayGridsProps {
  weekStart: string
  staffFilter?: string
  courseFilter?: string
  meetingTypeFilter?: string
  apiPath?: string
  onSlotClick?: (tutorId: string, tutorName: string, date: string, hour: number) => void
  onBookedSlotClick?: (appointment: AppointmentDetail, tutorName: string, date: string, hour: number) => void
}

const slotKey = (tutorId: string, dateStr: string, hour: number) =>
  `${tutorId}|${dateStr}|${hour}`

/** Cell colors for a booked slot, by appointment status */
function bookedCellClass(apt: AppointmentDetail | undefined): string {
  if (!apt || apt.is_restricted) return "bg-stone-300 text-stone-700 cursor-not-allowed"
  if (apt.is_walk_in) return "bg-stone-200 text-stone-700 border-dashed border-stone-400 hover:bg-stone-300 cursor-pointer"
  if (apt.status === "completed") return "bg-brand-700 text-white hover:bg-brand-800 cursor-pointer"
  return "bg-brand-100 text-brand-800 hover:bg-brand-200 cursor-pointer"
}

export function ScheduleLegend() {
  const item = (cls: string, label: string) => (
    <span className="inline-flex items-center gap-1.5">
      <span className={cn("inline-block h-3.5 w-5 rounded-sm border", cls)} />
      {label}
    </span>
  )
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
      {item("bg-white border-stone-300", "Available")}
      {item("bg-brand-100 border-brand-200", "Booked (yours)")}
      {item("bg-brand-700 border-brand-700", "Completed")}
      {item("bg-stone-300 border-stone-300", "Booked")}
      {item("bg-stone-100 border-stone-200", "Unavailable / past")}
    </div>
  )
}

export function WeekAsDayGrids({
  weekStart,
  staffFilter = "all",
  courseFilter = "all",
  meetingTypeFilter = "all",
  apiPath = "/api/scheduling/schedule-week",
  onSlotClick,
  onBookedSlotClick,
}: WeekAsDayGridsProps) {
  const [data, setData] = useState<WeekData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(null)
    const params = new URLSearchParams({ week_start: weekStart })
    if (meetingTypeFilter && meetingTypeFilter !== "all") {
      params.set("meeting_type", meetingTypeFilter)
    }
    if (courseFilter && courseFilter !== "all") {
      let raw = courseFilter
      let instructor = ""
      const instrMarker = "|instr:"
      const instrIdx = raw.indexOf(instrMarker)
      if (instrIdx >= 0) {
        instructor = raw.slice(instrIdx + instrMarker.length)
        raw = raw.slice(0, instrIdx)
      }

      if (raw.startsWith("name:")) {
        params.set("focus_name", raw.slice("name:".length))
      } else {
        // raw is a course_code (e.g. "BCOR105")
        params.set("course_code", raw)
      }

      if (instructor) {
        params.set("instructor", instructor)
      }
    }
    fetch(`${apiPath}?${params.toString()}`)
      .then(async (res) => {
        const json = await res.json().catch(() => null)
        if (!res.ok) {
          throw new Error(json?.error || `Failed to load schedule (${res.status})`)
        }
        return json
      })
      .then((json) => {
        if (!cancelled) setData(json)
      })
      .catch((err: Error) => {
        if (!cancelled) {
          setData(null)
          setError(err.message || "Failed to load schedule.")
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [apiPath, weekStart, meetingTypeFilter, courseFilter, reloadKey])

  const tutors = data?.tutors ?? []
  const days = data?.days ?? []
  const hours = data?.hours ?? []
  const slotStatus = data?.slotStatus ?? {}
  const slotAppointments = data?.slotAppointments ?? {}

  // Does this tutor have any slot (available or booked) on this day?
  const hasAnySlotForDay = (tutorId: string, dateStr: string) =>
    hours.some((hour) => {
      const key = slotKey(tutorId, dateStr, hour)
      return slotStatus[key] !== undefined
    })

  const filteredTutors =
    staffFilter === "all" ? tutors : tutors.filter((t) => t.tutor_id === staffFilter)

  if (loading) {
    return (
      <Card>
        <CardContent className="py-12">
          <div className="flex items-center justify-center gap-2 text-muted-foreground">
            <Loader2 className="h-6 w-6 animate-spin" />
            Loading schedule...
          </div>
        </CardContent>
      </Card>
    )
  }

  if (!data) {
    return (
      <Card>
        <CardContent className="py-12 flex flex-col items-center gap-3">
          <p className="text-center text-destructive">{error || "Failed to load schedule."}</p>
          <Button variant="outline" size="sm" onClick={() => setReloadKey((k) => k + 1)}>
            Try again
          </Button>
        </CardContent>
      </Card>
    )
  }

  const now = new Date()

  return (
    <div className="space-y-6">
      <ScheduleLegend />
      {filteredTutors.length > 0 && days.map((day) => {
        const tutorsForDay = filteredTutors.filter((tutor) =>
          hasAnySlotForDay(tutor.tutor_id, day.date)
        )
        return (
        <Card key={day.date} className="overflow-hidden">
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse min-w-[600px] text-sm">
                <thead>
                  <tr>
                    <th className="border border-border bg-primary text-primary-foreground px-3 py-2.5 text-left font-semibold sticky left-0 z-10 min-w-[160px]">
                      {formatDateHeader(day.date)}
                    </th>
                    {hours.map((hour) => (
                      <th
                        key={hour}
                        className="border border-border bg-primary text-primary-foreground px-3 py-2.5 text-center font-medium min-w-[100px]"
                      >
                        {formatTimeLabel(hour)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {tutorsForDay.length === 0 && (
                    <tr>
                      <td colSpan={hours.length + 1} className="border border-border px-3 py-4 text-center text-muted-foreground">
                        No tutors scheduled this day.
                      </td>
                    </tr>
                  )}
                  {tutorsForDay.map((tutor) => (
                    <tr key={tutor.tutor_id}>
                      <td className="border border-border bg-muted px-3 py-2.5 font-medium sticky left-0 z-10">
                        {tutor.tutor_name}
                      </td>
                      {hours.map((hour) => {
                        const key = slotKey(tutor.tutor_id, day.date, hour)
                        const status = slotStatus[key]
                        const appointment = slotAppointments[key]
                        const isBooked = status === "booked"
                        const isRestricted = isBooked && (appointment?.is_restricted === true || !appointment?.appointment_id)

                        // Slots that have already started can't be booked
                        const slotDate = parseISO(day.date)
                        slotDate.setHours(hour, 0, 0, 0)
                        const isPast = slotDate < now
                        const isAvailable = status === "available" && !isPast

                        let cellClass = "border border-border px-2 py-2 h-11 text-xs transition-colors "
                        if (isBooked) {
                          cellClass += bookedCellClass(isRestricted ? undefined : appointment)
                        } else if (isAvailable) {
                          cellClass += "bg-white hover:bg-brand-50 cursor-pointer"
                        } else {
                          cellClass += "bg-stone-100 cursor-not-allowed"
                        }

                        const title = isAvailable
                          ? `Available - ${formatTimeLabel(hour)}`
                          : isRestricted
                            ? "Booked"
                            : isBooked
                              ? `Booked - ${appointment?.student_name ?? "Click for details"}`
                              : status === "available"
                                ? "Past time slot - unavailable"
                                : "Not available"

                        const clickable = (isAvailable && !!onSlotClick) || (isBooked && !isRestricted && !!onBookedSlotClick)

                        const handleClick = () => {
                          if (isAvailable && onSlotClick) {
                            onSlotClick(tutor.tutor_id, tutor.tutor_name, day.date, hour)
                          } else if (isBooked && !isRestricted && onBookedSlotClick && appointment) {
                            onBookedSlotClick(appointment, tutor.tutor_name, day.date, hour)
                          }
                        }

                        return (
                          <td
                            key={hour}
                            className={cellClass}
                            title={title}
                            onClick={clickable ? handleClick : undefined}
                            role={clickable ? "button" : undefined}
                            tabIndex={clickable ? 0 : undefined}
                            aria-label={title}
                            onKeyDown={clickable ? (e) => {
                              if (e.key === "Enter" || e.key === " ") {
                                e.preventDefault()
                                handleClick()
                              }
                            } : undefined}
                          >
                            {isBooked && (
                              <span className={cn("block truncate", appointment?.status === "cancelled" && "line-through")}>
                                {isRestricted ? "Booked" : appointment?.student_name}
                              </span>
                            )}
                          </td>
                        )
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )})}
      {filteredTutors.length === 0 && (
        <Card>
          <CardContent className="py-8 text-center text-muted-foreground">
            No tutors match the selected filters this week.
          </CardContent>
        </Card>
      )}
    </div>
  )
}
