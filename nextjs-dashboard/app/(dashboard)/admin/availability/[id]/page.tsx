'use client'

/**
 * Administrator review of one availability request.
 * Approve as is, or edit the hours and send them back to the tutor.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import { toast } from 'sonner'
import { ArrowLeft, Check, CircleAlert, Loader2, PencilLine, RotateCcw, Send, Undo2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { AvailabilityGrid, GridLegend } from '@/components/availability/availability-grid'
import {
  BrushPicker,
  HoursSummary,
  ProposalHistory,
  StatusBadge,
  WorkflowSteps,
  proposalCell,
  useSlotEditor,
  type ProposalEventView,
} from '@/components/availability/workflow'
import {
  canTakeAction,
  diffSlots,
  readinessProblems,
  slotKey,
  type HourSlot,
  type ProposalStatus,
  type SlotType,
} from '@/lib/availability'

interface Detail {
  proposal: {
    proposal_id: string
    status: ProposalStatus
    version: number
    tutor_note: string | null
    admin_note: string | null
    slots: HourSlot[]
    events: ProposalEventView[]
  }
  tutor: { tutor_id: string; tutor_name: string }
  live: (HourSlot & { is_available: boolean })[]
  required_fixed_hours: number
  sessions_outside: { appointment_id: string; appointment_date: string; start_time: string; end_time: string }[]
  sessions_outside_count: number
}

type Compare = 'none' | 'live' | 'previous'

function toMap(slots: HourSlot[]) {
  return new Map(slots.map((s) => [slotKey(s.day_of_week, s.hour), s.slot_type as SlotType]))
}

export default function AdminAvailabilityReviewPage() {
  const { id } = useParams<{ id: string }>()
  const [detail, setDetail] = useState<Detail | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/admin/availability/${id}`, { cache: 'no-store' })
      const body = await res.json().catch(() => ({}))
      if (!res.ok) {
        setError(body?.error ?? 'Could not load this request.')
        return
      }
      setDetail(body)
      setError(null)
    } catch {
      setError('Could not load this request. Check your connection.')
    } finally {
      setLoading(false)
    }
  }, [id])

  useEffect(() => {
    load()
  }, [load])

  if (loading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" aria-label="Loading" />
      </div>
    )
  }
  if (error || !detail) {
    return (
      <div className="mx-auto max-w-2xl space-y-4 px-4 py-10">
        <BackLink />
        <Card>
          <CardHeader>
            <CardTitle>Availability request</CardTitle>
            <CardDescription className="text-base">{error}</CardDescription>
          </CardHeader>
          <CardContent>
            <Button variant="outline" onClick={() => { setLoading(true); load() }}>
              <RotateCcw className="mr-2 h-4 w-4" aria-hidden /> Try again
            </Button>
          </CardContent>
        </Card>
      </div>
    )
  }
  return <Review key={`${detail.proposal.proposal_id}-${detail.proposal.version}-${detail.proposal.status}`} detail={detail} onChanged={load} />
}

function BackLink() {
  return (
    <Link href="/admin/availability" className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground">
      <ArrowLeft className="h-4 w-4" aria-hidden /> All requests
    </Link>
  )
}

function Review({ detail, onChanged }: { detail: Detail; onChanged: () => Promise<void> }) {
  const { proposal, tutor, required_fixed_hours: required } = detail
  const status = proposal.status
  const canReview = canTakeAction('approve', status)
  const editor = useSlotEditor(proposal.slots)
  const [editing, setEditing] = useState(false)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState<null | 'approve' | 'propose'>(null)

  const liveSlots = useMemo(
    () =>
      detail.live
        .filter((h) => h.slot_type === 'fixed' || h.is_available)
        .map(({ day_of_week, hour, slot_type }) => ({ day_of_week, hour, slot_type })),
    [detail.live]
  )
  // The version before the latest one (e.g. the tutor's, when they edited the admin's suggestion)
  const previous = useMemo(() => {
    const evs = proposal.events.filter((e) => e.action === 'submitted' || e.action === 'changes_proposed')
    return evs.length >= 2 ? evs[evs.length - 2].slots : null
  }, [proposal.events])

  const [compare, setCompare] = useState<Compare>(() => (previous ? 'previous' : liveSlots.length ? 'live' : 'none'))

  const storedMap = useMemo(() => toMap(proposal.slots), [proposal.slots])
  const baseline = editing
    ? storedMap
    : compare === 'live'
      ? toMap(liveSlots)
      : compare === 'previous' && previous
        ? toMap(previous)
        : undefined
  const shownMap = editing ? editor.map : storedMap
  const edits = diffSlots(proposal.slots, editor.slots).length
  const problems = readinessProblems(editing ? editor.slots : proposal.slots, required)

  const send = async (action: 'approve' | 'propose_changes') => {
    setBusy(action === 'approve' ? 'approve' : 'propose')
    try {
      const res = await fetch(`/api/admin/availability/${proposal.proposal_id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(action === 'approve' ? { action, note } : { action, note, slots: editor.slots }),
      })
      const body = await res.json().catch(() => ({}))
      if (!res.ok) {
        toast.error(body?.error ?? 'Something went wrong. Please try again.')
        if (res.status === 409) await onChanged()
        return
      }
      toast.success(
        action === 'approve'
          ? `${tutor.tutor_name}'s schedule is approved and live.`
          : `Changes sent to ${tutor.tutor_name} to confirm.`
      )
      await onChanged()
    } catch {
      toast.error('Something went wrong. Check your connection.')
    } finally {
      setBusy(null)
    }
  }

  const headline =
    status === 'submitted'
      ? proposal.version > 1
        ? `${tutor.tutor_name} edited your suggestion and sent it back`
        : `${tutor.tutor_name} sent their availability`
      : status === 'tutor_confirmed'
        ? `${tutor.tutor_name} accepted your changes`
        : status === 'changes_proposed'
          ? `Waiting for ${tutor.tutor_name} to respond`
          : status === 'approved'
            ? `${tutor.tutor_name}'s schedule is approved`
            : status === 'withdrawn'
              ? `${tutor.tutor_name} withdrew this request`
              : `${tutor.tutor_name} is still drafting`

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
      <BackLink />
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">{headline}</h1>
          <p className="mt-1 text-base text-muted-foreground">
            {status === 'tutor_confirmed'
              ? 'Give final approval to make these hours live.'
              : canReview
                ? 'Approve the hours as they are, or edit them and send them back for the tutor to confirm.'
                : 'No action is needed from you right now.'}
          </p>
        </div>
        <StatusBadge status={status} />
      </header>

      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <Card>
          <CardHeader className="gap-4">
            <WorkflowSteps status={status} />
            {proposal.tutor_note && (
              <div className="rounded-md border bg-muted/40 px-4 py-3 text-sm">
                <span className="font-semibold">Tutor&apos;s note: </span>
                {proposal.tutor_note}
              </div>
            )}
            <div className="flex flex-wrap items-center justify-between gap-3">
              {editing ? (
                <BrushPicker brush={editor.brush} onChange={editor.setBrush} />
              ) : (
                <CompareSelect value={compare} onChange={setCompare} hasPrevious={!!previous} hasLive={liveSlots.length > 0} />
              )}
              <HoursSummary slots={editing ? editor.slots : proposal.slots} required={required} />
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <AvailabilityGrid cell={proposalCell(shownMap, baseline)} onPaint={editing ? editor.paint : undefined} readOnly={!editing} />
            <GridLegend items={baseline ? ['fixed', 'open', 'changed', 'removed'] : ['fixed', 'open']} />

            {detail.sessions_outside_count > 0 && (
              <p className="flex items-start gap-2 rounded-md border border-brand-200 bg-brand-50 px-4 py-3 text-sm text-brand-900">
                <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                {detail.sessions_outside_count} upcoming session{detail.sessions_outside_count === 1 ? ' is' : 's are'} booked
                outside these hours (first: {detail.sessions_outside[0]?.appointment_date}{' '}
                {detail.sessions_outside[0]?.start_time.slice(0, 5)}). Approving keeps those bookings; reschedule them if
                needed.
              </p>
            )}

            {canReview && (
              <>
                <div className="space-y-2">
                  <Label htmlFor="admin-note">
                    {editing ? 'Message to the tutor about your changes' : 'Note to the tutor (optional)'}
                  </Label>
                  <Textarea
                    id="admin-note"
                    value={note}
                    maxLength={1000}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder={editing ? 'For example: We need coverage on Thursday afternoons.' : ''}
                    className="min-h-[80px] text-base"
                  />
                </div>

                {problems.length > 0 && (
                  <p className="flex items-start gap-2 text-sm text-destructive" role="status">
                    <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                    {problems.join(' ')}
                    {!editing && ' Edit the hours and send them to the tutor.'}
                  </p>
                )}

                <div className="flex flex-wrap justify-end gap-2">
                  {editing ? (
                    <>
                      <Button
                        variant="ghost"
                        disabled={!!busy}
                        onClick={() => {
                          editor.setSlots(proposal.slots)
                          setEditing(false)
                        }}
                      >
                        <Undo2 className="mr-2 h-4 w-4" aria-hidden /> Discard edits
                      </Button>
                      <Button disabled={!!busy || edits === 0 || problems.length > 0} onClick={() => send('propose_changes')}>
                        {busy === 'propose' ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden /> : <Send className="mr-2 h-4 w-4" aria-hidden />}
                        Send {edits > 0 ? `${edits} change${edits === 1 ? '' : 's'}` : 'changes'} to tutor
                      </Button>
                    </>
                  ) : (
                    <>
                      <Button variant="outline" disabled={!!busy} onClick={() => setEditing(true)}>
                        <PencilLine className="mr-2 h-4 w-4" aria-hidden /> Edit hours
                      </Button>
                      <Button disabled={!!busy || problems.length > 0} onClick={() => send('approve')}>
                        {busy === 'approve' ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden /> : <Check className="mr-2 h-4 w-4" aria-hidden />}
                        {status === 'tutor_confirmed' ? 'Give final approval' : 'Approve'}
                      </Button>
                    </>
                  )}
                </div>
              </>
            )}
          </CardContent>
        </Card>

        <Card className="h-fit">
          <CardHeader>
            <CardTitle className="text-lg">History</CardTitle>
          </CardHeader>
          <CardContent>
            <ProposalHistory events={proposal.events} />
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

function CompareSelect({
  value,
  onChange,
  hasPrevious,
  hasLive,
}: {
  value: Compare
  onChange: (c: Compare) => void
  hasPrevious: boolean
  hasLive: boolean
}) {
  const options: { v: Compare; label: string; show: boolean }[] = [
    { v: 'previous', label: 'Changes from last round', show: hasPrevious },
    { v: 'live', label: 'Changes from current schedule', show: hasLive },
    { v: 'none', label: 'No highlights', show: true },
  ]
  return (
    <div role="radiogroup" aria-label="Highlight" className="inline-flex flex-wrap rounded-lg border bg-muted/40 p-1">
      {options
        .filter((o) => o.show)
        .map((o) => (
          <button
            key={o.v}
            type="button"
            role="radio"
            aria-checked={value === o.v}
            onClick={() => onChange(o.v)}
            className={
              'rounded-md px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ' +
              (value === o.v ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground')
            }
          >
            {o.label}
          </button>
        ))}
    </div>
  )
}
