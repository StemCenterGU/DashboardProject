'use client'

/** Shared pieces of the availability approval pages */
import { useCallback, useMemo, useRef, useState } from 'react'
import { Check, CircleAlert, Eraser, Lock, Clock } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Badge } from '@/components/ui/badge'
import {
  STATUS_LABELS,
  STEPS,
  currentStep,
  diffSlots,
  fixedHours,
  openHours,
  slotKey,
  sortSlots,
  type HourSlot,
  type ProposalStatus,
  type SlotType,
} from '@/lib/availability'
import type { CellView } from './availability-grid'

export interface ProposalEventView {
  event_id: string
  actor_side: 'tutor' | 'admin'
  actor_name: string | null
  action: string
  note: string | null
  version: number
  slots: HourSlot[]
  created_at: string
}

export function StatusBadge({ status }: { status: ProposalStatus }) {
  const tone =
    status === 'approved'
      ? 'bg-primary text-primary-foreground border-primary'
      : status === 'withdrawn'
        ? 'bg-muted text-muted-foreground border-border'
        : status === 'draft'
          ? 'bg-background text-foreground border-border'
          : 'bg-brand-50 text-brand-800 border-brand-200'
  return (
    <Badge variant="outline" className={cn('whitespace-nowrap px-2.5 py-0.5 text-xs font-medium', tone)}>
      {STATUS_LABELS[status]}
    </Badge>
  )
}

/** Four-step progress: Tutor proposes → Admin reviews → Tutor confirms → Final approval */
export function WorkflowSteps({ status }: { status: ProposalStatus }) {
  const step = currentStep(status)
  // Approving straight from "submitted" skips the confirm step; that's fine to show as done
  return (
    <ol className="grid grid-cols-2 gap-3 sm:grid-cols-4" aria-label="Approval progress">
      {STEPS.map((s, i) => {
        const done = i < step
        const current = i === step && status !== 'withdrawn'
        return (
          <li key={s.key} className="flex items-center gap-2.5" aria-current={current ? 'step' : undefined}>
            <span
              className={cn(
                'flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-xs font-semibold',
                done && 'border-primary bg-primary text-primary-foreground',
                current && 'border-primary bg-brand-50 text-primary',
                !done && !current && 'border-border bg-background text-muted-foreground'
              )}
            >
              {done ? <Check className="h-3.5 w-3.5" aria-hidden /> : i + 1}
            </span>
            <span
              className={cn(
                'text-sm',
                current ? 'font-semibold text-foreground' : done ? 'text-foreground' : 'text-muted-foreground'
              )}
            >
              {s.label}
              {done && <span className="sr-only"> (done)</span>}
              {current && <span className="sr-only"> (current step)</span>}
            </span>
          </li>
        )
      })}
    </ol>
  )
}

/** Fixed hours vs required, and on-call total */
export function HoursSummary({ slots, required }: { slots: HourSlot[]; required: number }) {
  const fixed = fixedHours(slots)
  const open = openHours(slots)
  const ok = fixed === required
  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
      <span className={cn('flex items-center gap-1.5 font-medium', ok ? 'text-foreground' : 'text-destructive')}>
        {ok ? <Check className="h-4 w-4 text-primary" aria-hidden /> : <CircleAlert className="h-4 w-4" aria-hidden />}
        Fixed: {fixed} of {required} hour{required === 1 ? '' : 's'}
      </span>
      <span className="flex items-center gap-1.5 text-muted-foreground">
        <Clock className="h-4 w-4" aria-hidden />
        On call: {open} hour{open === 1 ? '' : 's'}
      </span>
    </div>
  )
}

export type Brush = SlotType | 'clear'

export function BrushPicker({ brush, onChange }: { brush: Brush; onChange: (b: Brush) => void }) {
  const options: { value: Brush; label: string; swatch?: string; icon?: React.ReactNode }[] = [
    { value: 'fixed', label: 'Fixed', swatch: 'border-primary bg-primary' },
    { value: 'open', label: 'On call', swatch: 'border-brand-200 bg-brand-100' },
    { value: 'clear', label: 'Clear', icon: <Eraser className="h-3.5 w-3.5" aria-hidden /> },
  ]
  return (
    <div role="radiogroup" aria-label="What clicking a cell sets" className="inline-flex rounded-lg border bg-muted/40 p-1">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={brush === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            'flex items-center gap-2 rounded-md px-3 py-1.5 text-sm font-medium transition-colors',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
            brush === o.value ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
          )}
        >
          {o.swatch ? <span aria-hidden className={cn('h-3.5 w-3.5 rounded-sm border', o.swatch)} /> : o.icon}
          {o.label}
        </button>
      ))}
    </div>
  )
}

