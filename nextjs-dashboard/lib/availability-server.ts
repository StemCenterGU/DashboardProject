/**
 * Server-side helpers for the tutor availability approval workflow.
 * Every function takes the service-role client: callers must have checked
 * the user's access first.
 */
import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { FULL_ACCESS_ROLES } from './roles'
import {
  ACTIVE_STATUSES,
  sortSlots,
  type HourSlot,
  type ProposalStatus,
  type SlotType,
} from './availability'

export interface LiveHour extends HourSlot {
  is_available: boolean
}

export interface ProposalRow {
  proposal_id: string
  tutor_id: string
  status: ProposalStatus
  version: number
  tutor_note: string | null
  admin_note: string | null
  submitted_at: string | null
  approved_at: string | null
  created_at: string
  updated_at: string
}

export interface ProposalEvent {
  event_id: string
  actor_side: 'tutor' | 'admin'
  actor_name: string | null
  action: string
  from_status: string | null
  to_status: string
  version: number
  note: string | null
  slots: HourSlot[]
  created_at: string
}

const PROPOSAL_COLUMNS =
  'proposal_id, tutor_id, status, version, tutor_note, admin_note, submitted_at, approved_at, created_at, updated_at'

export async function getRequiredFixedHours(admin: SupabaseClient): Promise<number> {
  const { data } = await admin
    .from('scheduling_settings')
    .select('required_fixed_hours_per_week')
    .eq('id', true)
    .maybeSingle()
  const n = Number(data?.required_fixed_hours_per_week)
  return Number.isFinite(n) ? n : 3
}

function hourOf(time: string): number {
  return Number(String(time).slice(0, 2))
}

function toTime(hour: number): string {
  return `${String(hour).padStart(2, '0')}:00:00`
}

/** A tutor's live availability, one entry per hour (ranges are split into hours) */
export async function getLiveHours(admin: SupabaseClient, tutorId: string): Promise<LiveHour[]> {
  const { data, error } = await admin
    .from('tutor_availability')
    .select('day_of_week, start_time, end_time, is_available, slot_type')
    .eq('tutor_id', tutorId)
  if (error) throw error
  const byKey = new Map<string, LiveHour>()
  for (const row of data ?? []) {
    if (row.day_of_week === null || row.day_of_week === undefined) continue
    const start = hourOf(row.start_time)
    const endRaw = String(row.end_time)
    const end = Math.max(start + 1, Math.ceil(hourOf(endRaw) + Number(endRaw.slice(3, 5)) / 60))
    for (let h = start; h < end; h++) {
      const key = `${row.day_of_week}-${h}`
      const existing = byKey.get(key)
      const next: LiveHour = {
        day_of_week: row.day_of_week,
        hour: h,
        slot_type: (row.slot_type === 'fixed' ? 'fixed' : 'open') as SlotType,
        is_available: row.is_available !== false,
      }
      // A duplicate row: keep "fixed" and "available" if either says so
      if (existing) {
        next.slot_type = existing.slot_type === 'fixed' ? 'fixed' : next.slot_type
        next.is_available = existing.is_available || next.is_available
      }
      byKey.set(key, next)
    }
  }
  return sortSlots([...byKey.values()]) as LiveHour[]
}

/** Replace a tutor's live hours (used by open/close of on-call hours) */
export async function writeLiveHours(admin: SupabaseClient, tutorId: string, hours: LiveHour[]) {
  const rows = hours.map((h) => ({
    tutor_id: tutorId,
    day_of_week: h.day_of_week,
    start_time: toTime(h.hour),
    end_time: toTime(h.hour + 1),
    is_available: h.is_available,
    slot_type: h.slot_type,
  }))
  // Insert the new rows first, then delete the old ones by id, so a failed
  // insert never leaves the tutor with no availability.
  const { data: old, error: oldError } = await admin
    .from('tutor_availability')
    .select('availability_id')
    .eq('tutor_id', tutorId)
  if (oldError) throw oldError
  if (rows.length > 0) {
    const { error } = await admin.from('tutor_availability').insert(rows)
    if (error) throw error
  }
  const oldIds = (old ?? []).map((r: { availability_id: string }) => r.availability_id)
  if (oldIds.length > 0) {
    const { error } = await admin.from('tutor_availability').delete().in('availability_id', oldIds)
    if (error) throw error
  }
}

export async function getProposal(admin: SupabaseClient, proposalId: string): Promise<ProposalRow | null> {
  const { data, error } = await admin
    .from('availability_proposals')
    .select(PROPOSAL_COLUMNS)
    .eq('proposal_id', proposalId)
    .maybeSingle()
  if (error) throw error
  return (data as ProposalRow) ?? null
}

export async function getActiveProposal(admin: SupabaseClient, tutorId: string): Promise<ProposalRow | null> {
  const { data, error } = await admin
    .from('availability_proposals')
    .select(PROPOSAL_COLUMNS)
    .eq('tutor_id', tutorId)
    .in('status', ACTIVE_STATUSES)
    .maybeSingle()
  if (error) throw error
  return (data as ProposalRow) ?? null
}

export async function getProposalSlots(admin: SupabaseClient, proposalId: string): Promise<HourSlot[]> {
  const { data, error } = await admin
    .from('availability_proposal_slots')
    .select('day_of_week, start_time, slot_type')
    .eq('proposal_id', proposalId)
  if (error) throw error
  return sortSlots(
    (data ?? []).map((r: { day_of_week: number; start_time: string; slot_type: string }) => ({
      day_of_week: r.day_of_week,
      hour: hourOf(r.start_time),
      slot_type: r.slot_type === 'fixed' ? 'fixed' : 'open',
    }))
  )
}

