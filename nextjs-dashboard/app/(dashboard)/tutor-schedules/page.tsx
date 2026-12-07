"use client"

import { useState, useEffect, useMemo, useRef, useCallback } from "react"
import { useRouter } from "next/navigation"
import { UploadSection } from "@/components/schedule/UploadSection"
import { TutorScheduleView } from "@/components/schedule/TutorScheduleView"
import LeadTutorSchedulesView from "@/components/schedule/LeadTutorSchedulesView"
import { DraftModeBanner, type DraftChange } from "@/components/schedule/DraftModeBanner"
import { PendingRequestBanner } from "@/components/schedule/PendingRequestBanner"
import { ApprovedNotificationModal } from "@/components/schedule/ApprovedNotificationModal"
import { Input } from "@/components/ui/input"
import { Card } from "@/components/ui/card"
import { Loader2, Search, RefreshCw, Zap, Filter, User, Users, Pencil, AlertCircle, ClipboardList } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useToast } from "@/components/ui/use-toast"
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs"
import { useUser } from "@/contexts/AuthContext"
import { hasPermission } from "@/lib/roles"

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
  days: Record<string, ScheduleSlot[]>
  totalSlots: number
}

/** Show approval/rejection notices for requests reviewed within this window */
const REVIEW_NOTICE_DAYS = 14

function toDraftChanges(slots: any[] | undefined): DraftChange[] {
  return (slots || []).map((s) => ({
    action: s.action,
    day_of_week: s.day_of_week,
    start_time: s.start_time,
    end_time: s.end_time,
    original_slot_id: s.original_slot_id ?? null,
  }))
}

async function readJsonSafe(response: Response): Promise<any> {
  try {
    return await response.json()
  } catch {
    return {}
  }
}

