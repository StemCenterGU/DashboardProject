"use client"

import { useState } from "react"
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Card } from "@/components/ui/card"
import { Pencil, Trash2, Plus, Clock, Loader2 } from "lucide-react"
import { SlotEditDialog } from "./SlotEditDialog"
import { SlotAddDialog } from "./SlotAddDialog"

interface Slot {
  id: string
  dayOfWeek: number
  dayName: string
  startTime: string
  endTime: string
}

interface TutorSchedule {
  tutorId: string
  tutorName: string
  days: Record<string, Slot[]>
  totalSlots: number
}

interface TutorScheduleViewProps {
  schedules: TutorSchedule[]
  onEditSlot: (slotId: string, updates: any) => Promise<void>
  onDeleteSlot: (slotId: string) => Promise<void>
  onAddSlot: (data: any) => Promise<void>
  /** Which tutors' slots the current user may change. Omit (or readOnly) to hide all edit controls. */
  canEditTutor?: (tutorId: string) => boolean
  /** Slots with a change queued in the current draft, by slot id */
  pendingSlotActions?: Record<string, 'modify' | 'delete'>
  readOnly?: boolean
}

const DAY_ORDER = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const QUICK_ADD_HOURS = [14, 15, 16, 17, 18, 19] // 2 PM - 8 PM, the center's open hours

export function formatTime12(time: string) {
  const [hours, minutes] = time.split(':').map(Number)
  const period = hours >= 12 ? 'PM' : 'AM'
  const displayHours = hours % 12 === 0 ? 12 : hours % 12
  return `${displayHours}:${String(minutes).padStart(2, '0')} ${period}`
}

