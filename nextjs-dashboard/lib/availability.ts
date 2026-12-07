/**
 * Tutor availability approval workflow: shared types and pure helpers
 * (used by both the API routes and the pages).
 *
 * Flow:
 *   draft ──tutor submits──▶ submitted ──admin approves──▶ approved
 *                               │
 *                               └─admin sends back with changes─▶ changes_proposed
 *   changes_proposed ──tutor confirms──▶ tutor_confirmed ──admin approves──▶ approved
 *   changes_proposed ──tutor edits & resubmits──▶ submitted
 *   tutor_confirmed ──admin sends back again──▶ changes_proposed
 *   draft/submitted/changes_proposed/tutor_confirmed ──tutor withdraws──▶ withdrawn
 *
 * Hours are whole-hour cells. "fixed" hours are committed, paid hours the tutor
 * must attend (exactly the required number per week). "open" hours are on-call:
 * the tutor comes in only when a session is booked, and can open/close them
 * after approval without another review.
 */

export type SlotType = 'fixed' | 'open'

export interface HourSlot {
  day_of_week: number // 0 = Sunday … 6 = Saturday (same as Date.getDay())
  hour: number // start hour, 24h; the slot is [hour, hour + 1)
  slot_type: SlotType
}

export type ProposalStatus =
  | 'draft'
  | 'submitted'
  | 'changes_proposed'
  | 'tutor_confirmed'
  | 'approved'
  | 'withdrawn'

export type TutorAction = 'save' | 'submit' | 'confirm' | 'withdraw'
export type AdminAction = 'propose_changes' | 'approve'
export type ProposalAction = TutorAction | AdminAction

export const ACTIVE_STATUSES: ProposalStatus[] = ['draft', 'submitted', 'changes_proposed', 'tutor_confirmed']

/** Hours shown in the availability grid */
export const GRID_FIRST_HOUR = 8
export const GRID_LAST_HOUR = 21 // last slot starts 9 pm
export const GRID_HOURS = Array.from(
  { length: GRID_LAST_HOUR - GRID_FIRST_HOUR + 1 },
  (_, i) => GRID_FIRST_HOUR + i
)
/** Monday first, Sunday last (display order) */
export const GRID_DAYS = [1, 2, 3, 4, 5, 6, 0]
export const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
export const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

export const STATUS_LABELS: Record<ProposalStatus, string> = {
  draft: 'Draft',
  submitted: 'Waiting for admin review',
  changes_proposed: 'Admin suggested changes',
  tutor_confirmed: 'Waiting for final approval',
  approved: 'Approved',
  withdrawn: 'Withdrawn',
}

/** The steps shown in the progress tracker */
export const STEPS: { key: string; label: string }[] = [
  { key: 'propose', label: 'Tutor proposes' },
  { key: 'review', label: 'Admin reviews' },
  { key: 'confirm', label: 'Tutor confirms' },
  { key: 'approve', label: 'Final approval' },
]

/** Index of the current step in STEPS (4 = all done) */
export function currentStep(status: ProposalStatus): number {
  switch (status) {
    case 'draft':
      return 0
    case 'submitted':
      return 1
    case 'changes_proposed':
      return 2
    case 'tutor_confirmed':
      return 3
    case 'approved':
      return 4
    default:
      return 0
  }
}

/** Whose move it is */
export function whoseTurn(status: ProposalStatus): 'tutor' | 'admin' | null {
  if (status === 'draft' || status === 'changes_proposed') return 'tutor'
  if (status === 'submitted' || status === 'tutor_confirmed') return 'admin'
  return null
}

/** Allowed transitions: action -> { from statuses, to status, side } */
export const TRANSITIONS: Record<
  ProposalAction,
  { side: 'tutor' | 'admin'; from: ProposalStatus[]; to: ProposalStatus | null }
> = {
  save: { side: 'tutor', from: ['draft', 'changes_proposed'], to: null }, // status unchanged
  submit: { side: 'tutor', from: ['draft', 'changes_proposed'], to: 'submitted' },
  confirm: { side: 'tutor', from: ['changes_proposed'], to: 'tutor_confirmed' },
  withdraw: { side: 'tutor', from: ['draft', 'submitted', 'changes_proposed', 'tutor_confirmed'], to: 'withdrawn' },
  propose_changes: { side: 'admin', from: ['submitted', 'tutor_confirmed'], to: 'changes_proposed' },
  approve: { side: 'admin', from: ['submitted', 'tutor_confirmed'], to: 'approved' },
}

export function canTakeAction(action: ProposalAction, status: ProposalStatus): boolean {
  return TRANSITIONS[action].from.includes(status)
}

export function slotKey(day: number, hour: number) {
  return `${day}-${hour}`
}

