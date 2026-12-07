'use client'

/**
 * Tutor: weekly availability.
 *
 * "Current schedule" — the approved, live hours. Fixed hours are locked; on-call
 *   hours can be opened or closed right away (administrators are notified).
 * "Approval request" — propose a schedule, answer the administrator's
 *   suggested changes, and follow it to final approval.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import { CalendarCheck, Loader2, RotateCcw, Send, Save, Undo2, Check, PencilLine, CircleAlert } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import { Label } from '@/components/ui/label'
import { AvailabilityGrid, GridLegend, type CellView } from '@/components/availability/availability-grid'
import {
  BrushPicker,
  HoursSummary,
  LockedHint,
  ProposalHistory,
  StatusBadge,
  WorkflowSteps,
  proposalCell,
  useSlotEditor,
  type ProposalEventView,
} from '@/components/availability/workflow'
import {
  readinessProblems,
  sameSlots,
  slotKey,
  diffSlots,
  type HourSlot,
  type ProposalStatus,
  type SlotType,
} from '@/lib/availability'

interface LiveHour extends HourSlot {
  is_available: boolean
}

interface Proposal {
  proposal_id: string
  status: ProposalStatus
  version: number
  tutor_note: string | null
  admin_note: string | null
  updated_at: string
  slots: HourSlot[]
  events: ProposalEventView[]
}

interface Data {
  tutor: { tutor_id: string; tutor_name: string }
  required_fixed_hours: number
  live: LiveHour[]
  proposal: Proposal | null
  last_approved: { approved_at: string; admin_note: string | null } | null
}

async function readError(res: Response, fallback: string) {
  try {
    const body = await res.json()
    return typeof body?.error === 'string' ? body.error : fallback
  } catch {
    return fallback
  }
}

export default function MyAvailabilityPage() {
  const [data, setData] = useState<Data | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<{ message: string; notLinked?: boolean } | null>(null)
  const [tab, setTab] = useState<'current' | 'request'>('current')
  const tabChosen = useRef(false)

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/availability/me', { cache: 'no-store' })
      if (!res.ok) {
        const body = await res.json().catch(() => ({}))
        setLoadError({ message: body?.error ?? 'Could not load your availability.', notLinked: body?.code === 'not_linked' })
        return
      }
      const next: Data = await res.json()
      setData(next)
      setLoadError(null)
      if (!tabChosen.current) {
        tabChosen.current = true
        const needsMe = next.proposal && (next.proposal.status === 'draft' || next.proposal.status === 'changes_proposed')
        setTab(needsMe || next.live.length === 0 ? 'request' : 'current')
      }
    } catch {
      setLoadError({ message: 'Could not load your availability. Check your connection and try again.' })
    } finally {
      setLoading(false)
    }
  }, [])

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

  if (loadError || !data) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-10">
        <Card>
          <CardHeader>
            <CardTitle>My availability</CardTitle>
            <CardDescription>{loadError?.message ?? 'Could not load your availability.'}</CardDescription>
          </CardHeader>
          {!loadError?.notLinked && (
            <CardContent>
              <Button variant="outline" onClick={() => { setLoading(true); load() }}>
                <RotateCcw className="mr-2 h-4 w-4" aria-hidden /> Try again
              </Button>
            </CardContent>
          )}
        </Card>
      </div>
    )
  }

  const proposal = data.proposal
  const needsMe = proposal && (proposal.status === 'draft' || proposal.status === 'changes_proposed')

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">My availability</h1>
          <p className="mt-1 text-base text-muted-foreground">
            You have {data.required_fixed_hours} fixed hour{data.required_fixed_hours === 1 ? '' : 's'} a week that you
            always attend and are paid for. Your other hours are on call: you come in only when a session is booked.
          </p>
        </div>
        {proposal && <StatusBadge status={proposal.status} />}
      </header>

      <Tabs value={tab} onValueChange={(v) => setTab(v as 'current' | 'request')}>
        <TabsList>
          <TabsTrigger value="current">Current schedule</TabsTrigger>
          <TabsTrigger value="request" className="gap-2">
            Approval request
            {needsMe && <span className="h-2 w-2 rounded-full bg-primary" aria-label="needs your action" />}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="current" className="mt-4">
          <CurrentSchedule data={data} onSaved={load} onStartRequest={() => setTab('request')} />
        </TabsContent>
        <TabsContent value="request" className="mt-4">
          <ApprovalRequest data={data} onChanged={load} />
        </TabsContent>
      </Tabs>
    </div>
  )
}

/* ---------------------------------------------------------------------------
 * Current (live) schedule: open/close on-call hours
 * ------------------------------------------------------------------------- */

