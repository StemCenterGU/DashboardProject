"use client"

import { useState, useEffect, useCallback, useMemo } from "react"
import { useRouter, useParams } from "next/navigation"
import { Card } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Textarea } from "@/components/ui/textarea"
import { Loader2, CheckCircle2, XCircle, ArrowLeft, Clock, AlertCircle } from "lucide-react"
import { useToast } from "@/components/ui/use-toast"
import { useUser } from "@/contexts/AuthContext"
import { hasPermission } from "@/lib/roles"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog"
import { Label } from "@/components/ui/label"

interface SlotChange {
  change_slot_id: string
  action: 'add' | 'delete' | 'modify'
  day_of_week: number
  start_time: string
  end_time: string
  original_slot_id?: string | null
  tutor_availability?: {
    availability_id: string
    day_of_week: number
    start_time: string
    end_time: string
    is_available?: boolean
  }
}

interface RequestDetails {
  request_id: string
  tutor_id: string
  status: 'draft' | 'pending' | 'approved' | 'rejected'
  submitted_at: string | null
  reviewed_at?: string | null
  reviewed_by?: string | null
  admin_notes?: string | null
  rejection_reason?: string | null
  tutors: {
    tutor_id: string
    tutor_name: string
    username: string
    role: string
  } | null
  users: {
    user_id: string
    email: string
    full_name: string
  } | null
  schedule_change_slots: SlotChange[]
}

interface CurrentSlot {
  availability_id: string
  day_of_week: number
  start_time: string
  end_time: string
}

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const MAX_NOTE_LENGTH = 2000

function formatTime(time?: string | null) {
  if (!time) return ''
  const [hours, minutes] = time.split(':').map(Number)
  const period = hours >= 12 ? 'PM' : 'AM'
  const displayHours = hours % 12 === 0 ? 12 : hours % 12
  return `${displayHours}:${String(minutes).padStart(2, '0')} ${period}`
}

function formatDate(dateString?: string | null) {
  if (!dateString) return 'Not recorded'
  const date = new Date(dateString)
  if (isNaN(date.getTime())) return 'Not recorded'
  return date.toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}

function StatusBadge({ status }: { status: RequestDetails['status'] }) {
  switch (status) {
    case 'pending':
      return (
        <Badge variant="outline" className="border-brand-200 bg-brand-50 text-brand-800 font-medium">
          <Clock className="h-3 w-3 mr-1" />
          Pending review
        </Badge>
      )
    case 'approved':
      return (
        <Badge variant="outline" className="border-transparent bg-brand-700 text-white font-medium">
          <CheckCircle2 className="h-3 w-3 mr-1" />
          Approved
        </Badge>
      )
    case 'rejected':
      return (
        <Badge variant="outline" className="border-transparent bg-destructive/10 text-destructive font-medium">
          <XCircle className="h-3 w-3 mr-1" />
          Rejected
        </Badge>
      )
    default:
      return <Badge variant="outline">{status}</Badge>
  }
}

function ActionBadge({ action }: { action: string }) {
  switch (action) {
    case 'add':
      return <Badge variant="outline" className="border-brand-200 bg-brand-50 text-brand-800">Add</Badge>
    case 'delete':
      return <Badge variant="outline" className="border-transparent bg-destructive/10 text-destructive">Remove</Badge>
    case 'modify':
      return <Badge variant="outline" className="border-stone-300 bg-stone-100 text-stone-700">Change</Badge>
    default:
      return <Badge variant="outline">{action}</Badge>
  }
}

