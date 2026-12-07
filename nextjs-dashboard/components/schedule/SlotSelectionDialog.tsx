"use client"

import { useState } from "react"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Edit, Loader2, Plus, Trash2 } from "lucide-react"

interface Slot {
  id: string
  dayOfWeek: number
  dayName: string
  startTime: string
  endTime: string
}

interface SlotSelectionDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  slots: Slot[]
  tutorName: string
  timeSlot: string // e.g., "2:00 PM"
  onEdit: (slot: Slot) => void
  onDelete: (slotId: string, dayName: string) => Promise<void> | void
  /** Optional: offer adding another slot at this time */
  onAddNew?: () => void
}

function formatTime(time: string) {
  const [hours, minutes] = time.split(':')
  const hour = parseInt(hours, 10)
  const displayHour = hour % 12 === 0 ? 12 : hour % 12
  const period = hour >= 12 ? 'PM' : 'AM'
  return `${displayHour}:${minutes} ${period}`
}

export function SlotSelectionDialog({
  open,
  onOpenChange,
  slots,
  tutorName,
  timeSlot,
  onEdit,
  onDelete,
  onAddNew,
}: SlotSelectionDialogProps) {
  const [deletingId, setDeletingId] = useState<string | null>(null)

  const handleDelete = async (slotId: string, dayName: string) => {
    if (deletingId) return
    if (!confirm(`Delete the ${dayName} slot for ${tutorName}?`)) return
    setDeletingId(slotId)
    try {
      await onDelete(slotId, dayName)
    } finally {
      setDeletingId(null)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{tutorName}</DialogTitle>
          <DialogDescription>Slots covering {timeSlot}</DialogDescription>
        </DialogHeader>

        <div className="space-y-2">
          {slots.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">No slots found for this time</p>
          ) : (
            slots.map((slot) => (
              <div
                key={slot.id}
                className="flex items-center justify-between rounded-md border border-border px-3 py-2"
              >
                <div>
                  <div className="text-sm font-medium text-foreground">{slot.dayName}</div>
                  <div className="text-sm text-muted-foreground tabular-nums">
                    {formatTime(slot.startTime)} - {formatTime(slot.endTime)}
                  </div>
                </div>
                <div className="flex gap-2">
                  <Button size="sm" variant="outline" onClick={() => onEdit(slot)} disabled={!!deletingId}>
                    <Edit className="h-4 w-4 mr-1" />
                    Edit
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => handleDelete(slot.id, slot.dayName)}
                    disabled={!!deletingId}
                    className="text-destructive hover:text-destructive hover:bg-destructive/10"
                  >
                    {deletingId === slot.id
                      ? <Loader2 className="h-4 w-4 mr-1 animate-spin" />
                      : <Trash2 className="h-4 w-4 mr-1" />}
                    Delete
                  </Button>
                </div>
              </div>
            ))
          )}
        </div>

        <div className="mt-4 flex justify-between gap-2">
          {onAddNew ? (
            <Button variant="outline" onClick={onAddNew} disabled={!!deletingId}>
              <Plus className="h-4 w-4 mr-1" />
              Add another day
            </Button>
          ) : <span />}
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Close
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