/** Replace the proposal's hours (insert first, then remove the old rows) */
export async function setProposalSlots(admin: SupabaseClient, proposalId: string, slots: HourSlot[]) {
  const { data: old, error: oldError } = await admin
    .from('availability_proposal_slots')
    .select('slot_id')
    .eq('proposal_id', proposalId)
  if (oldError) throw oldError
  const oldIds = (old ?? []).map((r: { slot_id: string }) => r.slot_id)
  if (oldIds.length > 0) {
    // The (proposal, day, start) unique key means old rows must go first;
    // re-insert them if the new insert fails.
    const { data: backup } = await admin
      .from('availability_proposal_slots')
      .select('proposal_id, day_of_week, start_time, end_time, slot_type')
      .eq('proposal_id', proposalId)
    const { error: delError } = await admin.from('availability_proposal_slots').delete().in('slot_id', oldIds)
    if (delError) throw delError
    if (slots.length > 0) {
      const { error } = await admin.from('availability_proposal_slots').insert(slotRows(proposalId, slots))
      if (error) {
        if (backup?.length) await admin.from('availability_proposal_slots').insert(backup)
        throw error
      }
    }
    return
  }
  if (slots.length > 0) {
    const { error } = await admin.from('availability_proposal_slots').insert(slotRows(proposalId, slots))
    if (error) throw error
  }
}

function slotRows(proposalId: string, slots: HourSlot[]) {
  return slots.map((s) => ({
    proposal_id: proposalId,
    day_of_week: s.day_of_week,
    start_time: toTime(s.hour),
    end_time: toTime(s.hour + 1),
    slot_type: s.slot_type,
  }))
}

export async function getProposalEvents(admin: SupabaseClient, proposalId: string): Promise<ProposalEvent[]> {
  const { data, error } = await admin
    .from('availability_proposal_events')
    .select('event_id, actor_user_id, actor_side, action, from_status, to_status, version, note, slots, created_at')
    .eq('proposal_id', proposalId)
    .order('created_at', { ascending: true })
  if (error) throw error
  const actorIds = [...new Set((data ?? []).map((e: { actor_user_id: string | null }) => e.actor_user_id).filter(Boolean))]
  const names = new Map<string, string>()
  if (actorIds.length > 0) {
    const { data: users } = await admin.from('users').select('user_id, full_name, email').in('user_id', actorIds)
    for (const u of users ?? []) names.set(u.user_id, u.full_name || u.email)
  }
  return (data ?? []).map((e: any) => ({
    event_id: e.event_id,
    actor_side: e.actor_side,
    actor_name: e.actor_user_id ? names.get(e.actor_user_id) ?? null : null,
    action: e.action,
    from_status: e.from_status,
    to_status: e.to_status,
    version: e.version,
    note: e.note,
    slots: Array.isArray(e.slots) ? e.slots : [],
    created_at: e.created_at,
  }))
}

export async function logEvent(
  admin: SupabaseClient,
  event: {
    proposal_id: string
    actor_user_id: string
    actor_side: 'tutor' | 'admin'
    action: string
    from_status: string | null
    to_status: string
    version: number
    note?: string | null
    slots: HourSlot[]
  }
) {
  const { error } = await admin.from('availability_proposal_events').insert({ ...event, note: event.note || null })
  if (error) console.error('availability event log error:', error)
}

/** Users who review availability (active admins and project managers) */
export async function getReviewerIds(admin: SupabaseClient): Promise<string[]> {
  const { data } = await admin.from('users').select('user_id, active').in('role', FULL_ACCESS_ROLES)
  return (data ?? []).filter((u: { active: boolean | null }) => u.active !== false).map((u: { user_id: string }) => u.user_id)
}

export async function getTutorUserId(admin: SupabaseClient, tutorId: string): Promise<string | null> {
  const { data } = await admin.from('tutors').select('user_id').eq('tutor_id', tutorId).maybeSingle()
  return data?.user_id ?? null
}

/** In-app notifications. Never throws: a failed notification must not fail the action. */
export async function notify(
  admin: SupabaseClient,
  userIds: (string | null | undefined)[],
  n: { type: string; title: string; message: string; link: string },
  exceptUserId?: string
) {
  const ids = [...new Set(userIds.filter((id): id is string => !!id && id !== exceptUserId))]
  if (ids.length === 0) return
  try {
    const { error } = await admin.from('notifications').insert(
      ids.map((user_id) => ({ user_id, type: n.type, title: n.title, message: n.message, link: n.link, read: false }))
    )
    if (error) console.error('availability notification error:', error)
  } catch (error) {
    console.error('availability notification error:', error)
  }
}

/** Future, still-active appointments of a tutor (for "can this hour close?" checks) */
export async function getUpcomingAppointments(admin: SupabaseClient, tutorId: string) {
  const today = new Date()
  const iso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`
  const { data, error } = await admin
    .from('appointments')
    .select('appointment_id, appointment_date, start_time, end_time, status')
    .eq('tutor_id', tutorId)
    .gte('appointment_date', iso)
    .not('status', 'in', '(cancelled,no_show,missed)')
    .limit(1000)
  if (error) throw error
  return data ?? []
}

/** Does any appointment overlap hour [hour, hour+1) on this weekday? */
export function appointmentsInHour(
  appointments: { appointment_date: string; start_time: string; end_time: string }[],
  day: number,
  hour: number
) {
  return appointments.filter((a) => {
    const [y, m, d] = a.appointment_date.split('-').map(Number)
    if (new Date(y, m - 1, d).getDay() !== day) return false
    const start = hourOf(a.start_time) + Number(String(a.start_time).slice(3, 5)) / 60
    const end = hourOf(a.end_time) + Number(String(a.end_time).slice(3, 5)) / 60
    return start < hour + 1 && end > hour
  })
}