function CurrentSchedule({
  data,
  onSaved,
  onStartRequest,
}: {
  data: Data
  onSaved: () => Promise<void>
  onStartRequest: () => void
}) {
  const live = useMemo(() => new Map(data.live.map((h) => [slotKey(h.day_of_week, h.hour), h])), [data.live])
  // key -> wanted open state (only cells the tutor changed)
  const [pending, setPending] = useState<Map<string, boolean>>(new Map())
  const [saving, setSaving] = useState(false)
  const dragTarget = useRef(true)

  useEffect(() => setPending(new Map()), [data.live])

  const isOpen = (key: string) => {
    if (pending.has(key)) return pending.get(key)!
    const h = live.get(key)
    return !!h && h.is_available
  }

  const cell = (day: number, hour: number): CellView => {
    const key = slotKey(day, hour)
    const h = live.get(key)
    if (h?.slot_type === 'fixed') return { state: 'fixed', locked: true }
    const open = isOpen(key)
    const state = open ? 'open' : h ? 'closed' : 'none'
    return { state, changed: pending.has(key) }
  }

  const paint = (day: number, hour: number, first: boolean) => {
    const key = slotKey(day, hour)
    if (live.get(key)?.slot_type === 'fixed') return
    if (first) dragTarget.current = !isOpen(key)
    const target = dragTarget.current
    setPending((prev) => {
      const next = new Map(prev)
      const h = live.get(key)
      const original = !!h && h.is_available
      if (target === original) next.delete(key)
      else next.set(key, target)
      return next
    })
  }

  const save = async () => {
    setSaving(true)
    try {
      const changes = [...pending.entries()].map(([key, open]) => {
        const [day_of_week, hour] = key.split('-').map(Number)
        return { day_of_week, hour, open }
      })
      const res = await fetch('/api/availability/me/hours', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ changes }),
      })
      if (!res.ok) {
        toast.error(await readError(res, 'Could not save your hours.'))
        return
      }
      const body = await res.json()
      toast.success(
        [body.opened ? `${body.opened} hour${body.opened === 1 ? '' : 's'} opened` : '', body.closed ? `${body.closed} closed` : '']
          .filter(Boolean)
          .join(', ') || 'Saved'
      )
      await onSaved()
    } catch {
      toast.error('Could not save your hours. Check your connection.')
    } finally {
      setSaving(false)
    }
  }

  const fixedCount = data.live.filter((h) => h.slot_type === 'fixed').length
  const openCount = data.live.filter((h) => h.slot_type === 'open' && h.is_available).length

  if (data.live.length === 0) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-xl">
            <CalendarCheck className="h-5 w-5 text-primary" aria-hidden /> No approved schedule yet
          </CardTitle>
          <CardDescription className="text-base">
            Propose your weekly hours and send them to an administrator. Once approved they appear here and students can
            book you.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button onClick={onStartRequest}>Set up my schedule</Button>
        </CardContent>
      </Card>
    )
  }

  return (
    <Card>
      <CardHeader className="gap-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle className="text-xl">Current schedule</CardTitle>
            <CardDescription className="mt-1 text-base">
              Click or drag over on-call hours to open or close them. Changes take effect when you save, with no approval
              needed. Fixed hours change only through an approval request.
            </CardDescription>
          </div>
          <div className="text-sm text-muted-foreground">
            {fixedCount} fixed · {openCount} on call
            {data.last_approved?.approved_at && (
              <> · approved {new Date(data.last_approved.approved_at).toLocaleDateString()}</>
            )}
          </div>
        </div>
        <GridLegend items={['fixed', 'open', 'closed', 'changed']} />
      </CardHeader>
      <CardContent className="space-y-4">
        <AvailabilityGrid cell={cell} onPaint={paint} />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <LockedHint>Need different fixed hours? Use the Approval request tab.</LockedHint>
          <div className="flex gap-2">
            <Button variant="outline" disabled={pending.size === 0 || saving} onClick={() => setPending(new Map())}>
              <Undo2 className="mr-2 h-4 w-4" aria-hidden /> Discard
            </Button>
            <Button disabled={pending.size === 0 || saving} onClick={save}>
              {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden /> : <Save className="mr-2 h-4 w-4" aria-hidden />}
              Save {pending.size > 0 ? `${pending.size} change${pending.size === 1 ? '' : 's'}` : 'changes'}
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  )
}