/**
 * Editable set of hours with a brush: click or drag to paint cells.
 * Clicking a cell that already has the brush's type clears it.
 */
export function useSlotEditor(initial: HourSlot[]) {
  const [slots, setSlots] = useState<HourSlot[]>(initial)
  const [brush, setBrush] = useState<Brush>('open')
  // Decided on the first cell of a drag: paint the brush, or erase
  const dragMode = useRef<Brush>('open')

  const map = useMemo(() => new Map(slots.map((s) => [slotKey(s.day_of_week, s.hour), s.slot_type])), [slots])

  const paint = useCallback(
    (day: number, hour: number, first: boolean) => {
      setSlots((prev) => {
        const m = new Map(prev.map((s) => [slotKey(s.day_of_week, s.hour), s.slot_type]))
        const key = slotKey(day, hour)
        if (first) dragMode.current = brush !== 'clear' && m.get(key) === brush ? 'clear' : brush
        const mode = dragMode.current
        if (mode === 'clear') m.delete(key)
        else m.set(key, mode)
        return sortSlots(
          [...m.entries()].map(([k, t]) => {
            const [d, h] = k.split('-').map(Number)
            return { day_of_week: d, hour: h, slot_type: t }
          })
        )
      })
    },
    [brush]
  )

  return { slots, setSlots, map, brush, setBrush, paint }
}

/** Cell view for a proposal, optionally marking differences from another version */
export function proposalCell(map: Map<string, SlotType>, baseline?: Map<string, SlotType>, locked?: boolean) {
  return (day: number, hour: number): CellView => {
    const key = slotKey(day, hour)
    const t = map.get(key)
    const b = baseline?.get(key)
    return {
      state: t ?? 'none',
      changed: baseline ? (t ?? null) !== (b ?? null) : false,
      removed: baseline ? !t && !!b : false,
      locked,
    }
  }
}

const ACTION_TEXT: Record<string, string> = {
  created: 'Started a request',
  submitted: 'Sent for review',
  changes_proposed: 'Suggested changes',
  confirmed: 'Accepted the suggested schedule',
  approved: 'Gave final approval',
  withdrawn: 'Withdrew the request',
  saved: 'Saved a draft',
}

/** Timeline of what each side did, newest first */
export function ProposalHistory({ events }: { events: ProposalEventView[] }) {
  const shown = events.filter((e) => e.action !== 'created').slice().reverse()
  if (shown.length === 0) {
    return <p className="text-sm text-muted-foreground">Nothing has been sent yet.</p>
  }
  return (
    <ol className="space-y-4">
      {shown.map((e, i) => {
        const prev = shown[i + 1]
        const changes = prev && e.action !== 'confirmed' && e.action !== 'withdrawn' ? diffSlots(prev.slots, e.slots).length : 0
        return (
          <li key={e.event_id} className="relative border-l-2 border-border pl-4">
            <span
              aria-hidden
              className={cn(
                'absolute -left-[5px] top-1.5 h-2 w-2 rounded-full',
                e.actor_side === 'admin' ? 'bg-primary' : 'bg-brand-300'
              )}
            />
            <p className="text-sm font-medium text-foreground">
              {ACTION_TEXT[e.action] ?? e.action}
              {changes > 0 && (
                <span className="font-normal text-muted-foreground">
                  {' '}
                  · {changes} hour{changes === 1 ? '' : 's'} changed
                </span>
              )}
            </p>
            <p className="text-xs text-muted-foreground">
              {e.actor_name ?? (e.actor_side === 'admin' ? 'Administrator' : 'Tutor')} ·{' '}
              {e.actor_side === 'admin' ? 'Admin' : 'Tutor'} ·{' '}
              {new Date(e.created_at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}
            </p>
            {e.note && (
              <p className="mt-1.5 whitespace-pre-wrap rounded-md bg-muted/50 px-3 py-2 text-sm text-foreground">{e.note}</p>
            )}
          </li>
        )
      })}
    </ol>
  )
}

export function LockedHint({ children }: { children: React.ReactNode }) {
  return (
    <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
      <Lock className="h-3.5 w-3.5" aria-hidden />
      {children}
    </p>
  )
}
