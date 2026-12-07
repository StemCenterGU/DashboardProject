'use client'

/**
 * Weekly hour grid (Mon–Sun × 8 am–10 pm) used by the tutor and admin
 * availability pages. The parent decides what each cell shows and what a
 * click/drag does; the grid handles layout, painting by dragging, and keyboard.
 */
import { useEffect, useRef } from 'react'
import { cn } from '@/lib/utils'
import { DAY_NAMES, DAY_SHORT, GRID_DAYS, GRID_HOURS, formatHour } from '@/lib/availability'

export type CellState = 'fixed' | 'open' | 'closed' | 'none'

export interface CellView {
  state: CellState
  /** Differs from the version being compared against */
  changed?: boolean
  /** Shown as removed (was available in the compared version) */
  removed?: boolean
  /** Can't be clicked (e.g. fixed hours in on-call mode) */
  locked?: boolean
}

interface Props {
  cell: (day: number, hour: number) => CellView
  /** Called for the first cell of a press (first = true) and each cell dragged over */
  onPaint?: (day: number, hour: number, first: boolean) => void
  readOnly?: boolean
  className?: string
}

const LABEL: Record<CellState, string> = {
  fixed: 'Fixed',
  open: 'On call',
  closed: 'Closed',
  none: '',
}

export function AvailabilityGrid({ cell, onPaint, readOnly, className }: Props) {
  const painting = useRef(false)

  useEffect(() => {
    const stop = () => {
      painting.current = false
    }
    window.addEventListener('pointerup', stop)
    window.addEventListener('pointercancel', stop)
    return () => {
      window.removeEventListener('pointerup', stop)
      window.removeEventListener('pointercancel', stop)
    }
  }, [])

  const interactive = !readOnly && !!onPaint

  return (
    <div className={cn('overflow-x-auto rounded-lg border bg-card', className)}>
      <table className="w-full min-w-[720px] table-fixed border-collapse select-none text-sm">
        <thead>
          <tr className="border-b bg-muted/40">
            <th scope="col" className="w-20 px-2 py-2.5 text-left text-xs font-medium text-muted-foreground">
              <span className="sr-only">Time</span>
            </th>
            {GRID_DAYS.map((d) => (
              <th key={d} scope="col" className="px-1 py-2.5 text-center text-sm font-semibold text-foreground">
                <abbr title={DAY_NAMES[d]} className="no-underline">
                  {DAY_SHORT[d]}
                </abbr>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {GRID_HOURS.map((hour) => (
            <tr key={hour} className="border-b last:border-b-0">
              <th scope="row" className="whitespace-nowrap px-2 py-1 text-left align-top text-xs font-medium text-muted-foreground">
                {formatHour(hour)}
              </th>
              {GRID_DAYS.map((day) => {
                const view = cell(day, hour)
                const locked = view.locked || !interactive
                const label = view.removed ? 'Removed' : LABEL[view.state]
                const aria = `${DAY_NAMES[day]} ${formatHour(hour)} to ${formatHour(hour + 1)}: ${
                  view.state === 'none' ? (view.removed ? 'removed' : 'not available') : LABEL[view.state].toLowerCase()
                }${view.changed ? ', changed' : ''}`
                return (
                  <td key={day} className="p-0.5">
                    <button
                      type="button"
                      aria-label={aria}
                      disabled={locked}
                      onPointerDown={(e) => {
                        if (locked) return
                        e.preventDefault()
                        // Let the pointer move into other cells while dragging
                        ;(e.target as HTMLElement).releasePointerCapture?.(e.pointerId)
                        painting.current = true
                        onPaint?.(day, hour, true)
                      }}
                      onPointerEnter={() => {
                        if (!locked && painting.current) onPaint?.(day, hour, false)
                      }}
                      onKeyDown={(e) => {
                        if (locked) return
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault()
                          onPaint?.(day, hour, true)
                        }
                      }}
                      className={cn(
                        'relative flex h-9 w-full items-center justify-center rounded-md border text-xs font-medium transition-colors',
                        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1',
                        view.state === 'fixed' && 'border-primary bg-primary text-primary-foreground',
                        view.state === 'open' && 'border-brand-200 bg-brand-100 text-brand-800',
                        view.state === 'closed' &&
                          'border-dashed border-stone-300 bg-stone-100 text-stone-500 [background-image:repeating-linear-gradient(135deg,transparent,transparent_5px,rgb(0_0_0/0.04)_5px,rgb(0_0_0/0.04)_10px)]',
                        view.state === 'none' && !view.removed && 'border-transparent bg-muted/30',
                        view.state === 'none' && view.removed && 'border-dashed border-brand-300 bg-background text-brand-600',
                        !locked && view.state === 'none' && 'hover:border-stone-300 hover:bg-stone-100',
                        !locked && view.state !== 'none' && 'hover:brightness-95',
                        !locked ? 'cursor-pointer' : view.state === 'none' ? 'cursor-default' : 'cursor-not-allowed',
                        interactive && view.locked && 'opacity-90',
                        view.changed && 'ring-2 ring-brand-400 ring-offset-1'
                      )}
                    >
                      <span className="truncate px-1">{label}</span>
                      {view.changed && (
                        <span aria-hidden className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-brand-600" />
                      )}
                    </button>
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export function GridLegend({ items }: { items: ('fixed' | 'open' | 'closed' | 'changed' | 'removed')[] }) {
  const all = {
    fixed: { label: 'Fixed (paid, must attend)', swatch: 'border-primary bg-primary' },
    open: { label: 'On call (come in only if booked)', swatch: 'border-brand-200 bg-brand-100' },
    closed: { label: 'Closed', swatch: 'border-dashed border-stone-300 bg-stone-100' },
    changed: { label: 'Changed', swatch: 'border-stone-200 bg-background ring-2 ring-brand-400 ring-offset-1' },
    removed: { label: 'Removed', swatch: 'border-dashed border-brand-300 bg-background' },
  }
  return (
    <ul className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-muted-foreground">
      {items.map((key) => (
        <li key={key} className="flex items-center gap-2">
          <span aria-hidden className={cn('h-4 w-6 rounded border', all[key].swatch)} />
          {all[key].label}
        </li>
      ))}
    </ul>
  )
}
