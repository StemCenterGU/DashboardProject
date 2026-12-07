"use client"

import { CheckCircle2 } from "lucide-react"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"

interface ApprovedNotificationModalProps {
  open: boolean
  onClose: () => void
  approvedAt?: string
  changeCount?: number
  adminNotes?: string
}

export function ApprovedNotificationModal({
  open,
  onClose,
  approvedAt,
  changeCount,
  adminNotes,
}: ApprovedNotificationModalProps) {
  const formatDate = (dateString?: string) => {
    if (!dateString) return 'recently'
    const date = new Date(dateString)
    if (isNaN(date.getTime())) return 'recently'
    return 'on ' + date.toLocaleDateString('en-US', {
      month: 'long',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    })
  }

  const count = changeCount || 0

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-brand-50">
              <CheckCircle2 className="h-5 w-5 text-primary" />
            </div>
            <div className="text-left">
              <DialogTitle>Schedule approved</DialogTitle>
              <DialogDescription>Your schedule changes are now live.</DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <p className="text-sm text-foreground">
            Your request with {count} change{count !== 1 ? 's' : ''} was approved {formatDate(approvedAt)}.
          </p>

          {adminNotes && (
            <div className="space-y-1">
              <p className="text-sm font-medium text-foreground">Notes from the reviewer</p>
              <div className="rounded-md border border-border bg-muted/50 p-3">
                <p className="text-sm text-muted-foreground whitespace-pre-wrap">{adminNotes}</p>
              </div>
            </div>
          )}

          <p className="text-sm text-muted-foreground">
            Students can now book appointments based on your updated availability.
          </p>
        </div>

        <DialogFooter>
          <Button onClick={onClose} className="w-full">
            View My Schedule
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
