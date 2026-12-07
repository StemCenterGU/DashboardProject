"use client"

import { useState, useEffect } from "react"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Loader2 } from "lucide-react"
import { addMinutesClamped, timeToMinutes } from "@/lib/scheduleParser"

interface SlotAddDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  tutorId: string
  tutorName: string
  /** Optional preset day (0-6) and start time ("HH:MM") */
  defaultDayOfWeek?: number
  defaultStartTime?: string
  onAdd: (data: {
    tutor_id: string
    day_of_week: number
    start_time: string
    end_time: string
  }) => Promise<void>
}

export const DAY_OPTIONS = [
  { value: 0, label: "Sunday" },
  { value: 1, label: "Monday" },
  { value: 2, label: "Tuesday" },
  { value: 3, label: "Wednesday" },
  { value: 4, label: "Thursday" },
  { value: 5, label: "Friday" },
  { value: 6, label: "Saturday" },
]

const SELECT_CLASS =
  "w-full mt-1 h-10 rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus:outline-none focus:ring-2 focus:ring-ring"

export function SlotAddDialog({
  open,
  onOpenChange,
  tutorId,
  tutorName,
  defaultDayOfWeek,
  defaultStartTime,
  onAdd,
}: SlotAddDialogProps) {
  const [dayOfWeek, setDayOfWeek] = useState(1)
  const [startTime, setStartTime] = useState("14:00")
  const [endTime, setEndTime] = useState("15:00")
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Reset form when dialog opens
  useEffect(() => {
    if (open) {
      const start = defaultStartTime || "14:00"
      setDayOfWeek(defaultDayOfWeek ?? 1)
      setStartTime(start)
      setEndTime(addMinutesClamped(start, 60))
      setError(null)
    }
  }, [open, defaultDayOfWeek, defaultStartTime])

  // Keep the end time one hour after the start time (clamped to the same day)
  const handleStartTimeChange = (newStartTime: string) => {
    setStartTime(newStartTime)
    if (newStartTime) {
      setEndTime(addMinutesClamped(newStartTime, 60))
    }
  }

  const duration = startTime && endTime ? timeToMinutes(endTime) - timeToMinutes(startTime) : 0

  const handleAdd = async () => {
    if (loading) return
    setError(null)

    if (!startTime || !endTime) {
      setError("Please fill in all fields")
      return
    }
    if (duration <= 0) {
      setError("End time must be after start time")
      return
    }

    setLoading(true)
    try {
      await onAdd({
        tutor_id: tutorId,
        day_of_week: dayOfWeek,
        start_time: `${startTime}:00`,
        end_time: `${endTime}:00`,
      })
      onOpenChange(false)
    } catch (err: any) {
      setError(err?.message || "Failed to add slot")
    } finally {
      setLoading(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !loading && onOpenChange(next)}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Add Time Slot</DialogTitle>
          <DialogDescription>Tutor: {tutorName}</DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div>
            <Label htmlFor="add-day">Day of week</Label>
            <select
              id="add-day"
              value={dayOfWeek}
              onChange={(e) => setDayOfWeek(parseInt(e.target.value, 10))}
              className={SELECT_CLASS}
            >
              {DAY_OPTIONS.map((day) => (
                <option key={day.value} value={day.value}>{day.label}</option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor="add-start">Start time</Label>
              <Input
                id="add-start"
                type="time"
                value={startTime}
                onChange={(e) => handleStartTimeChange(e.target.value)}
                className="mt-1"
                required
              />
            </div>
            <div>
              <Label htmlFor="add-end">End time</Label>
              <Input
                id="add-end"
                type="time"
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                className="mt-1"
                required
              />
            </div>
          </div>
          <p className="text-xs text-muted-foreground">
            End time follows the start time by one hour. Slots are normally one hour long
            {duration > 0 && duration !== 60 ? ` (this one is ${duration} minutes)` : ''}.
          </p>

          {error && (
            <div className="rounded-md border border-destructive/30 bg-destructive/10 p-3">
              <p className="text-sm text-destructive">{error}</p>
            </div>
          )}
        </div>

        <DialogFooter className="gap-2">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={loading}>
            Cancel
          </Button>
          <Button type="button" onClick={handleAdd} disabled={loading}>
            {loading ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Adding...
              </>
            ) : (
              "Add Slot"
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