export default function ScheduleRequestDetailPage() {
  const params = useParams()
  const requestId = typeof params.id === 'string' ? params.id : ''

  const [request, setRequest] = useState<RequestDetails | null>(null)
  const [currentSchedule, setCurrentSchedule] = useState<CurrentSlot[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [showRejectDialog, setShowRejectDialog] = useState(false)
  const [showApproveDialog, setShowApproveDialog] = useState(false)
  const [rejectionReason, setRejectionReason] = useState("")
  const [adminNotes, setAdminNotes] = useState("")
  const [processing, setProcessing] = useState(false)

  const { toast } = useToast()
  const { role, isLoading: authLoading } = useUser()
  const router = useRouter()

  const canView = role ? hasPermission(role, 'VIEW_SCHEDULE_REQUESTS') : false
  const canApprove = role ? hasPermission(role, 'APPROVE_SCHEDULE_REQUESTS') : false
  const canReject = role ? hasPermission(role, 'REJECT_SCHEDULE_REQUESTS') : false

  useEffect(() => {
    if (!authLoading && !canView) {
      router.replace('/tutor-schedules')
    }
  }, [authLoading, canView, router])

  const fetchRequestDetails = useCallback(async () => {
    if (!requestId) {
      setLoadError('No request was specified.')
      setLoading(false)
      return
    }

    setLoading(true)
    setLoadError(null)
    try {
      const response = await fetch(`/api/admin/schedule-requests/${encodeURIComponent(requestId)}`)
      const data = await response.json().catch(() => ({}))
      if (!response.ok) {
        throw new Error(
          response.status === 404 ? 'This request does not exist or was removed.' : data.error || 'Failed to load the request'
        )
      }
      setRequest(data.request)
      setCurrentSchedule(data.currentSchedule || [])
    } catch (error: any) {
      setRequest(null)
      setLoadError(error.message || 'Failed to load the request')
    } finally {
      setLoading(false)
    }
  }, [requestId])

  useEffect(() => {
    if (!authLoading && canView) {
      fetchRequestDetails()
    }
  }, [authLoading, canView, fetchRequestDetails])

  const review = async (action: 'approve' | 'reject') => {
    if (processing) return
    if (action === 'reject' && !rejectionReason.trim()) {
      toast({
        title: "Reason required",
        description: "Please explain why this request is being rejected.",
        variant: "destructive",
      })
      return
    }

    setProcessing(true)
    try {
      const response = await fetch(`/api/admin/schedule-requests/${encodeURIComponent(requestId)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          action === 'approve'
            ? { action, adminNotes: adminNotes.trim() || undefined }
            : { action, rejectionReason: rejectionReason.trim(), adminNotes: adminNotes.trim() || undefined }
        ),
      })
      const data = await response.json().catch(() => ({}))

      if (response.status === 409) {
        // Already reviewed elsewhere, or the request is out of date: show the current state
        toast({ title: "Request not updated", description: data.error, variant: "destructive" })
        setShowApproveDialog(false)
        setShowRejectDialog(false)
        await fetchRequestDetails()
        return
      }
      if (!response.ok) {
        throw new Error(data.error || `Failed to ${action} request`)
      }

      toast({
        title: action === 'approve' ? "Request approved" : "Request rejected",
        description: action === 'approve'
          ? data.message || "Schedule changes have been applied."
          : "The tutor has been notified.",
        variant: action === 'approve' && data.changesFailed > 0 ? "destructive" : "default",
      })

      setShowApproveDialog(false)
      setShowRejectDialog(false)
      router.push('/admin/schedule-requests')
    } catch (error: any) {
      toast({ title: "Something went wrong", description: error.message, variant: "destructive" })
    } finally {
      setProcessing(false)
    }
  }

  const sortedChanges = useMemo(() => {
    if (!request) return []
    return [...(request.schedule_change_slots || [])].sort((a, b) => {
      if (a.day_of_week !== b.day_of_week) return a.day_of_week - b.day_of_week
      return (a.start_time || '').localeCompare(b.start_time || '')
    })
  }, [request])

  const scheduleByDay = useMemo(() => {
    const byDay: Record<number, CurrentSlot[]> = {}
    for (const slot of currentSchedule) {
      ;(byDay[slot.day_of_week] ||= []).push(slot)
    }
    return byDay
  }, [currentSchedule])

  if (authLoading || (canView && loading)) {
    return (
      <div className="flex items-center justify-center py-24">
        <Loader2 className="h-6 w-6 animate-spin text-primary" />
      </div>
    )
  }

  if (!canView) return null

  const backButton = (
    <Button variant="ghost" size="sm" onClick={() => router.push('/admin/schedule-requests')}>
      <ArrowLeft className="h-4 w-4 mr-2" />
      Back to requests
    </Button>
  )

  if (loadError || !request) {
    return (
      <div className="p-6 space-y-4 max-w-5xl mx-auto">
        {backButton}
        <div className="rounded-md border border-destructive/30 bg-destructive/10 p-5">
          <div className="flex items-start gap-3">
            <AlertCircle className="mt-0.5 h-5 w-5 flex-shrink-0 text-destructive" />
            <div>
              <p className="font-medium text-destructive">Could not load this request</p>
              <p className="mt-1 text-sm text-destructive">{loadError || 'The request was not found.'}</p>
              <Button variant="outline" size="sm" className="mt-3" onClick={fetchRequestDetails}>
                Try again
              </Button>
            </div>
          </div>
        </div>
      </div>
    )
  }

  const tutorName = request.tutors?.tutor_name || 'Unknown tutor'
  const isPending = request.status === 'pending'

  return (
    <div className="p-6 space-y-6 max-w-5xl mx-auto">
      {backButton}

      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">Schedule Change Request</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {isPending ? `Review the proposed changes for ${tutorName}` : `Changes requested by ${tutorName}`}
        </p>
      </div>

      {/* Request info */}
      <Card className="p-6">
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
          <div>
            <h3 className="text-xs font-medium uppercase tracking-wide text-muted-foreground mb-1">Tutor</h3>
            <p className="font-semibold text-foreground">{tutorName}</p>
            {request.tutors?.username && <p className="text-sm text-muted-foreground">{request.tutors.username}</p>}
          </div>
          <div>
            <h3 className="text-xs font-medium uppercase tracking-wide text-muted-foreground mb-1">Status</h3>
            <StatusBadge status={request.status} />
          </div>
          <div>
            <h3 className="text-xs font-medium uppercase tracking-wide text-muted-foreground mb-1">Submitted</h3>
            <p className="text-sm text-foreground">{formatDate(request.submitted_at)}</p>
            {request.users?.email && (
              <p className="text-sm text-muted-foreground">
                by {request.users.full_name ? `${request.users.full_name} (${request.users.email})` : request.users.email}
              </p>
            )}
          </div>
          {request.reviewed_at && (
            <div>
              <h3 className="text-xs font-medium uppercase tracking-wide text-muted-foreground mb-1">Reviewed</h3>
              <p className="text-sm text-foreground">{formatDate(request.reviewed_at)}</p>
            </div>
          )}
        </div>

        {request.admin_notes && (
          <div className="mt-4 rounded-md border border-border bg-muted/50 p-3">
            <p className="text-sm font-medium text-foreground mb-1">Reviewer notes</p>
            <p className="text-sm text-muted-foreground whitespace-pre-wrap">{request.admin_notes}</p>
          </div>
        )}

        {request.rejection_reason && (
          <div className="mt-4 rounded-md border border-destructive/30 bg-destructive/10 p-3">
            <p className="text-sm font-medium text-destructive mb-1">Rejection reason</p>
            <p className="text-sm text-destructive whitespace-pre-wrap">{request.rejection_reason}</p>
          </div>
        )}
      </Card>

      {/* Proposed changes */}
      <Card className="p-6">
        <h3 className="text-base font-semibold text-foreground mb-4">Proposed changes ({sortedChanges.length})</h3>
        {sortedChanges.length === 0 ? (
          <p className="text-sm text-muted-foreground">This request has no changes.</p>
        ) : (
          <div className="space-y-2">
            {sortedChanges.map((change) => {
              const original = change.tutor_availability
              const originalGone = change.action !== 'add' && (!original || original.is_available === false)
              return (
                <div key={change.change_slot_id} className="rounded-md border border-border p-4">
                  <div className="flex items-center gap-2 mb-2">
                    <ActionBadge action={change.action} />
                    <span className="text-sm font-medium text-foreground">{DAY_NAMES[change.day_of_week] ?? 'Unknown day'}</span>
                  </div>
                  <div className="space-y-1 text-sm">
                    {change.action === 'add' && (
                      <p className="text-foreground">
                        <span className="font-medium">New slot:</span>{' '}
                        {formatTime(change.start_time)} - {formatTime(change.end_time)}
                      </p>
                    )}
                    {change.action === 'delete' && (
                      <p className="text-foreground">
                        <span className="font-medium">Remove slot:</span>{' '}
                        {original
                          ? `${DAY_NAMES[original.day_of_week]} ${formatTime(original.start_time)} - ${formatTime(original.end_time)}`
                          : `${formatTime(change.start_time)} - ${formatTime(change.end_time)}`}
                      </p>
                    )}
                    {change.action === 'modify' && (
                      <>
                        {original && (
                          <p className="text-muted-foreground">
                            <span className="font-medium">From:</span>{' '}
                            {DAY_NAMES[original.day_of_week]} {formatTime(original.start_time)} - {formatTime(original.end_time)}
                          </p>
                        )}
                        <p className="text-foreground">
                          <span className="font-medium">To:</span>{' '}
                          {DAY_NAMES[change.day_of_week]} {formatTime(change.start_time)} - {formatTime(change.end_time)}
                        </p>
                      </>
                    )}
                    {isPending && originalGone && (
                      <p className="text-xs text-destructive">
                        The original slot no longer exists in the tutor&apos;s schedule.
                      </p>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </Card>

      {/* Current schedule for comparison */}
      <Card className="p-6">
        <h3 className="text-base font-semibold text-foreground mb-1">Current schedule</h3>
        <p className="text-sm text-muted-foreground mb-4">
          {isPending ? 'What the tutor has today, before these changes.' : "The tutor's schedule as it is now."}
        </p>
        {currentSchedule.length === 0 ? (
          <p className="text-sm text-muted-foreground">No availability on file.</p>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {DAY_NAMES.map((day, index) => {
              const slots = scheduleByDay[index]
              if (!slots?.length) return null
              return (
                <div key={day} className="rounded-md border border-border p-3">
                  <p className="text-sm font-medium text-foreground mb-1">{day}</p>
                  <ul className="space-y-0.5 text-sm text-muted-foreground tabular-nums">
                    {slots.map((slot) => (
                      <li key={slot.availability_id}>
                        {formatTime(slot.start_time)} - {formatTime(slot.end_time)}
                      </li>
                    ))}
                  </ul>
                </div>
              )
            })}
          </div>
        )}
      </Card>

      {/* Review actions */}
      {isPending && (canApprove || canReject) && (
        <Card className="p-6">
          <h3 className="text-base font-semibold text-foreground mb-4">Review</h3>
          <div className="flex flex-col gap-3 sm:flex-row">
            {canReject && (
              <Button
                variant="outline"
                className="flex-1 text-destructive hover:text-destructive hover:bg-destructive/10"
                onClick={() => setShowRejectDialog(true)}
                disabled={processing}
              >
                <XCircle className="h-4 w-4 mr-2" />
                Reject Request
              </Button>
            )}
            {canApprove && (
              <Button className="flex-1" onClick={() => setShowApproveDialog(true)} disabled={processing}>
                <CheckCircle2 className="h-4 w-4 mr-2" />
                Approve Changes
              </Button>
            )}
          </div>
        </Card>
      )}

      {/* Approve dialog */}
      <Dialog open={showApproveDialog} onOpenChange={(open) => !processing && setShowApproveDialog(open)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Approve schedule changes</DialogTitle>
            <DialogDescription>
              This applies all {sortedChanges.length} proposed change{sortedChanges.length !== 1 ? 's' : ''} to {tutorName}&apos;s schedule.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-2">
            <Label htmlFor="admin-notes">Notes for the tutor (optional)</Label>
            <Textarea
              id="admin-notes"
              placeholder="Add any notes or feedback for the tutor..."
              value={adminNotes}
              maxLength={MAX_NOTE_LENGTH}
              onChange={(e) => setAdminNotes(e.target.value)}
              rows={3}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowApproveDialog(false)} disabled={processing}>
              Cancel
            </Button>
            <Button onClick={() => review('approve')} disabled={processing}>
              {processing ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  Approving...
                </>
              ) : (
                <>
                  <CheckCircle2 className="h-4 w-4 mr-2" />
                  Confirm Approval
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Reject dialog */}
      <Dialog open={showRejectDialog} onOpenChange={(open) => !processing && setShowRejectDialog(open)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reject schedule changes</DialogTitle>
            <DialogDescription>
              Tell the tutor why. They will be notified and can submit a new request.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <Label htmlFor="rejection-reason">Reason</Label>
              <Textarea
                id="rejection-reason"
                placeholder="Explain why this request is being rejected..."
                value={rejectionReason}
                maxLength={MAX_NOTE_LENGTH}
                onChange={(e) => setRejectionReason(e.target.value)}
                rows={3}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="admin-notes-reject">Additional notes (optional)</Label>
              <Textarea
                id="admin-notes-reject"
                placeholder="Add any additional feedback..."
                value={adminNotes}
                maxLength={MAX_NOTE_LENGTH}
                onChange={(e) => setAdminNotes(e.target.value)}
                rows={2}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowRejectDialog(false)} disabled={processing}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => review('reject')}
              disabled={processing || !rejectionReason.trim()}
            >
              {processing ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  Rejecting...
                </>
              ) : (
                <>
                  <XCircle className="h-4 w-4 mr-2" />
                  Confirm Rejection
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
