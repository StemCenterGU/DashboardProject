"use client"

import { useMemo } from "react"

interface TimeSlot {
  time: string // "14:00"
  displayTime: string // "2:00 PM"
}

interface TutorSchedule {
  tutorId: string
  tutorName: string
  role: string
  days: {
    [dayName: string]: Array<{
      id: string
      dayOfWeek: number
      dayName: string
      startTime: string
      endTime: string
    }>
  }
  totalSlots: number
}

interface GridCell {
  days: number[] // 0=Sunday ... 6=Saturday
}

interface ExcelGridProps {
  schedules: TutorSchedule[]
  /** time is "HH:MM" (24-hour); displayTime is "2:00 PM" */
  onCellClick?: (tutorId: string, tutorName: string, displayTime: string, days: number[], time: string) => void
  emptyMessage?: string
}

const DAY_ABBREVIATIONS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

export default function TutorSchedulesExcelGrid({ schedules, onCellClick, emptyMessage }: ExcelGridProps) {
  // 2 PM - 8 PM, 1-hour rows (last row is 7-8 PM)
  const timeSlots = useMemo<TimeSlot[]>(() => {
    const slots: TimeSlot[] = []
    for (let hour = 14; hour <= 19; hour++) {
      const time = `${hour.toString().padStart(2, '0')}:00`
      const displayHour = hour % 12 === 0 ? 12 : hour % 12
      const period = hour >= 12 ? 'PM' : 'AM'
      slots.push({ time, displayTime: `${displayHour}:00 ${period}` })
    }
    return slots
  }, [])

  // [time][tutorId] = cell
  const gridData = useMemo<Record<string, Record<string, GridCell>>>(() => {
    const grid: Record<string, Record<string, GridCell>> = {}

    timeSlots.forEach(slot => {
      grid[slot.time] = {}
      schedules.forEach(tutor => {
        grid[slot.time][tutor.tutorId] = { days: [] }
      })
    })

    schedules.forEach(tutor => {
      Object.values(tutor.days).forEach((slots) => {
        slots.forEach(slot => {
          const startTime = slot.startTime.substring(0, 5)
          const endTime = slot.endTime.substring(0, 5)

          // A slot covers every hour row that starts inside [start, end)
          timeSlots.forEach(timeSlot => {
            if (timeSlot.time >= startTime && timeSlot.time < endTime) {
              const cell = grid[timeSlot.time][tutor.tutorId]
              if (!cell.days.includes(slot.dayOfWeek)) {
                cell.days.push(slot.dayOfWeek)
              }
            }
          })
        })
      })
    })

    // Always list days Sunday -> Saturday
    Object.values(grid).forEach(row => Object.values(row).forEach(cell => cell.days.sort((a, b) => a - b)))

    return grid
  }, [schedules, timeSlots])

  if (schedules.length === 0) {
    return (
      <div className="flex h-48 items-center justify-center rounded-md border border-dashed border-border">
        <p className="text-sm text-muted-foreground">{emptyMessage || 'No schedules found'}</p>
      </div>
    )
  }

  const interactive = !!onCellClick

  return (
    <div className="overflow-auto rounded-md border border-border">
      <table className="min-w-full bg-card text-sm">
        <thead className="sticky top-0 z-10">
          <tr>
            <th className="sticky left-0 z-20 border-r border-brand-800 bg-primary px-4 py-3 text-left font-semibold text-primary-foreground">
              Time
            </th>
            {schedules.map(tutor => (
              <th
                key={tutor.tutorId}
                className="min-w-[120px] border-l border-brand-800 bg-primary px-4 py-3 text-center font-semibold text-primary-foreground"
              >
                <div className="flex flex-col">
                  <span>{tutor.tutorName}</span>
                  <span className="mt-0.5 text-xs font-normal opacity-80">
                    {tutor.totalSlots} {tutor.totalSlots === 1 ? 'slot' : 'slots'}
                  </span>
                </div>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {timeSlots.map((timeSlot, rowIndex) => (
            <tr key={timeSlot.time} className={rowIndex % 2 === 0 ? 'bg-card' : 'bg-muted/40'}>
              <td className="sticky left-0 z-10 whitespace-nowrap border-r border-border bg-secondary px-4 py-2 font-medium text-foreground">
                {timeSlot.displayTime}
              </td>
              {schedules.map(tutor => {
                const cell = gridData[timeSlot.time][tutor.tutorId]
                const hasAvailability = cell.days.length > 0
                const label = cell.days.map(d => DAY_ABBREVIATIONS[d]).join(', ')

                return (
                  <td
                    key={`${timeSlot.time}-${tutor.tutorId}`}
                    onClick={interactive ? () => onCellClick!(tutor.tutorId, tutor.tutorName, timeSlot.displayTime, cell.days, timeSlot.time) : undefined}
                    className={`border-l border-border px-2 py-2 text-center text-xs transition-colors ${
                      hasAvailability ? 'bg-brand-50 font-medium text-brand-900' : 'text-muted-foreground/50'
                    } ${interactive ? 'cursor-pointer hover:bg-brand-100' : ''}`}
                    title={
                      interactive
                        ? hasAvailability ? `Click to edit: ${label}` : 'Click to add availability'
                        : label || undefined
                    }
                  >
                    {hasAvailability ? label : '-'}
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