export default function TutorSchedulesPage() {
  const router = useRouter()
  const { toast } = useToast()
  const { user, role, isLoading: authLoading } = useUser()

  const perms = useMemo(() => {
    const can = (p: Parameters<typeof hasPermission>[1]) => (role ? hasPermission(role, p) : false)
    return {
      viewOwn: can('VIEW_OWN_SCHEDULE'),
      viewAll: can('VIEW_ALL_SCHEDULES'),
      editOwn: can('EDIT_OWN_SCHEDULE'),
      editAll: can('EDIT_ALL_SCHEDULES'),
      upload: can('UPLOAD_CSV_SCHEDULES'),
      bulk: can('BULK_SCHEDULE_OPERATIONS'),
      draft: can('CREATE_SCHEDULE_DRAFT'),
      submit: can('SUBMIT_SCHEDULE_CHANGES'),
      viewRequests: can('VIEW_SCHEDULE_REQUESTS'),
    }
  }, [role])

  // Schedules
  const [schedules, setSchedules] = useState<TutorSchedule[]>([])
  const [ownTutorIds, setOwnTutorIds] = useState<string[]>([])
  const [noTutorProfile, setNoTutorProfile] = useState(false)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [searchQuery, setSearchQuery] = useState("")
  const [activeTab, setActiveTab] = useState("accordion")
  const [viewMode, setViewMode] = useState<'own' | 'all' | null>(null)
  const [gridRefreshKey, setGridRefreshKey] = useState(0)
  const [reprocessing, setReprocessing] = useState(false)
  const [deduplicating, setDeduplicating] = useState(false)
  const scheduleSeq = useRef(0)

  // Draft / request workflow
  const [draftMode, setDraftMode] = useState(false)
  const [draftChanges, setDraftChanges] = useState<DraftChange[]>([])
  const [savedSignature, setSavedSignature] = useState<string | null>(null)
  const [currentRequest, setCurrentRequest] = useState<any>(null)
  const [isSavingDraft, setIsSavingDraft] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isDiscarding, setIsDiscarding] = useState(false)
  const [showApprovedModal, setShowApprovedModal] = useState(false)
  const [approvedRequestData, setApprovedRequestData] = useState<any>(null)

  const hasPendingRequest = currentRequest?.status === 'pending'
  const hasServerDraft = currentRequest?.status === 'draft'
  const isDraftSaved = hasServerDraft && savedSignature === JSON.stringify(draftChanges)
  const draftBusy = isSavingDraft || isSubmitting || isDiscarding

  // Pick the default view once the role is known: everything for oversight roles, own otherwise
  useEffect(() => {
    if (role && viewMode === null) {
      setViewMode(perms.viewAll ? 'all' : 'own')
    }
  }, [role, perms.viewAll, viewMode])

  // The grid tab is only offered to oversight roles
  useEffect(() => {
    if (!perms.viewAll && activeTab === 'excel') setActiveTab('accordion')
  }, [perms.viewAll, activeTab])

  const fetchSchedules = useCallback(async (mode: 'own' | 'all') => {
    const seq = ++scheduleSeq.current
    setLoading(true)
    setLoadError(null)
    try {
      const response = await fetch(`/api/schedule?viewMode=${mode}`)
      const data = await readJsonSafe(response)
      if (!response.ok) {
        throw new Error(data.error || "Failed to load schedules")
      }
      // Ignore responses from a view the user has already switched away from
      if (seq !== scheduleSeq.current) return
      setSchedules(data.schedules || [])
      setOwnTutorIds(data.ownTutorIds || [])
      setNoTutorProfile(!!data.noTutorProfile)
    } catch (error: any) {
      if (seq !== scheduleSeq.current) return
      setSchedules([])
      setLoadError(error.message || "Failed to load schedules")
    } finally {
      if (seq === scheduleSeq.current) setLoading(false)
    }
  }, [])

  const refreshSchedules = useCallback(() => {
    if (viewMode) fetchSchedules(viewMode)
  }, [viewMode, fetchSchedules])

  const fetchDraftStatus = useCallback(async () => {
    if (!perms.draft) return
    try {
      const response = await fetch('/api/schedule/draft')
      const data = await readJsonSafe(response)
      if (!response.ok) throw new Error(data.error || 'Failed to load your schedule request')

      const request = data.request
      setCurrentRequest(request)
      if (request?.status === 'draft') {
        const changes = toDraftChanges(request.schedule_change_slots)
        setDraftChanges(changes)
        setSavedSignature(JSON.stringify(changes))
        setDraftMode(true)
      } else {
        setSavedSignature(null)
        if (request?.status === 'pending') {
          setDraftMode(false)
          setDraftChanges([])
        }
      }

      // One-time notice for a recently reviewed request
      const reviewed = data.latestReviewed
      if (reviewed?.reviewed_at && typeof window !== 'undefined') {
        const ageDays = (Date.now() - new Date(reviewed.reviewed_at).getTime()) / 86_400_000
        const key = `schedule_review_seen_${reviewed.request_id}`
        if (ageDays <= REVIEW_NOTICE_DAYS && !window.localStorage.getItem(key)) {
          window.localStorage.setItem(key, '1')
          if (reviewed.status === 'approved') {
            setApprovedRequestData(reviewed)
            setShowApprovedModal(true)
          } else if (reviewed.status === 'rejected') {
            toast({
              title: "Schedule change request rejected",
              description: reviewed.rejection_reason || "Your request was not approved.",
              variant: "destructive",
            })
          }
        }
      }
    } catch (error) {
      console.error('Fetch draft status error:', error)
    }
  }, [perms.draft, toast])

  useEffect(() => {
    if (!authLoading && user && viewMode && perms.viewOwn) {
      fetchSchedules(viewMode)
    }
  }, [viewMode, authLoading, user, perms.viewOwn, fetchSchedules])

  useEffect(() => {
    if (!authLoading && user && perms.draft) {
      fetchDraftStatus()
    }
  }, [authLoading, user, perms.draft, fetchDraftStatus])

  // Warn before leaving with unsaved draft changes
  useEffect(() => {
    if (!draftMode || draftChanges.length === 0 || isDraftSaved) return
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', handler)
    return () => window.removeEventListener('beforeunload', handler)
  }, [draftMode, draftChanges.length, isDraftSaved])

  const filteredSchedules = useMemo(() => {
    const query = searchQuery.trim().toLowerCase()
    if (!query) return schedules
    return schedules.filter((s) =>
      s.tutorName.toLowerCase().includes(query) || s.tutorId.toLowerCase().includes(query)
    )
  }, [searchQuery, schedules])

  const findSlot = useCallback((slotId: string) => {
    for (const tutor of schedules) {
      for (const daySlots of Object.values(tutor.days)) {
        const slot = daySlots.find((s) => s.id === slotId)
        if (slot) return { slot, tutorId: tutor.tutorId }
      }
    }
    return null
  }, [schedules])

  const isOwnTutor = useCallback((tutorId: string) => ownTutorIds.includes(tutorId), [ownTutorIds])

  // Which tutors' slots this user can change right now
  const canEditTutor = useCallback((tutorId: string) => {
    if (draftMode) return isOwnTutor(tutorId)
    if (perms.editAll) return true
    // While a request is pending, the tutor's own schedule is locked so it cannot drift from the request
    return perms.editOwn && isOwnTutor(tutorId) && !hasPendingRequest
  }, [draftMode, isOwnTutor, perms.editAll, perms.editOwn, hasPendingRequest])

  const pendingSlotActions = useMemo(() => {
    const map: Record<string, 'modify' | 'delete'> = {}
    if (!draftMode) return map
    for (const c of draftChanges) {
      if (c.original_slot_id && (c.action === 'modify' || c.action === 'delete')) {
        map[c.original_slot_id] = c.action
      }
    }
    return map
  }, [draftMode, draftChanges])

  // Queue a change; a later change to the same slot replaces the earlier one
  const queueChange = (change: DraftChange) => {
    setDraftChanges((prev) => {
      if (change.original_slot_id) {
        return [...prev.filter((c) => c.original_slot_id !== change.original_slot_id), change]
      }
      return [...prev, change]
    })
  }

  // ---------------------------------------------------------------------------
  // Draft workflow
  // ---------------------------------------------------------------------------

  const enterDraftMode = () => {
    if (hasPendingRequest) {
      toast({
        title: "Request already pending",
        description: "You can make new changes after your pending request is reviewed.",
        variant: "destructive",
      })
      return
    }
    if (ownTutorIds.length === 0) {
      toast({
        title: "No tutor profile",
        description: "Your account is not linked to a tutor profile yet. Contact an administrator.",
        variant: "destructive",
      })
      return
    }
    setDraftMode(true)
    if (!hasServerDraft) setDraftChanges([])
    if (perms.viewAll && viewMode === 'all') setViewMode('own')
  }

  /** Save the draft on the server. Returns true on success. */
  const persistDraft = async (): Promise<boolean> => {
    try {
      const response = await fetch('/api/schedule/draft', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ slots: draftChanges }),
      })
      const data = await readJsonSafe(response)
      if (!response.ok) {
        throw new Error(data.error || 'Failed to save draft')
      }
      if (data.request) setCurrentRequest(data.request)
      setSavedSignature(JSON.stringify(draftChanges))
      return true
    } catch (error: any) {
      toast({ title: "Could not save draft", description: error.message, variant: "destructive" })
      return false
    }
  }

  const saveDraft = async () => {
    if (draftBusy) return
    if (draftChanges.length === 0) {
      toast({ title: "No changes", description: "Make some changes to your schedule before saving." })
      return
    }
    setIsSavingDraft(true)
    try {
      if (await persistDraft()) {
        toast({ title: "Draft saved", description: "Your changes are saved. Submit them when you are ready." })
      }
    } finally {
      setIsSavingDraft(false)
    }
  }

  const submitForApproval = async () => {
    if (draftBusy) return
    if (draftChanges.length === 0) {
      toast({ title: "No changes", description: "Make some changes to your schedule before submitting." })
      return
    }

    setIsSubmitting(true)
    try {
      // Always submit exactly what is on screen
      if (!isDraftSaved && !(await persistDraft())) return

      const response = await fetch('/api/schedule/submit', { method: 'POST' })
      const data = await readJsonSafe(response)
      if (!response.ok) {
        throw new Error(data.error || 'Failed to submit for approval')
      }

      toast({
        title: "Submitted for approval",
        description: "An administrator will review your schedule changes.",
      })
      setDraftMode(false)
      setDraftChanges([])
      setSavedSignature(null)
      await fetchDraftStatus()
    } catch (error: any) {
      toast({ title: "Could not submit", description: error.message, variant: "destructive" })
      fetchDraftStatus()
    } finally {
      setIsSubmitting(false)
    }
  }

  const discardDraft = async () => {
    if (draftBusy) return
    // Nothing saved and nothing changed: just leave draft mode
    if (!hasServerDraft && draftChanges.length === 0) {
      setDraftMode(false)
      return
    }
    if (!confirm('Discard your draft changes? This cannot be undone.')) return

    setIsDiscarding(true)
    try {
      if (hasServerDraft) {
        const response = await fetch('/api/schedule/draft', { method: 'DELETE' })
        const data = await readJsonSafe(response)
        if (!response.ok) {
          throw new Error(data.error || 'Failed to discard draft')
        }
      }
      setDraftMode(false)
      setDraftChanges([])
      setSavedSignature(null)
      setCurrentRequest(null)
      toast({ title: "Draft discarded" })
    } catch (error: any) {
      toast({ title: "Could not discard draft", description: error.message, variant: "destructive" })
    } finally {
      setIsDiscarding(false)
    }
  }

  // ---------------------------------------------------------------------------
  // Slot edits (direct, or queued into the draft)
  // ---------------------------------------------------------------------------

  // Edit dialog shows errors inline, so this only throws
  const handleEditSlot = async (slotId: string, updates: any) => {
    if (draftMode) {
      const found = findSlot(slotId)
      if (!found || !isOwnTutor(found.tutorId)) {
        throw new Error("You can only change your own schedule")
      }
      queueChange({
        action: 'modify',
        original_slot_id: slotId,
        day_of_week: updates.day_of_week ?? found.slot.dayOfWeek,
        start_time: updates.start_time ?? found.slot.startTime,
        end_time: updates.end_time ?? found.slot.endTime,
      })
      return
    }

    const response = await fetch(`/api/schedule/slot/${slotId}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(updates),
    })
    const data = await readJsonSafe(response)
    if (!response.ok) {
      throw new Error(data.error || "Failed to update slot")
    }
    toast({ title: "Slot updated" })
    refreshSchedules()
  }

  const handleDeleteSlot = async (slotId: string) => {
    if (draftMode) {
      const found = findSlot(slotId)
      if (!found || !isOwnTutor(found.tutorId)) {
        toast({ title: "Not allowed", description: "You can only change your own schedule", variant: "destructive" })
        return
      }
      queueChange({
        action: 'delete',
        original_slot_id: slotId,
        day_of_week: found.slot.dayOfWeek,
        start_time: found.slot.startTime,
        end_time: found.slot.endTime,
      })
      return
    }

    try {
      const response = await fetch(`/api/schedule/slot/${slotId}`, { method: "DELETE" })
      const data = await readJsonSafe(response)
      if (!response.ok) {
        throw new Error(data.error || "Failed to delete slot")
      }
      toast({ title: "Slot deleted" })
      refreshSchedules()
    } catch (error: any) {
      toast({ title: "Could not delete slot", description: error.message, variant: "destructive" })
      throw error
    }
  }

  const handleAddSlot = async (data: any) => {
    if (draftMode) {
      queueChange({
        action: 'add',
        day_of_week: data.day_of_week,
        start_time: data.start_time,
        end_time: data.end_time,
      })
      return
    }

    try {
      const response = await fetch("/api/schedule/slot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      })
      const responseData = await readJsonSafe(response)
      if (!response.ok) {
        throw new Error(responseData.error || "Failed to add slot")
      }
      toast({ title: "Slot added" })
      refreshSchedules()
    } catch (error: any) {
      toast({ title: "Could not add slot", description: error.message, variant: "destructive" })
      throw error
    }
  }

  // ---------------------------------------------------------------------------
  // Bulk operations (full access only)
  // ---------------------------------------------------------------------------

  const handleUploadSuccess = (responseData?: any) => {
    const parts: string[] = []
    if (responseData?.tutorsMatched > 0) parts.push(`${responseData.tutorsMatched} tutor(s) matched`)
    if (responseData?.tutorsCreated > 0) parts.push(`${responseData.tutorsCreated} new tutor(s) created`)
    if (responseData?.slotsCreated > 0) parts.push(`${responseData.slotsCreated} slot(s) imported`)
    toast({ title: "Schedule imported", description: parts.join(", ") || "Schedule uploaded successfully" })
    refreshSchedules()
    setGridRefreshKey((k) => k + 1)
  }

  const handleReprocess = async () => {
    if (reprocessing) return
    if (!confirm("Split every slot longer than one hour into one-hour slots?")) return

    setReprocessing(true)
    try {
      const response = await fetch("/api/schedule/reprocess", { method: "POST" })
      const result = await readJsonSafe(response)
      if (!response.ok) {
        throw new Error(result.error || result.message || "Failed to re-process schedules")
      }
      toast({
        title: "Schedules updated",
        description: result.slotsProcessed
          ? `Split ${result.slotsProcessed} slot(s) into ${result.newSlotsCreated} one-hour slots`
          : result.message,
      })
      refreshSchedules()
      setGridRefreshKey((k) => k + 1)
    } catch (error: any) {
      toast({ title: "Could not split slots", description: error.message, variant: "destructive" })
      refreshSchedules()
    } finally {
      setReprocessing(false)
    }
  }

  const handleDeduplicate = async () => {
    if (deduplicating) return
    if (!confirm("Remove all duplicate time slots?")) return

    setDeduplicating(true)
    try {
      const response = await fetch("/api/schedule/deduplicate", { method: "POST" })
      const result = await readJsonSafe(response)
      if (!response.ok) {
        throw new Error(result.error || "Failed to remove duplicates")
      }
      toast({
        title: result.duplicatesRemoved > 0 ? "Duplicates removed" : "No duplicates",
        description: result.duplicatesRemoved > 0
          ? `Removed ${result.duplicatesRemoved} of ${result.duplicatesFound} duplicate slot(s)` +
            (result.errorCount > 0 ? ` (${result.errorCount} could not be removed)` : "")
          : "There were no duplicate slots to remove.",
      })
      if (result.duplicatesRemoved > 0) {
        refreshSchedules()
        setGridRefreshKey((k) => k + 1)
      }
    } catch (error: any) {
      toast({ title: "Could not remove duplicates", description: error.message, variant: "destructive" })
    } finally {
      setDeduplicating(false)
    }
  }

  // ---------------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------------

  if (authLoading) {
    return (
      <div className="flex items-center justify-center py-24">
        <Loader2 className="h-6 w-6 animate-spin text-primary" />
      </div>
    )
  }

  if (!user || !perms.viewOwn) {
    return (
      <div className="p-6">
        <Card className="mx-auto max-w-lg p-8 text-center">
          <AlertCircle className="mx-auto mb-3 h-8 w-8 text-muted-foreground" />
          <h1 className="text-lg font-semibold text-foreground">Schedules are for tutoring staff</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Your account does not have access to tutor schedules.
          </p>
        </Card>
      </div>
    )
  }

  const showEditButton = perms.draft && !draftMode && !hasPendingRequest && ownTutorIds.length > 0

  return (
    <div className="p-6 space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">Tutor Schedules</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {perms.upload ? "Upload and manage tutor availability" : "View tutor availability"}
          </p>
        </div>
        {perms.viewRequests ? (
          <Button variant="outline" size="sm" onClick={() => router.push('/admin/availability')}>
            <ClipboardList className="h-4 w-4 mr-2" />
            Availability Approvals
          </Button>
        ) : ownTutorIds.length > 0 ? (
          <Button size="sm" onClick={() => router.push('/availability')}>
            <Pencil className="h-4 w-4 mr-2" />
            Change my availability
          </Button>
        ) : null}
      </div>

      {!perms.editAll && ownTutorIds.length > 0 && (
        <p className="rounded-md border bg-muted/40 px-4 py-3 text-sm text-muted-foreground">
          To change your hours, go to <a href="/availability" className="font-medium text-primary underline-offset-4 hover:underline">My availability</a>.
          Fixed hours go through an administrator&apos;s approval; on-call hours you can open or close yourself.
        </p>
      )}

      {draftMode && (
        <DraftModeBanner
          onSave={saveDraft}
          onSubmit={submitForApproval}
          onDiscard={discardDraft}
          onRemoveChange={(index) => setDraftChanges((prev) => prev.filter((_, i) => i !== index))}
          isSaving={isSavingDraft}
          isSubmitting={isSubmitting}
          isDiscarding={isDiscarding}
          changeCount={draftChanges.length}
          changes={draftChanges}
          isSaved={isDraftSaved}
        />
      )}

      {!draftMode && hasPendingRequest && (
        <PendingRequestBanner
          requestId={currentRequest.request_id}
          submittedAt={currentRequest.submitted_at}
          changeCount={currentRequest.schedule_change_slots?.length || 0}
        />
      )}

      <ApprovedNotificationModal
        open={showApprovedModal}
        onClose={() => {
          setShowApprovedModal(false)
          refreshSchedules()
        }}
        approvedAt={approvedRequestData?.reviewed_at}
        changeCount={approvedRequestData?.schedule_change_slots?.length}
        adminNotes={approvedRequestData?.admin_notes}
      />

      {perms.upload && <UploadSection onUploadSuccess={handleUploadSuccess} />}

      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-lg font-semibold text-foreground">Current Schedules</h2>
            {perms.viewAll && (
              <div className="flex items-center gap-1 rounded-md bg-muted p-1">
                <Button
                  variant={viewMode === 'own' ? 'default' : 'ghost'}
                  size="sm"
                  onClick={() => setViewMode('own')}
                  className="h-8 px-3"
                >
                  <User className="h-4 w-4 mr-1" />
                  My Schedule
                </Button>
                <Button
                  variant={viewMode === 'all' ? 'default' : 'ghost'}
                  size="sm"
                  onClick={() => setViewMode('all')}
                  className="h-8 px-3"
                  disabled={draftMode}
                  title={draftMode ? "Finish or discard your draft first" : undefined}
                >
                  <Users className="h-4 w-4 mr-1" />
                  All Schedules
                </Button>
              </div>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {showEditButton && (
              <Button size="sm" onClick={enterDraftMode}>
                <Pencil className="h-4 w-4 mr-2" />
                Request Schedule Change
              </Button>
            )}
            {perms.bulk && (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleDeduplicate}
                  disabled={loading || deduplicating || reprocessing}
                >
                  {deduplicating ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Filter className="h-4 w-4 mr-2" />}
                  {deduplicating ? "Removing..." : "Remove Duplicates"}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleReprocess}
                  disabled={loading || reprocessing || deduplicating}
                >
                  {reprocessing ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Zap className="h-4 w-4 mr-2" />}
                  {reprocessing ? "Processing..." : "Split into 1-Hour Slots"}
                </Button>
              </>
            )}
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                refreshSchedules()
                setGridRefreshKey((k) => k + 1)
              }}
              disabled={loading}
            >
              <RefreshCw className={`h-4 w-4 mr-2 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </Button>
          </div>
        </div>

        <Tabs defaultValue="accordion" value={activeTab} onValueChange={setActiveTab}>
          {perms.viewAll && (
            <TabsList>
              <TabsTrigger value="accordion">By Tutor</TabsTrigger>
              <TabsTrigger value="excel">Lead Tutor Grid</TabsTrigger>
            </TabsList>
          )}

          <TabsContent value="accordion" className="space-y-4">
            {schedules.length > 1 && (
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Search tutors..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-10"
                />
              </div>
            )}

            {loading ? (
              <div className="flex items-center justify-center py-12">
                <Loader2 className="h-6 w-6 animate-spin text-primary" />
                <span className="ml-2 text-sm text-muted-foreground">Loading schedules...</span>
              </div>
            ) : loadError ? (
              <div className="rounded-md border border-destructive/30 bg-destructive/10 p-5">
                <div className="flex items-start gap-3">
                  <AlertCircle className="mt-0.5 h-5 w-5 flex-shrink-0 text-destructive" />
                  <div>
                    <p className="font-medium text-destructive">Could not load schedules</p>
                    <p className="mt-1 text-sm text-destructive">{loadError}</p>
                    <Button variant="outline" size="sm" className="mt-3" onClick={refreshSchedules}>
                      Try again
                    </Button>
                  </div>
                </div>
              </div>
            ) : viewMode === 'own' && noTutorProfile ? (
              <Card className="p-10 text-center">
                <h3 className="font-semibold text-foreground">No tutor profile linked</h3>
                <p className="mt-1 text-sm text-muted-foreground">
                  Your account is not linked to a tutor profile, so there is no personal schedule to show.
                  {perms.viewAll ? " Switch to All Schedules to see everyone's availability." : " Contact an administrator to link your account."}
                </p>
              </Card>
            ) : filteredSchedules.length > 0 ? (
              <div className="space-y-2">
                {schedules.length > 1 && (
                  <p className="text-sm text-muted-foreground">
                    Showing {filteredSchedules.length} tutor{filteredSchedules.length !== 1 ? 's' : ''}
                    {searchQuery && ` matching "${searchQuery}"`}
                  </p>
                )}
                <TutorScheduleView
                  schedules={filteredSchedules}
                  onEditSlot={handleEditSlot}
                  onDeleteSlot={handleDeleteSlot}
                  onAddSlot={handleAddSlot}
                  canEditTutor={canEditTutor}
                  pendingSlotActions={pendingSlotActions}
                />
              </div>
            ) : (
              <Card className="p-10 text-center">
                <p className="text-sm text-muted-foreground">
                  {searchQuery
                    ? `No tutors found matching "${searchQuery}"`
                    : perms.upload
                      ? "No schedules yet. Upload a schedule file to get started."
                      : "No schedules to show yet."}
                </p>
              </Card>
            )}
          </TabsContent>

          {perms.viewAll && (
            <TabsContent value="excel">
              {activeTab === 'excel' && (
                <LeadTutorSchedulesView canEdit={perms.editAll} refreshKey={gridRefreshKey} />
              )}
            </TabsContent>
          )}
        </Tabs>
      </div>
    </div>
  )
}
