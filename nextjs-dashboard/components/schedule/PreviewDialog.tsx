"use client"

import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Alert } from "@/components/ui/alert"
import { ParsedSlot } from "@/lib/scheduleParser"
import { Loader2, AlertTriangle, CheckCircle2 } from "lucide-react"

interface PreviewDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  slots: ParsedSlot[]
  tutors: string[]
  warnings: string[]
  onConfirm: () => void
  loading?: boolean
}

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

export function PreviewDialog({
  open,
  onOpenChange,
  slots,
  tutors,
  warnings,
  onConfirm,
  loading = false,
}: PreviewDialogProps) {
  // Group slots by tutor for preview
  const slotsByTutor: Record<string, ParsedSlot[]> = {}
  slots.forEach(slot => {
    if (!slotsByTutor[slot.tutorId]) {
      slotsByTutor[slot.tutorId] = []
    }
    slotsByTutor[slot.tutorId].push(slot)
  })

  return (
    <Dialog open={open} onOpenChange={(next) => !loading && onOpenChange(next)}>
      <DialogContent className="max-w-3xl max-h-[80vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Review Import</DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          {/* Summary */}
          <div className="grid grid-cols-3 gap-4">
            <div className="border border-border rounded-md p-4">
              <p className="text-sm text-muted-foreground">Tutors found</p>
              <p className="text-2xl font-semibold text-primary tabular-nums">{tutors.length}</p>
            </div>
            <div className="border border-border rounded-md p-4">
              <p className="text-sm text-muted-foreground">Total slots</p>
              <p className="text-2xl font-semibold text-primary tabular-nums">{slots.length}</p>
            </div>
            <div className="border border-border rounded-md p-4">
              <p className="text-sm text-muted-foreground">Avg slots per tutor</p>
              <p className="text-2xl font-semibold text-primary tabular-nums">
                {tutors.length > 0 ? Math.round(slots.length / tutors.length) : 0}
              </p>
            </div>
          </div>

          {/* Warnings */}
          {warnings.length > 0 && (
            <Alert className="bg-brand-50 border-brand-200">
              <AlertTriangle className="h-4 w-4 text-brand-800" />
              <div className="ml-2">
                <p className="font-medium text-brand-900">Warnings ({warnings.length})</p>
                <ul className="list-disc list-inside text-sm text-brand-800 mt-1 max-h-32 overflow-y-auto">
                  {warnings.slice(0, 20).map((warning, idx) => (
                    <li key={idx}>{warning}</li>
                  ))}
                  {warnings.length > 20 && (
                    <li className="font-medium">...and {warnings.length - 20} more</li>
                  )}
                </ul>
              </div>
            </Alert>
          )}

          {/* Tutors List */}
          <div>
            <h3 className="font-semibold text-sm text-foreground mb-2">Tutors ({tutors.length})</h3>
            <div className="flex flex-wrap gap-2">
              {tutors.map((tutor) => (
                <Badge key={tutor} variant="outline" className="font-normal">
                  {tutor} ({slotsByTutor[tutor]?.length || 0} slots)
                </Badge>
              ))}
            </div>
          </div>

          {/* Sample Slots Preview */}
          <div>
            <h3 className="font-semibold text-sm text-foreground mb-2">Sample slots (first 10)</h3>
            <div className="border border-border rounded-md overflow-hidden">
              <table className="w-full text-sm">
                <thead className="bg-muted/60 text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2 text-left">Tutor</th>
                    <th className="px-4 py-2 text-left">Day</th>
                    <th className="px-4 py-2 text-left">Start Time</th>
                    <th className="px-4 py-2 text-left">End Time</th>
                  </tr>
                </thead>
                <tbody>
                  {slots.slice(0, 10).map((slot, idx) => (
                    <tr key={idx} className="border-t border-border">
                      <td className="px-4 py-2 font-medium">{slot.tutorId}</td>
                      <td className="px-4 py-2">{DAY_NAMES[slot.dayOfWeek]}</td>
                      <td className="px-4 py-2 tabular-nums">{slot.startTime.substring(0, 5)}</td>
                      <td className="px-4 py-2 tabular-nums">{slot.endTime.substring(0, 5)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {slots.length > 10 && (
                <div className="px-4 py-2 bg-muted/60 text-center text-sm text-muted-foreground">
                  ...and {slots.length - 10} more slots
                </div>
              )}
            </div>
          </div>

          {/* Import Action Info */}
          <Alert className="bg-muted/50 border-border">
            <CheckCircle2 className="h-4 w-4 text-primary" />
            <div className="ml-2">
              <p className="font-medium text-foreground">What will happen</p>
              <ul className="list-disc list-inside text-sm text-muted-foreground mt-1">
                <li>Existing schedules for these {tutors.length} tutors will be replaced</li>
                <li>{slots.length} new availability slots will be created</li>
                <li>Other tutors' schedules will not be affected</li>
              </ul>
            </div>
          </Alert>
        </div>

        <DialogFooter className="gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={loading}
          >
            Cancel
          </Button>
          <Button
            type="button"
            onClick={onConfirm}
            disabled={loading}
          >
            {loading ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Importing...
              </>
            ) : (
              "Confirm Import"
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
