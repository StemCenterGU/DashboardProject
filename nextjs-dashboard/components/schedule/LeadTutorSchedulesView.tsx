"use client"

import { useState, useEffect, useCallback, useRef } from "react"
import TutorSchedulesExcelGrid from "./TutorSchedulesExcelGrid"
import { SlotEditDialog } from "./SlotEditDialog"
import { SlotAddDialog } from "./SlotAddDialog"
import { SlotSelectionDialog } from "./SlotSelectionDialog"
import { RefreshCw, AlertCircle } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useToast } from "@/components/ui/use-toast"

interface ScheduleSlot {
  id: string
  dayOfWeek: number
  dayName: string
  startTime: string
  endTime: string
}

interface TutorSchedule {
  tutorId: string
  tutorName: string
  role: string
  days: { [dayName: string]: ScheduleSlot[] }
  totalSlots: number
}

interface LeadTutorSchedulesViewProps {
  /** Full-access users may edit any tutor's slots from the grid; everyone else gets a read-only grid */
  canEdit?: boolean
  /** Bumped by the parent after bulk operations so the grid reloads */
  refreshKey?: number
}

/**
 * Grid of lead tutors' availability (tutors.role = 'lead_tutor'), 2 PM - 8 PM.
 */
export default function LeadTutorSchedulesView({ canEdit = false, refreshKey = 0 }: LeadTutorSchedulesViewProps) {
  const [schedules, setSchedules] = useState<TutorSchedule[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [refreshing, setRefreshing] = useState(false)

  const [showEditDialog, setShowEditDialog] = useState(false)
  const [showAddDialog, setShowAddDialog] = useState(false)
  const [showSelectionDialog, setShowSelectionDialog] = useState(false)

  const [selectedSlot, setSelectedSlot] = useState<any>(null)
  const [selectedTutorId, setSelectedTutorId] = useState("")
  const [selectedTutorName, setSelectedTutorName] = useState("")
  const [selectedTimeSlot, setSelectedTimeSlot] = useState("")
  const [selectedStartTime, setSelectedStartTime] = useState<string | undefined>(undefined)
  const [selectedDefaultDay, setSelectedDefaultDay] = useState<number | undefined>(undefined)
  const [availableSlots, setAvailableSlots] = useState<any[]>([])

  const { toast } = useToast()
  const requestSeq = useRef(0)

  const fetchSchedules = useCallback(async () => {
    const seq = ++requestSeq.current
    try {
      setError(null)
      const response = await fetch('/api/schedule?viewMode=all&role=lead_tutor')
      const data = await response.json().catch(() => ({}))
      if (!response.ok) {
        throw new Error(data.error || 'Failed to fetch schedules')
      }
      if (seq === requestSeq.current) setSchedules(data.schedules || [])
    } catch (err: any) {
      if (seq === requestSeq.current) setError(err.message || 'An error occurred while fetching schedules')
    } finally {
      if (seq === requestSeq.current) {
        setLoading(false)
        setRefreshing(false)
      }
    }
  }, [])

  useEffect(() => {
    fetchSchedules()
  }, [fetchSchedules, refreshKey])

  const handleRefresh = () => {
    setRefreshing(true)
    fetchSchedules()
  }

  // Cell click: use the data already on screen; time is the row's "HH:MM"
  const handleCellClick = (tutorId: string, tutorName: string, displayTime: string, days: number[], time: string) => {
    if (!canEdit) return
    setSelectedTutorId(tutorId)
    setSelectedTutorName(tutorName)
    setSelectedTimeSlot(displayTime)
    setSelectedStartTime(time)

    const tutor = schedules.find(s => s.tutorId === tutorId)
    // Slots that cover this hour (same rule the grid uses to shade the cell)
    const slotsAtTime: any[] = []
    if (tutor) {
      Object.values(tutor.days).forEach((daySlots) => {
        daySlots.forEach((slot) => {
          if (slot.startTime.substring(0, 5) <= time && slot.endTime.substring(0, 5) > time) {
            slotsAtTime.push({ ...slot, tutorName })
          }
        })
      })
    }
    slotsAtTime.sort((a, b) => a.dayOfWeek - b.dayOfWeek)

    // Suggest the first weekday that is still free at this time
    const firstFree = [1, 2, 3, 4, 5, 6, 0].find(d => !days.includes(d))
    setSelectedDefaultDay(firstFree ?? 1)

    if (slotsAtTime.length === 0) {
      setShowAddDialog(true)
    } else {
      setAvailableSlots(slotsAtTime)
      setShowSelectionDialog(true)
    }
  }

  const handleEditFromSelection = (slot: any) => {
    setSelectedSlot(slot)
    setShowSelectionDialog(false)
    setShowEditDialog(true)
  }

  const handleDeleteFromSelection = async (slotId: string, dayName: string) => {
    try {
      const response = await fetch(`/api/schedule/slot/${slotId}`, { method: "DELETE" })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) {
        throw new Error(data.error || "Failed to delete slot")
      }
      toast({ title: "Slot deleted", description: `${dayName} slot removed.` })
      setShowSelectionDialog(false)
      fetchSchedules()
    } catch (err: any) {
      toast({ title: "Could not delete slot", description: err.message, variant: "destructive" })
    }
  }

  // Dialogs show the error inline; rethrow so they stay open
  const handleEditSlot = async (slotId: string, updates: any) => {
    const response = await fetch(`/api/schedule/slot/${slotId}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(updates),
    })
    const data = await response.json().catch(() => ({}))
    if (!response.ok) {
      throw new Error(data.error || "Failed to update slot")
    }
    toast({ title: "Slot updated" })
    fetchSchedules()
  }

  const handleAddSlot = async (payload: any) => {
    const response = await fetch("/api/schedule/slot", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    })
    const data = await response.json().catch(() => ({}))
    if (!response.ok) {
      throw new Error(data.error || "Failed to add slot")
    }
    toast({ title: "Slot added" })
    fetchSchedules()
  }

  if (loading) {
    return (
      <div className="flex h-48 items-center justify-center">
        <div className="text-center">
          <RefreshCw className="mx-auto mb-3 h-6 w-6 animate-spin text-primary" />
          <p className="text-sm text-muted-foreground">Loading lead tutor schedules...</p>
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="rounded-md border border-destructive/30 bg-destructive/10 p-5">
        <div className="flex items-start gap-3">
          <AlertCircle className="mt-0.5 h-5 w-5 flex-shrink-0 text-destructive" />
          <div>
            <h3 className="font-semibold text-destructive">Could not load schedules</h3>
            <p className="mt-1 text-sm text-destructive">{error}</p>
            <Button variant="outline" size="sm" onClick={handleRefresh} className="mt-3">
              Try again
            </Button>
          </div>
        </div>
      </div>
    )
  }

  const totalSlots = schedules.reduce((sum, s) => sum + s.totalSlots, 0)

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-foreground">Lead Tutor Schedules</h2>
          <p className="mt-0.5 text-sm text-muted-foreground">
            {schedules.length} lead tutor{schedules.length !== 1 ? 's' : ''}, {totalSlots} slot{totalSlots !== 1 ? 's' : ''}
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={handleRefresh} disabled={refreshing}>
          <RefreshCw className={`mr-2 h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
          Refresh
        </Button>
      </div>

      <div className="rounded-md border border-border bg-muted/40 p-4 text-sm text-muted-foreground">
        <p className="mb-1 font-medium text-foreground">Reading the grid</p>
        <p>
          Rows are hours from 2 PM to 8 PM and columns are lead tutors. Each shaded cell lists the days
          the tutor is available at that hour.
          {canEdit ? ' Click a shaded cell to edit or delete, or an empty cell to add a slot.' : ''}
        </p>
      </div>

      <TutorSchedulesExcelGrid
        schedules={schedules}
        onCellClick={canEdit ? handleCellClick : undefined}
        emptyMessage="No lead tutor schedules found. Lead tutors are tutors whose position is set to lead_tutor."
      />

      <p className="pt-2 text-center text-xs text-muted-foreground">
        Tip: use your browser&apos;s print function (Ctrl+P) to print this schedule.
      </p>

      {canEdit && (
        <>
          <SlotSelectionDialog
            open={showSelectionDialog}
            onOpenChange={setShowSelectionDialog}
            slots={availableSlots}
            tutorName={selectedTutorName}
            timeSlot={selectedTimeSlot}
            onEdit={handleEditFromSelection}
            onDelete={handleDeleteFromSelection}
            onAddNew={() => {
              setShowSelectionDialog(false)
              setShowAddDialog(true)
            }}
          />

          <SlotEditDialog
            open={showEditDialog}
            onOpenChange={setShowEditDialog}
            slot={selectedSlot}
            onSave={handleEditSlot}
          />

          <SlotAddDialog
            open={showAddDialog}
            onOpenChange={setShowAddDialog}
            tutorId={selectedTutorId}
            tutorName={selectedTutorName}
            defaultDayOfWeek={selectedDefaultDay}
            defaultStartTime={selectedStartTime}
            onAdd={handleAddSlot}
          />
        </>
      )}
    </div>
  )
}