/* ---------------------------------------------------------------------------
 * Approval request
 * ------------------------------------------------------------------------- */

function liveAsSlots(live: LiveHour[]): HourSlot[] {
  return live
    .filter((h) => h.slot_type === 'fixed' || h.is_available)
    .map(({ day_of_week, hour, slot_type }) => ({ day_of_week, hour, slot_type }))
}

function ApprovalRequest({ data, onChanged }: { data: Data; onChanged: () => Promise<void> }) {
  const proposal = data.proposal
  const status = proposal?.status
  const [editing, setEditing] = useState(false)

  // What the editor starts from: the draft, the admin's version, or the live schedule
  const startSlots = useMemo(
    () => (proposal ? proposal.slots : liveAsSlots(data.live)),
    [proposal, data.live]
  )

  // Tutor's own last-sent version (to show what the admin changed)
  const lastSentByTutor = useMemo(() => {
    const ev = proposal?.events.filter((e) => e.actor_side === 'tutor' && e.action === 'submitted').at(-1)
    return ev?.slots ?? null
  }, [proposal])

  useEffect(() => {
    setEditing(status === 'draft')
  }, [status, proposal?.version])

  if (!proposal) {
    return (
      <StartRequest
        required={data.required_fixed_hours}
        initial={startSlots}
        hasLive={data.live.length > 0}
        onChanged={onChanged}
      />
    )
  }

  if (editing && (status === 'draft' || status === 'changes_proposed')) {
    return (
      <Editor
        key={`${proposal.proposal_id}-${proposal.version}`}
        proposal={proposal}
        required={data.required_fixed_hours}
        initial={proposal.slots}
        baseline={status === 'changes_proposed' ? proposal.slots : undefined}
        onCancel={status === 'changes_proposed' ? () => setEditing(false) : undefined}
        onChanged={onChanged}
      />
    )
  }

  return (
    <ProposalView
      proposal={proposal}
      required={data.required_fixed_hours}
      compareTo={status === 'changes_proposed' ? lastSentByTutor : null}
      onEdit={() => setEditing(true)}
      onChanged={onChanged}
    />
  )
}

function StartRequest({
  required,
  initial,
  hasLive,
  onChanged,
}: {
  required: number
  initial: HourSlot[]
  hasLive: boolean
  onChanged: () => Promise<void>
}) {
  const [started, setStarted] = useState(!hasLive)
  if (!started) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-xl">No request in progress</CardTitle>
          <CardDescription className="text-base">
            Your current schedule is approved. To change your fixed hours or rework your week, start a new request. It
            starts from your current schedule, and nothing changes until an administrator approves it.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button onClick={() => setStarted(true)}>
            <PencilLine className="mr-2 h-4 w-4" aria-hidden /> Start a new request
          </Button>
        </CardContent>
      </Card>
    )
  }
  return <Editor proposal={null} required={required} initial={initial} onChanged={onChanged} onCancel={hasLive ? () => setStarted(false) : undefined} />
}

