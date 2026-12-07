"use client"

import { useState, useEffect } from "react"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Loader2 } from "lucide-react"
import { addMinutesClamped, timeToMinutes } from "@/lib/scheduleParser"
import { DAY_OPTIONS } from "./SlotAddDialog"

interface SlotEditDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  slot: {
    id: string
    tutorName: string
    dayOfWeek: number
    dayName: string
    startTime: string
    endTime: string
  } | null
  onSave: (slotId: string, updates: {
    day_of_week?: number
    start_time?: string
    end_time?: string
  }) => Promise<void>
}

const SELECT_CLASS =
  "w-full mt-1 h-10 rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus:outline-none focus:ring-2 focus:ring-ring"

export function SlotEditDialog({ open, onOpenChange, slot, onSave }: SlotEditDialogProps) {
  const [dayOfWeek, setDayOfWeek] = useState(0)
  const [startTime, setStartTime] = useState("")
  const [endTime, setEndTime] = useState("")
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Re-initialize every time the dialog opens, not only when the slot object changes
  useEffect(() => {
    if (slot && open) {
      setDayOfWeek(slot.dayOfWeek)
      setStartTime(slot.startTime.substring(0, 5))
      setEndTime(slot.endTime.substring(0, 5))
      setError(null)
    }
  }, [slot, open])

  const handleStartTimeChange = (newStartTime: string) => {
    setStartTime(newStartTime)
    if (newStartTime) {
      setEndTime(addMinutesClamped(newStartTime, 60))
    }
  }

  const duration = startTime && endTime ? timeToMinutes(endTime) - timeToMinutes(startTime) : 0

  const handleSave = async () => {
    if (!slot || loading) return
    setError(null)

    if (!startTime || !endTime) {
      setError("Please fill in all fields")
      return
    }
    if (duration <= 0) {
      setError("End time must be after start time")
      return
    }

    const updates: { day_of_week?: number; start_time?: string; end_time?: string } = {}
    if (dayOfWeek !== slot.dayOfWeek) updates.day_of_week = dayOfWeek
    if (startTime !== slot.startTime.substring(0, 5)) updates.start_time = `${startTime}:00`
    if (endTime !== slot.endTime.substring(0, 5)) updates.end_time = `${endTime}:00`

    if (Object.keys(updates).length === 0) {
      setError("No changes to save")
      return
    }

    setLoading(true)
    try {
      await onSave(slot.id, updates)
      onOpenChange(false)
    } catch (err: any) {
      setError(err?.message || "Failed to update slot")
    } finally {
      setLoading(false)
    }
  }

  if (!slot) return null

  return (
    <Dialog open={open} onOpenChange={(next) => !loading && onOpenChange(next)}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Edit Time Slot</DialogTitle>
          <DialogDescription>Tutor: {slot.tutorName}</DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div>
            <Label htmlFor="edit-day">Day of week</Label>
            <select
              id="edit-day"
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
              <Label htmlFor="edit-start">Start time</Label>
              <Input
                id="edit-start"
                type="time"
                value={startTime}
                onChange={(e) => handleStartTimeChange(e.target.value)}
                className="mt-1"
                required
              />
            </div>
            <div>
              <Label htmlFor="edit-end">End time</Label>
              <Input
                id="edit-end"
                type="time"
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                className="mt-1"
                required
              />
            </div>
          </div>
          <p className="text-xs text-muted-foreground">
            Changing the start time moves the end time to one hour later
            {duration > 0 && duration !== 60 ? ` (this slot is ${duration} minutes)` : ''}.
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
          <Button type="button" onClick={handleSave} disabled={loading}>
            {loading ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Saving...
              </>
            ) : (
              "Save Changes"
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
