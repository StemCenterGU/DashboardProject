'use client'

/** Administrators: tutor availability requests and the weekly fixed-hours rule */
import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { toast } from 'sonner'
import { ChevronRight, Loader2, RotateCcw, Settings2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { StatusBadge } from '@/components/availability/workflow'
import { useUser } from '@/contexts/AuthContext'
import { hasPermission } from '@/lib/roles'
import type { ProposalStatus } from '@/lib/availability'

type View = 'action' | 'waiting' | 'done'

interface Row {
  proposal_id: string
  tutor_id: string
  tutor_name: string
  status: ProposalStatus
  version: number
  tutor_note: string | null
  submitted_at: string | null
  approved_at: string | null
  updated_at: string
  fixed_hours: number
  open_hours: number
}

const EMPTY: Record<View, string> = {
  action: 'Nothing needs your review right now.',
  waiting: 'No requests are waiting on a tutor.',
  done: 'No approved or withdrawn requests yet.',
}

export default function AdminAvailabilityPage() {
  const { role } = useUser()
  const [view, setView] = useState<View>('action')
  const [rows, setRows] = useState<Row[]>([])
  const [counts, setCounts] = useState({ action: 0, waiting: 0 })
  const [required, setRequired] = useState<number | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async (v: View) => {
    setLoading(true)
    try {
      const res = await fetch(`/api/admin/availability?view=${v}`, { cache: 'no-store' })
      const body = await res.json().catch(() => ({}))
      if (!res.ok) {
        setError(body?.error ?? 'Could not load requests.')
        return
      }
      setRows(body.proposals ?? [])
      setCounts(body.counts ?? { action: 0, waiting: 0 })
      setRequired(body.required_fixed_hours ?? null)
      setError(null)
    } catch {
      setError('Could not load requests. Check your connection.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load(view)
  }, [view, load])

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
      <header>
        <h1 className="text-3xl font-bold tracking-tight">Availability approvals</h1>
        <p className="mt-1 text-base text-muted-foreground">
          Tutors propose their weekly hours. Approve them, or edit and send them back. The tutor confirms, and you give
          the final approval. Approved hours go live for booking right away.
        </p>
      </header>

      <div className="grid gap-6 lg:grid-cols-[1fr_300px]">
        <Card>
          <CardHeader className="gap-4">
            <Tabs value={view} onValueChange={(v) => setView(v as View)}>
              <TabsList>
                <TabsTrigger value="action" className="gap-2">
                  Needs review
                  {counts.action > 0 && (
                    <span className="rounded-full bg-primary px-1.5 text-xs font-semibold text-primary-foreground">
                      {counts.action}
                    </span>
                  )}
                </TabsTrigger>
                <TabsTrigger value="waiting" className="gap-2">
                  Waiting on tutor
                  {counts.waiting > 0 && <span className="text-xs text-muted-foreground">{counts.waiting}</span>}
                </TabsTrigger>
                <TabsTrigger value="done">Approved / withdrawn</TabsTrigger>
              </TabsList>
            </Tabs>
          </CardHeader>
          <CardContent>
            {loading ? (
              <div className="flex justify-center py-12">
                <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" aria-label="Loading" />
              </div>
            ) : error ? (
              <div className="space-y-3 py-6 text-center">
                <p className="text-base text-destructive">{error}</p>
                <Button variant="outline" onClick={() => load(view)}>
                  <RotateCcw className="mr-2 h-4 w-4" aria-hidden /> Try again
                </Button>
              </div>
            ) : rows.length === 0 ? (
              <p className="py-12 text-center text-base text-muted-foreground">{EMPTY[view]}</p>
            ) : (
              <ul className="divide-y rounded-lg border">
                {rows.map((r) => {
                  const fixedOk = required === null || r.fixed_hours === required
                  return (
                    <li key={r.proposal_id}>
                      <Link
                        href={`/admin/availability/${r.proposal_id}`}
                        className="flex items-center gap-4 px-4 py-3.5 transition-colors hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:outline-none"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-base font-semibold text-foreground">{r.tutor_name}</span>
                            <StatusBadge status={r.status} />
                            {r.version > 1 && <span className="text-xs text-muted-foreground">round {r.version}</span>}
                          </div>
                          <p className="mt-0.5 text-sm text-muted-foreground">
                            <span className={fixedOk ? '' : 'font-medium text-destructive'}>{r.fixed_hours} fixed</span>
                            {' · '}
                            {r.open_hours} on call · updated{' '}
                            {new Date(r.updated_at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}
                          </p>
                          {r.tutor_note && (
                            <p className="mt-1 truncate text-sm text-foreground/80">&ldquo;{r.tutor_note}&rdquo;</p>
                          )}
                        </div>
                        <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden />
                      </Link>
                    </li>
                  )
                })}
              </ul>
            )}
          </CardContent>
        </Card>

        <SettingsCard
          required={required}
          canEdit={hasPermission(role, 'EDIT_SYSTEM_SETTINGS')}
          onSaved={(n) => setRequired(n)}
        />
      </div>
    </div>
  )
}

function SettingsCard({
  required,
  canEdit,
  onSaved,
}: {
  required: number | null
  canEdit: boolean
  onSaved: (n: number) => void
}) {
  const [value, setValue] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (required !== null) setValue(String(required))
  }, [required])

  const save = async () => {
    const n = Number(value)
    if (!Number.isInteger(n) || n < 0 || n > 40) {
      toast.error('Enter a whole number of hours from 0 to 40.')
      return
    }
    setSaving(true)
    try {
      const res = await fetch('/api/admin/availability/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ required_fixed_hours: n }),
      })
      const body = await res.json().catch(() => ({}))
      if (!res.ok) {
        toast.error(body?.error ?? 'Could not save.')
        return
      }
      onSaved(body.required_fixed_hours)
      toast.success('Saved. New and resubmitted requests use this number.')
    } catch {
      toast.error('Could not save. Check your connection.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card className="h-fit">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-lg">
          <Settings2 className="h-5 w-5 text-primary" aria-hidden /> Fixed hours rule
        </CardTitle>
        <CardDescription className="text-sm">
          Paid hours each tutor must attend every week. Every schedule needs exactly this many fixed hours before it can be
          sent or approved.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="space-y-1.5">
          <Label htmlFor="required-hours">Fixed hours per week</Label>
          <Input
            id="required-hours"
            type="number"
            inputMode="numeric"
            min={0}
            max={40}
            step={1}
            value={value}
            disabled={!canEdit || required === null}
            onChange={(e) => setValue(e.target.value)}
            className="text-base"
          />
        </div>
        {canEdit && (
          <Button className="w-full" disabled={saving || value === String(required)} onClick={save}>
            {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
            Save
          </Button>
        )}
      </CardContent>
    </Card>
  )
}