export function fixedHours(slots: HourSlot[]): number {
  return slots.filter((s) => s.slot_type === 'fixed').length
}

export function openHours(slots: HourSlot[]): number {
  return slots.filter((s) => s.slot_type === 'open').length
}

/** Sort by day (Mon first) then hour, for stable storage and comparison */
export function sortSlots(slots: HourSlot[]): HourSlot[] {
  const order = (d: number) => GRID_DAYS.indexOf(d)
  return [...slots].sort((a, b) => order(a.day_of_week) - order(b.day_of_week) || a.hour - b.hour)
}

export type SlotsValidation = { ok: true; slots: HourSlot[] } | { ok: false; error: string }

/**
 * Validate and normalize a slot list from a request body.
 * Rejects bad days/hours/types and duplicate cells.
 */
export function parseSlots(input: unknown): SlotsValidation {
  if (!Array.isArray(input)) return { ok: false, error: 'slots must be a list' }
  if (input.length > 7 * 24) return { ok: false, error: 'Too many hours' }
  const seen = new Set<string>()
  const out: HourSlot[] = []
  for (const raw of input) {
    const s = raw as Partial<HourSlot>
    const day = Number(s?.day_of_week)
    const hour = Number(s?.hour)
    if (!Number.isInteger(day) || day < 0 || day > 6) return { ok: false, error: 'Invalid day of week' }
    if (!Number.isInteger(hour) || hour < GRID_FIRST_HOUR || hour > GRID_LAST_HOUR) {
      return { ok: false, error: `Hours must be between ${formatHour(GRID_FIRST_HOUR)} and ${formatHour(GRID_LAST_HOUR + 1)}` }
    }
    if (s?.slot_type !== 'fixed' && s?.slot_type !== 'open') return { ok: false, error: 'Invalid hour type' }
    const key = slotKey(day, hour)
    if (seen.has(key)) return { ok: false, error: `${DAY_NAMES[day]} ${formatHour(hour)} is listed twice` }
    seen.add(key)
    out.push({ day_of_week: day, hour, slot_type: s.slot_type })
  }
  return { ok: true, slots: sortSlots(out) }
}

/**
 * Problems that block sending/approving (empty list = ready).
 * Drafts may be saved with problems; submit/confirm/approve may not.
 */
export function readinessProblems(slots: HourSlot[], requiredFixedHours: number): string[] {
  const problems: string[] = []
  const fixed = fixedHours(slots)
  if (slots.length === 0) problems.push('Add at least one available hour.')
  if (fixed !== requiredFixedHours) {
    problems.push(
      `Mark exactly ${formatCount(requiredFixedHours)} fixed hour${requiredFixedHours === 1 ? '' : 's'} (currently ${formatCount(fixed)}).`
    )
  }
  return problems
}

export interface SlotChange {
  day_of_week: number
  hour: number
  before: SlotType | null
  after: SlotType | null
}

/** Cell-by-cell differences between two versions */
export function diffSlots(before: HourSlot[], after: HourSlot[]): SlotChange[] {
  const a = new Map(before.map((s) => [slotKey(s.day_of_week, s.hour), s.slot_type]))
  const b = new Map(after.map((s) => [slotKey(s.day_of_week, s.hour), s.slot_type]))
  const keys = new Set([...a.keys(), ...b.keys()])
  const changes: SlotChange[] = []
  for (const key of keys) {
    const x = a.get(key) ?? null
    const y = b.get(key) ?? null
    if (x !== y) {
      const [day, hour] = key.split('-').map(Number)
      changes.push({ day_of_week: day, hour, before: x, after: y })
    }
  }
  return changes.sort(
    (p, q) => GRID_DAYS.indexOf(p.day_of_week) - GRID_DAYS.indexOf(q.day_of_week) || p.hour - q.hour
  )
}

export function sameSlots(a: HourSlot[], b: HourSlot[]) {
  return diffSlots(a, b).length === 0
}

export function formatHour(hour: number): string {
  const h = ((hour + 11) % 12) + 1
  return `${h}${hour < 12 || hour === 24 ? ' am' : ' pm'}`
}

export function formatSlot(day: number, hour: number): string {
  return `${DAY_SHORT[day]} ${formatHour(hour)}–${formatHour(hour + 1)}`
}

function formatCount(n: number) {
  return Number.isInteger(n) ? String(n) : n.toFixed(1)
}

/** Describe a change for humans, e.g. "Mon 2 pm–3 pm: open → fixed" */
export function describeChange(c: SlotChange): string {
  const label = (t: SlotType | null) => (t === null ? 'not available' : t === 'fixed' ? 'fixed' : 'on call')
  return `${formatSlot(c.day_of_week, c.hour)}: ${label(c.before)} → ${label(c.after)}`
}
