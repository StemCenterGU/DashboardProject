/**
 * Open or close on-call hours (no approval needed).
 *
 * PATCH { changes: [{ day_of_week, hour, open: boolean }] }
 *
 * - Fixed hours can't be changed here; they only change through an approval.
 * - An hour with a booked upcoming session can't be closed.
 * - Closing keeps the hour on record (is_available = false) so it can be reopened.
 * - Administrators get one in-app notification per save.
 */
import { NextResponse } from 'next/server'
import { readJson, serverError } from '@/app/api/schedule/_shared'
import { resolveTutor } from '../../_tutor'
import {
  appointmentsInHour,
  getLiveHours,
  getReviewerIds,
  getUpcomingAppointments,
  notify,
  writeLiveHours,
} from '@/lib/availability-server'
import { GRID_FIRST_HOUR, GRID_LAST_HOUR, formatSlot, slotKey } from '@/lib/availability'

export const dynamic = 'force-dynamic'

export async function PATCH(request: Request) {
  const ctx = await resolveTutor()
  if (ctx instanceof NextResponse) return ctx
  const { admin, tutor, user } = ctx

  const body = await readJson(request)
  const changes = body?.changes
  if (!Array.isArray(changes) || changes.length === 0 || changes.length > 7 * 24) {
    return NextResponse.json({ error: 'No changes to save.' }, { status: 400 })
  }

  try {
    const live = await getLiveHours(admin, tutor.tutor_id)
    const byKey = new Map(live.map((h) => [slotKey(h.day_of_week, h.hour), { ...h }]))
    const upcoming = await getUpcomingAppointments(admin, tutor.tutor_id)

    const opened: string[] = []
    const closed: string[] = []
    const blocked: string[] = []
    const seen = new Set<string>()

    for (const raw of changes) {
      const day = Number(raw?.day_of_week)
      const hour = Number(raw?.hour)
      const open = raw?.open
      if (!Number.isInteger(day) || day < 0 || day > 6 || !Number.isInteger(hour) || hour < GRID_FIRST_HOUR || hour > GRID_LAST_HOUR || typeof open !== 'boolean') {
        return NextResponse.json({ error: 'Invalid hour in the request.' }, { status: 400 })
      }
      const key = slotKey(day, hour)
      if (seen.has(key)) continue
      seen.add(key)

      const existing = byKey.get(key)
      if (existing?.slot_type === 'fixed') {
        return NextResponse.json(
          { error: `${formatSlot(day, hour)} is a fixed hour. Fixed hours change only through an availability request.` },
          { status: 400 }
        )
      }
      if (open) {
        if (existing?.is_available) continue
        if (existing) existing.is_available = true
        else byKey.set(key, { day_of_week: day, hour, slot_type: 'open', is_available: true })
        opened.push(formatSlot(day, hour))
      } else {
        if (!existing || !existing.is_available) continue
        if (appointmentsInHour(upcoming, day, hour).length > 0) {
          blocked.push(formatSlot(day, hour))
          continue
        }
        existing.is_available = false
        closed.push(formatSlot(day, hour))
      }
    }

    if (blocked.length > 0) {
      return NextResponse.json(
        {
          error: `You have sessions booked in ${blocked.join(', ')}. Ask an administrator to move them before closing ${blocked.length === 1 ? 'that hour' : 'those hours'}.`,
          blocked,
        },
        { status: 409 }
      )
    }
    if (opened.length === 0 && closed.length === 0) {
      return NextResponse.json({ ok: true, opened: 0, closed: 0 })
    }

    await writeLiveHours(admin, tutor.tutor_id, [...byKey.values()])

    const parts = [
      opened.length ? `opened ${opened.join(', ')}` : '',
      closed.length ? `closed ${closed.join(', ')}` : '',
    ].filter(Boolean)
    await notify(
      admin,
      await getReviewerIds(admin),
      {
        type: 'availability_hours_changed',
        title: 'On-call hours updated',
        message: `${tutor.tutor_name} ${parts.join('; ')}.`.slice(0, 1000),
        link: '/admin/availability',
      },
      user.user_id
    )
    return NextResponse.json({ ok: true, opened: opened.length, closed: closed.length })
  } catch (error) {
    return serverError('PATCH /api/availability/me/hours', error)
  }
}
