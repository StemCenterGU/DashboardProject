"use client"

/**
 * Part-to-whole views used instead of pie charts:
 * - ShareMeter: a whole split in two (online vs in person, ...) shown as one ratio on a track
 * - RankedShares: several parts (appointment statuses, ...) as ranked bars with count and share
 * Values and labels use text colors; the maroon fill only marks the bar.
 */

const FILL = "#722a39" // brand maroon
const TRACK = "#f5e4e7" // same ramp, light step

export interface SharePart {
  label: string
  value: number
}

const fmt = new Intl.NumberFormat("en-US")

function percent(value: number, total: number): string {
  if (total <= 0) return "0"
  const p = (value / total) * 100
  return p > 0 && p < 0.1 ? "<0.1" : p.toFixed(1)
}

/** Status codes and other raw values as readable labels: "no_show" -> "No show" */
export function readableLabel(raw: string): string {
  const text = String(raw ?? "").replace(/_/g, " ").trim()
  if (!text) return "Unknown"
  return text === text.toLowerCase() ? text.charAt(0).toUpperCase() + text.slice(1) : text
}

/** Bar width in percent; anything above zero stays at least a few pixels wide so it is visible */
function barWidth(value: number, max: number): string {
  if (value <= 0 || max <= 0) return "0%"
  return `max(${(value / max) * 100}%, 4px)`
}

/** Two parts of one whole: the first part is the headline ratio. */
export function ShareMeter({ parts, noun = "appointments" }: { parts: [SharePart, SharePart]; noun?: string }) {
  const [main, rest] = parts
  const total = main.value + rest.value
  const share = percent(main.value, total)
  return (
    <div className="space-y-6 py-4">
      <div>
        <p className="text-5xl font-semibold tabular-nums tracking-tight text-foreground">{share}%</p>
        <p className="mt-2 text-base text-muted-foreground">
          {main.label}: {fmt.format(main.value)} of {fmt.format(total)} {noun}
        </p>
      </div>
      <div
        role="img"
        aria-label={`${main.label} ${share}%, ${rest.label} ${percent(rest.value, total)}%`}
        className="h-5 w-full overflow-hidden rounded-full"
        style={{ backgroundColor: TRACK }}
        title={`${main.label}: ${fmt.format(main.value)} (${share}%)`}
      >
        <div className="h-full rounded-full" style={{ width: barWidth(main.value, total), backgroundColor: FILL }} />
      </div>
      <dl className="grid gap-4 sm:grid-cols-2">
        {[
          { part: main, color: FILL },
          { part: rest, color: TRACK },
        ].map(({ part, color }) => (
          <div key={part.label} className="flex items-start gap-3 rounded-md border p-4">
            <span
              aria-hidden
              className="mt-1 h-3.5 w-3.5 shrink-0 rounded-sm ring-1 ring-inset ring-black/10"
              style={{ backgroundColor: color }}
            />
            <div>
              <dt className="text-sm text-muted-foreground">{part.label}</dt>
              <dd className="text-2xl font-semibold tabular-nums">
                {fmt.format(part.value)}{" "}
                <span className="text-base font-normal text-muted-foreground">({percent(part.value, total)}%)</span>
              </dd>
            </div>
          </div>
        ))}
      </dl>
    </div>
  )
}

/** Several parts of one whole, largest first, each with its count and share of the total. */
export function RankedShares({ parts }: { parts: SharePart[] }) {
  const rows = parts.filter(p => p.value > 0).sort((a, b) => b.value - a.value)
  const total = rows.reduce((s, r) => s + r.value, 0)
  const max = rows[0]?.value ?? 0
  return (
    <div className="space-y-1 py-2">
      <div className="grid grid-cols-[minmax(7rem,auto)_1fr_auto] items-center gap-x-4 border-b pb-2 text-xs font-medium text-muted-foreground">
        <span>Status</span>
        <span className="sr-only">Share of appointments</span>
        <span className="text-right">Appointments</span>
      </div>
      {rows.map(row => (
        <div
          key={row.label}
          className="grid grid-cols-[minmax(7rem,auto)_1fr_auto] items-center gap-x-4 rounded-md py-2.5 hover:bg-muted/50"
          title={`${row.label}: ${fmt.format(row.value)} (${percent(row.value, total)}%)`}
        >
          <span className="text-sm font-medium">{row.label}</span>
          <div className="h-3 w-full overflow-hidden rounded-full" style={{ backgroundColor: TRACK }}>
            <div className="h-full rounded-full" style={{ width: barWidth(row.value, max), backgroundColor: FILL }} />
          </div>
          <span className="text-right text-sm tabular-nums">
            <span className="font-semibold">{fmt.format(row.value)}</span>{" "}
            <span className="text-muted-foreground">({percent(row.value, total)}%)</span>
          </span>
        </div>
      ))}
      <p className="pt-2 text-right text-sm text-muted-foreground">{fmt.format(total)} appointments in total</p>
    </div>
  )
}
