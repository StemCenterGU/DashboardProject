"use client"

import { Loader2, Pencil, Save, Send, X } from "lucide-react"
import { Button } from "@/components/ui/button"

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

export interface DraftChange {
  action: 'add' | 'modify' | 'delete'
  day_of_week?: number
  start_time?: string
  end_time?: string
  original_slot_id?: string | null
}

interface DraftModeBannerProps {
  onSave: () => void
  onSubmit: () => void
  onDiscard: () => void
  onRemoveChange?: (index: number) => void
  isSaving: boolean
  isSubmitting: boolean
  isDiscarding?: boolean
  changeCount: number
  changes?: DraftChange[]
  /** True when the local changes match what is saved on the server */
  isSaved?: boolean
}

function formatTime(time?: string) {
  if (!time) return ''
  const [h, m] = time.split(':').map(Number)
  const period = h >= 12 ? 'PM' : 'AM'
  const hour = h % 12 === 0 ? 12 : h % 12
  return `${hour}:${String(m).padStart(2, '0')} ${period}`
}

function describe(change: DraftChange) {
  const day = change.day_of_week !== undefined ? DAY_NAMES[change.day_of_week] : ''
  const range = change.start_time && change.end_time ? `${formatTime(change.start_time)} - ${formatTime(change.end_time)}` : ''
  switch (change.action) {
    case 'add':
      return `Add ${day} ${range}`
    case 'modify':
      return `Change slot to ${day} ${range}`
    case 'delete':
      return day ? `Remove ${day} ${range}` : 'Remove a slot'
  }
}

export function DraftModeBanner({
  onSave,
  onSubmit,
  onDiscard,
  onRemoveChange,
  isSaving,
  isSubmitting,
  isDiscarding = false,
  changeCount,
  changes = [],
  isSaved = false,
}: DraftModeBannerProps) {
  const busy = isSaving || isSubmitting || isDiscarding

  return (
    <div className="rounded-md border border-stone-300 bg-stone-100 p-4">
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="flex items-start gap-3">
          <Pencil className="mt-0.5 h-4 w-4 flex-shrink-0 text-stone-600" />
          <div>
            <p className="font-medium text-foreground">Editing your schedule (draft)</p>
            <p className="mt-0.5 text-sm text-muted-foreground">
              {changeCount === 0
                ? 'Use the edit, delete and add controls below. Changes go to an admin for approval.'
                : `${changeCount} change${changeCount !== 1 ? 's' : ''}${isSaved ? ', saved as a draft' : ', not saved yet'}. Submit when you are ready for admin review.`}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={onDiscard}
            disabled={busy}
            className="text-destructive hover:text-destructive hover:bg-destructive/10"
          >
            {isDiscarding ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <X className="h-4 w-4 mr-1" />}
            {changeCount === 0 && isSaved === false ? 'Cancel' : 'Discard'}
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={onSave}
            disabled={busy || changeCount === 0 || isSaved}
          >
            {isSaving ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <Save className="h-4 w-4 mr-1" />}
            {isSaving ? 'Saving...' : 'Save Draft'}
          </Button>
          <Button size="sm" onClick={onSubmit} disabled={busy || changeCount === 0}>
            {isSubmitting ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <Send className="h-4 w-4 mr-1" />}
            {isSubmitting ? 'Submitting...' : 'Submit for Approval'}
          </Button>
        </div>
      </div>

      {changes.length > 0 && (
        <ul className="mt-3 space-y-1 border-t border-stone-300 pt-3">
          {changes.map((change, index) => (
            <li key={`${change.action}-${change.original_slot_id ?? ''}-${index}`} className="flex items-center justify-between gap-2 text-sm">
              <span className="text-foreground">{describe(change)}</span>
              {onRemoveChange && (
                <button
                  type="button"
                  onClick={() => onRemoveChange(index)}
                  disabled={busy}
                  className="text-xs text-muted-foreground underline-offset-2 hover:text-destructive hover:underline disabled:opacity-50"
                >
                  Undo
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