export function TutorScheduleView({
  schedules,
  onEditSlot,
  onDeleteSlot,
  onAddSlot,
  canEditTutor,
  pendingSlotActions = {},
  readOnly = false,
}: TutorScheduleViewProps) {
  const [editSlot, setEditSlot] = useState<{
    id: string
    tutorName: string
    dayOfWeek: number
    dayName: string
    startTime: string
    endTime: string
  } | null>(null)
  const [addSlotTutor, setAddSlotTutor] = useState<{ tutorId: string; tutorName: string } | null>(null)
  const [busyKey, setBusyKey] = useState<string | null>(null)

  const canEdit = (tutorId: string) => !readOnly && !!canEditTutor && canEditTutor(tutorId)

  const handleDelete = async (slotId: string) => {
    if (busyKey) return
    if (!confirm("Delete this time slot?")) return

    setBusyKey(slotId)
    try {
      await onDeleteSlot(slotId)
    } catch {
      // Parent shows the error toast
    } finally {
      setBusyKey(null)
    }
  }

  const handleQuickAdd = async (tutorId: string, dayIndex: number, hour: number) => {
    const key = `${tutorId}-${dayIndex}-${hour}`
    if (busyKey) return
    setBusyKey(key)
    try {
      await onAddSlot({
        tutor_id: tutorId,
        day_of_week: dayIndex,
        start_time: `${String(hour).padStart(2, '0')}:00:00`,
        end_time: `${String(hour + 1).padStart(2, '0')}:00:00`,
      })
    } catch {
      // Parent shows the error toast
    } finally {
      setBusyKey(null)
    }
  }

  if (schedules.length === 0) {
    return (
      <Card className="p-12 text-center">
        <Clock className="h-12 w-12 text-muted-foreground/40 mx-auto mb-4" />
        <h3 className="text-lg font-semibold text-foreground mb-1">No schedules found</h3>
        <p className="text-sm text-muted-foreground">There is no availability to show yet.</p>
      </Card>
    )
  }

  return (
    <div className="space-y-3">
      {schedules.map((tutor) => {
        const editable = canEdit(tutor.tutorId)
        // Show all 7 days when the tutor has no slots (so they can add some), otherwise only days with slots
        const sortedDays = tutor.totalSlots === 0
          ? DAY_ORDER
          : DAY_ORDER.filter(day => tutor.days[day]?.length)

        return (
          <Card key={tutor.tutorId} className="overflow-hidden">
            <Accordion type="single" collapsible defaultValue={schedules.length === 1 ? tutor.tutorId : undefined}>
              <AccordionItem value={tutor.tutorId} className="border-none">
                <AccordionTrigger className="px-5 py-4 hover:bg-muted/50 hover:no-underline">
                  <div className="flex items-center gap-3 w-full">
                    <span className="font-semibold text-base text-foreground">{tutor.tutorName}</span>
                    <Badge variant="outline" className="ml-auto mr-2 font-normal text-muted-foreground">
                      {tutor.totalSlots} {tutor.totalSlots === 1 ? 'slot' : 'slots'}
                    </Badge>
                  </div>
                </AccordionTrigger>
                <AccordionContent>
                  <div className="px-5 pb-4 space-y-3">
                    <Accordion type="multiple" className="space-y-2">
                      {sortedDays.map((day) => {
                        const daySlots = tutor.days[day] || []
                        const dayIndex = DAY_ORDER.indexOf(day)
                        return (
                          <AccordionItem key={day} value={day} className="border rounded-md">
                            <AccordionTrigger className="px-4 py-2 hover:bg-muted/50 hover:no-underline">
                              <div className="flex items-center gap-2">
                                <span className="font-medium text-sm">{day}</span>
                                <Badge variant="secondary" className="text-xs font-normal">
                                  {daySlots.length}
                                </Badge>
                              </div>
                            </AccordionTrigger>
                            <AccordionContent>
                              <div className="px-4 pb-2 space-y-2">
                                {daySlots.length > 0 ? (
                                  daySlots.map((slot) => {
                                    const pending = pendingSlotActions[slot.id]
                                    return (
                                      <div
                                        key={slot.id}
                                        className={`flex items-center justify-between rounded-md border px-3 py-2 ${
                                          pending ? 'border-brand-200 bg-brand-50' : 'border-border bg-muted/40'
                                        }`}
                                      >
                                        <div className="flex items-center gap-2">
                                          <Clock className="h-4 w-4 text-muted-foreground" />
                                          <span className={`text-sm tabular-nums ${pending === 'delete' ? 'line-through text-muted-foreground' : 'text-foreground'}`}>
                                            {formatTime12(slot.startTime)} - {formatTime12(slot.endTime)}
                                          </span>
                                          {pending && (
                                            <span className="text-xs font-medium text-brand-800">
                                              {pending === 'delete' ? 'Removal in draft' : 'Change in draft'}
                                            </span>
                                          )}
                                        </div>
                                        {editable && (
                                          <div className="flex items-center gap-1">
                                            <Button
                                              variant="ghost"
                                              size="sm"
                                              aria-label="Edit slot"
                                              disabled={!!busyKey}
                                              onClick={() => setEditSlot({
                                                id: slot.id,
                                                tutorName: tutor.tutorName,
                                                dayOfWeek: slot.dayOfWeek,
                                                dayName: slot.dayName,
                                                startTime: slot.startTime,
                                                endTime: slot.endTime,
                                              })}
                                            >
                                              <Pencil className="h-4 w-4" />
                                            </Button>
                                            <Button
                                              variant="ghost"
                                              size="sm"
                                              aria-label="Delete slot"
                                              onClick={() => handleDelete(slot.id)}
                                              disabled={!!busyKey}
                                              className="text-destructive hover:text-destructive hover:bg-destructive/10"
                                            >
                                              {busyKey === slot.id
                                                ? <Loader2 className="h-4 w-4 animate-spin" />
                                                : <Trash2 className="h-4 w-4" />}
                                            </Button>
                                          </div>
                                        )}
                                      </div>
                                    )
                                  })
                                ) : editable ? (
                                  <div className="py-2">
                                    <p className="text-xs text-muted-foreground mb-2">
                                      Pick an hour to add availability
                                    </p>
                                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                                      {QUICK_ADD_HOURS.map((hour) => {
                                        const key = `${tutor.tutorId}-${dayIndex}-${hour}`
                                        const start = `${String(hour).padStart(2, '0')}:00:00`
                                        const end = `${String(hour + 1).padStart(2, '0')}:00:00`
                                        return (
                                          <button
                                            key={hour}
                                            type="button"
                                            disabled={!!busyKey}
                                            onClick={() => handleQuickAdd(tutor.tutorId, dayIndex, hour)}
                                            className="flex items-center justify-center gap-1.5 rounded-md border border-dashed border-border px-3 py-2 text-sm text-muted-foreground transition-colors hover:border-primary hover:bg-brand-50 hover:text-primary disabled:opacity-50 disabled:pointer-events-none"
                                          >
                                            {busyKey === key
                                              ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                              : <Plus className="h-3.5 w-3.5" />}
                                            <span className="tabular-nums">{formatTime12(start)} - {formatTime12(end)}</span>
                                          </button>
                                        )
                                      })}
                                    </div>
                                  </div>
                                ) : (
                                  <p className="py-4 text-center text-sm text-muted-foreground">No availability set</p>
                                )}
                              </div>
                            </AccordionContent>
                          </AccordionItem>
                        )
                      })}
                    </Accordion>

                    {editable && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setAddSlotTutor({ tutorId: tutor.tutorId, tutorName: tutor.tutorName })}
                        className="w-full"
                      >
                        <Plus className="mr-2 h-4 w-4" />
                        Add Time Slot
                      </Button>
                    )}
                  </div>
                </AccordionContent>
              </AccordionItem>
            </Accordion>
          </Card>
        )
      })}

      <SlotEditDialog
        open={!!editSlot}
        onOpenChange={(open) => !open && setEditSlot(null)}
        slot={editSlot}
        onSave={onEditSlot}
      />

      {addSlotTutor && (
        <SlotAddDialog
          open={!!addSlotTutor}
          onOpenChange={(open) => !open && setAddSlotTutor(null)}
          tutorId={addSlotTutor.tutorId}
          tutorName={addSlotTutor.tutorName}
          onAdd={onAddSlot}
        />
      )}
    </div>
  )
}