function Editor({
  proposal,
  required,
  initial,
  baseline,
  onCancel,
  onChanged,
}: {
  proposal: Proposal | null
  required: number
  initial: HourSlot[]
  baseline?: HourSlot[]
  onCancel?: () => void
  onChanged: () => Promise<void>
}) {
  const editor = useSlotEditor(initial)
  const [note, setNote] = useState(proposal?.tutor_note ?? '')
  const [busy, setBusy] = useState<null | 'save' | 'submit' | 'withdraw'>(null)
  const baselineMap = useMemo(
    () => (baseline ? new Map(baseline.map((s) => [slotKey(s.day_of_week, s.hour), s.slot_type as SlotType])) : undefined),
    [baseline]
  )
  const problems = readinessProblems(editor.slots, required)
  const answeringAdmin = proposal?.status === 'changes_proposed'
  const unchangedFromAdmin = answeringAdmin && baseline ? sameSlots(baseline, editor.slots) : false

  const send = async (action: 'save' | 'submit' | 'withdraw') => {
    setBusy(action)
    try {
      const res = await fetch('/api/availability/me', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, slots: editor.slots, note }),
      })
      if (!res.ok) {
        toast.error(await readError(res, 'Something went wrong. Please try again.'))
        return
      }
      const body = await res.json()
      toast.success(
        action === 'save'
          ? 'Draft saved'
          : action === 'withdraw'
            ? 'Draft discarded'
            : body.status === 'tutor_confirmed'
              ? 'Confirmed. An administrator will give final approval.'
              : 'Sent to an administrator for review'
      )
      await onChanged()
    } catch {
      toast.error('Something went wrong. Check your connection.')
    } finally {
      setBusy(null)
    }
  }

  return (
    <Card>
      <CardHeader className="gap-3">
        {proposal && <WorkflowSteps status={proposal.status} />}
        <div>
          <CardTitle className="text-xl">
            {answeringAdmin ? 'Edit the suggested schedule' : proposal ? 'Your draft schedule' : 'Propose your weekly schedule'}
          </CardTitle>
          <CardDescription className="mt-1 text-base">
            Pick Fixed or On call, then click or drag across the grid. Mark exactly {required} fixed hour
            {required === 1 ? '' : 's'}: the hours you will always be here. Mark every other hour you could come in as on
            call.
          </CardDescription>
        </div>
        {answeringAdmin && proposal?.admin_note && (
          <div className="rounded-md border border-brand-200 bg-brand-50 px-4 py-3 text-sm text-brand-900">
            <span className="font-semibold">Administrator&apos;s note: </span>
            {proposal.admin_note}
          </div>
        )}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <BrushPicker brush={editor.brush} onChange={editor.setBrush} />
          <HoursSummary slots={editor.slots} required={required} />
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <AvailabilityGrid cell={proposalCell(editor.map, baselineMap)} onPaint={editor.paint} />
        <GridLegend items={baselineMap ? ['fixed', 'open', 'changed', 'removed'] : ['fixed', 'open']} />

        <div className="space-y-2">
          <Label htmlFor="tutor-note">Note for the administrator (optional)</Label>
          <Textarea
            id="tutor-note"
            value={note}
            maxLength={1000}
            onChange={(e) => setNote(e.target.value)}
            placeholder="For example: I have labs on Tuesday afternoons."
            className="min-h-[80px] text-base"
          />
        </div>

        {problems.length > 0 && (
          <p className="flex items-start gap-2 text-sm text-destructive" role="status">
            <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            {problems.join(' ')}
          </p>
        )}

        <div className="flex flex-wrap justify-end gap-2">
          {onCancel && (
            <Button variant="ghost" disabled={!!busy} onClick={onCancel}>
              Cancel
            </Button>
          )}
          {proposal?.status === 'draft' && (
            <Button variant="ghost" disabled={!!busy} onClick={() => send('withdraw')}>
              {busy === 'withdraw' && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
              Discard draft
            </Button>
          )}
          {!answeringAdmin && (
            <Button variant="outline" disabled={!!busy} onClick={() => send('save')}>
              {busy === 'save' ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden /> : <Save className="mr-2 h-4 w-4" aria-hidden />}
              Save draft
            </Button>
          )}
          <Button disabled={!!busy || problems.length > 0} onClick={() => send('submit')}>
            {busy === 'submit' ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden /> : <Send className="mr-2 h-4 w-4" aria-hidden />}
            {unchangedFromAdmin ? 'Confirm this schedule' : answeringAdmin ? 'Send my changes back' : 'Send for review'}
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}

function ProposalView({
  proposal,
  required,
  compareTo,
  onEdit,
  onChanged,
}: {
  proposal: Proposal
  required: number
  compareTo: HourSlot[] | null
  onEdit: () => void
  onChanged: () => Promise<void>
}) {
  const [busy, setBusy] = useState<null | 'confirm' | 'withdraw'>(null)
  const [note, setNote] = useState('')
  const map = useMemo(
    () => new Map(proposal.slots.map((s) => [slotKey(s.day_of_week, s.hour), s.slot_type as SlotType])),
    [proposal.slots]
  )
  const compareMap = useMemo(
    () => (compareTo ? new Map(compareTo.map((s) => [slotKey(s.day_of_week, s.hour), s.slot_type as SlotType])) : undefined),
    [compareTo]
  )
  const status = proposal.status
  const changedCount = compareTo ? diffSlots(compareTo, proposal.slots).length : 0

  const act = async (action: 'confirm' | 'withdraw') => {
    setBusy(action)
    try {
      const res = await fetch('/api/availability/me', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, note }),
      })
      if (!res.ok) {
        toast.error(await readError(res, 'Something went wrong. Please try again.'))
        return
      }
      toast.success(action === 'confirm' ? 'Confirmed. An administrator will give final approval.' : 'Request withdrawn')
      await onChanged()
    } catch {
      toast.error('Something went wrong. Check your connection.')
    } finally {
      setBusy(null)
    }
  }

  const waiting = status === 'submitted' || status === 'tutor_confirmed'

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
      <Card>
        <CardHeader className="gap-3">
          <WorkflowSteps status={status} />
          <div>
            <CardTitle className="text-xl">
              {status === 'changes_proposed'
                ? 'An administrator suggested changes'
                : status === 'tutor_confirmed'
                  ? 'Waiting for final approval'
                  : 'Waiting for administrator review'}
            </CardTitle>
            <CardDescription className="mt-1 text-base">
              {status === 'changes_proposed'
                ? `Highlighted cells differ from what you sent${changedCount ? ` (${changedCount} hour${changedCount === 1 ? '' : 's'})` : ''}. Confirm the schedule, or edit it and send it back.`
                : 'You will get a notification when an administrator responds. Your current schedule stays live until then.'}
            </CardDescription>
          </div>
          {status === 'changes_proposed' && proposal.admin_note && (
            <div className="rounded-md border border-brand-200 bg-brand-50 px-4 py-3 text-sm text-brand-900">
              <span className="font-semibold">Administrator&apos;s note: </span>
              {proposal.admin_note}
            </div>
          )}
          <HoursSummary slots={proposal.slots} required={required} />
        </CardHeader>
        <CardContent className="space-y-4">
          <AvailabilityGrid cell={proposalCell(map, compareMap)} readOnly />
          <GridLegend items={compareMap ? ['fixed', 'open', 'changed', 'removed'] : ['fixed', 'open']} />

          {status === 'changes_proposed' && (
            <div className="space-y-2">
              <Label htmlFor="confirm-note">Reply (optional)</Label>
              <Textarea
                id="confirm-note"
                value={note}
                maxLength={1000}
                onChange={(e) => setNote(e.target.value)}
                className="min-h-[70px] text-base"
              />
            </div>
          )}

          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="ghost" disabled={!!busy} onClick={() => act('withdraw')}>
              {busy === 'withdraw' && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
              Withdraw request
            </Button>
            {status === 'changes_proposed' && (
              <>
                <Button variant="outline" disabled={!!busy} onClick={onEdit}>
                  <PencilLine className="mr-2 h-4 w-4" aria-hidden /> Edit and send back
                </Button>
                <Button disabled={!!busy} onClick={() => act('confirm')}>
                  {busy === 'confirm' ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden /> : <Check className="mr-2 h-4 w-4" aria-hidden />}
                  Confirm schedule
                </Button>
              </>
            )}
          </div>
          {waiting && (
            <p className="text-right text-xs text-muted-foreground">Withdraw the request if you need to change it.</p>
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
  )
}

