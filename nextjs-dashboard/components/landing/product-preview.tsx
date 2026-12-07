import { CalendarCheck, Check, ChevronLeft, ChevronRight, Clock, User } from "lucide-react"
import { cn } from "@/lib/utils"

type Slot =
  | { kind: "open"; tutor: string; course: string }
  | { kind: "booked" }
  | { kind: "mine"; tutor: string; course: string }
  | null

const DAYS = [
  { d: "Mon", n: "9" },
  { d: "Tue", n: "10" },
  { d: "Wed", n: "11" },
  { d: "Thu", n: "12" },
  { d: "Fri", n: "13" },
]
const TIMES = ["9 AM", "10 AM", "11 AM", "12 PM", "1 PM"]

// Illustrative content only. Rows = times, columns = days.
const GRID: Slot[][] = [
  [{ kind: "open", tutor: "Tutor A.", course: "Calc I" }, { kind: "booked" }, null, { kind: "open", tutor: "Tutor D.", course: "Phys I" }, { kind: "booked" }],
  [{ kind: "booked" }, { kind: "open", tutor: "Tutor B.", course: "Chem I" }, { kind: "mine", tutor: "Tutor A.", course: "Calc I" }, { kind: "booked" }, { kind: "open", tutor: "Tutor C.", course: "Statics" }],
  [null, { kind: "open", tutor: "Tutor C.", course: "CS I" }, { kind: "booked" }, { kind: "open", tutor: "Tutor A.", course: "Calc II" }, null],
  [{ kind: "open", tutor: "Tutor D.", course: "Bio I" }, null, { kind: "open", tutor: "Tutor B.", course: "O-Chem" }, null, { kind: "booked" }],
  [{ kind: "booked" }, { kind: "open", tutor: "Tutor A.", course: "Calc I" }, null, { kind: "booked" }, { kind: "open", tutor: "Tutor D.", course: "Phys II" }],
]

function SlotCell({ slot, extra }: { slot: Slot; extra?: boolean }) {
  const hide = extra ? "hidden sm:flex" : "flex"
  if (!slot) return <div className={cn("h-14 rounded-md", hide)} />
  if (slot.kind === "booked") {
    return (
      <div className={cn(hide, "h-14 items-center rounded-md bg-stone-100 px-2 text-[13px] font-medium text-stone-600")}>
        Booked
      </div>
    )
  }
  const mine = slot.kind === "mine"
  return (
    <div
      className={cn(
        hide, "h-14 flex-col justify-center rounded-md border-l-2 px-2 leading-tight",
        mine ? "border-brand-900 bg-primary text-primary-foreground shadow-sm" : "border-primary bg-brand-50 text-brand-900",
      )}
    >
      <span className="truncate text-[13px] font-semibold">{slot.course}</span>
      <span className={cn("truncate text-xs", mine ? "text-brand-100" : "text-brand-700/80")}>
        {mine ? "Yours" : slot.tutor}
      </span>
    </div>
  )
}

export function ProductPreview() {
  return (
    <div aria-hidden="true" className="relative select-none">
      {/* Browser window */}
      <div className="overflow-hidden rounded-xl border border-stone-200 bg-white shadow-[0_1px_2px_rgba(28,25,23,0.04),0_12px_32px_-8px_rgba(28,25,23,0.14)] ring-1 ring-stone-900/[0.03]">
        <div className="flex items-center gap-3 border-b border-stone-200 bg-stone-50 px-4 py-2.5">
          <div className="flex gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-stone-300" />
            <span className="h-2.5 w-2.5 rounded-full bg-stone-300" />
            <span className="h-2.5 w-2.5 rounded-full bg-stone-300" />
          </div>
          <div className="mx-auto flex h-6 w-full max-w-xs items-center justify-center rounded-md border border-stone-200 bg-white text-[13px] text-stone-500">
            STEM Center &middot; Scheduling
          </div>
          <div className="w-10" />
        </div>

        <div className="p-4 sm:p-5">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <p className="text-sm font-semibold text-stone-900">Weekly schedule</p>
              <p className="text-[13px] text-stone-600">Tutor availability</p>
            </div>
            <div className="flex items-center gap-1">
              <span className="flex h-7 w-7 items-center justify-center rounded-md border border-stone-200 text-stone-600">
                <ChevronLeft className="h-3.5 w-3.5" />
              </span>
              <span className="rounded-md border border-stone-200 px-2.5 py-1 text-[13px] font-medium text-stone-700">This week</span>
              <span className="flex h-7 w-7 items-center justify-center rounded-md border border-stone-200 text-stone-600">
                <ChevronRight className="h-3.5 w-3.5" />
              </span>
            </div>
          </div>

          <div className="grid grid-cols-[2.5rem_repeat(3,minmax(0,1fr))] gap-1.5 sm:grid-cols-[2.75rem_repeat(5,minmax(0,1fr))]">
            <div />
            {DAYS.map((day, i) => (
              <div key={day.d} className={cn("pb-1 text-center", i >= 3 && "hidden sm:block")}>
                <p className="text-xs font-medium uppercase tracking-wide text-stone-500">{day.d}</p>
                <p className={cn("text-xs font-semibold", day.d === "Wed" ? "text-primary" : "text-stone-700")}>{day.n}</p>
              </div>
            ))}
            {GRID.map((row, r) => (
              <Row key={TIMES[r]} time={TIMES[r]} row={row} />
            ))}
          </div>

          <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1 border-t border-stone-100 pt-3 text-[13px] text-stone-600">
            <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm border-l-2 border-primary bg-brand-50" />Open</span>
            <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-stone-200" />Booked</span>
            <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-primary" />Your session</span>
          </div>
        </div>
      </div>

      {/* Floating booking confirmation */}
      <div className="absolute -bottom-20 -left-6 hidden w-60 rounded-xl border border-stone-200 bg-white p-4 shadow-[0_12px_32px_-8px_rgba(28,25,23,0.22)] sm:block lg:-left-16">
        <div className="flex items-center gap-2.5">
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-brand-100 text-primary">
            <Check className="h-4 w-4" strokeWidth={2.5} />
          </span>
          <p className="text-base font-semibold text-stone-900">Session booked</p>
        </div>
        <dl className="mt-3 space-y-1.5 text-sm text-stone-700">
          <div className="flex items-center gap-2"><CalendarCheck className="h-3.5 w-3.5 text-stone-500" /><dt className="sr-only">Course</dt><dd>Calculus I</dd></div>
          <div className="flex items-center gap-2"><User className="h-3.5 w-3.5 text-stone-500" /><dt className="sr-only">Tutor</dt><dd>Tutor A.</dd></div>
          <div className="flex items-center gap-2"><Clock className="h-3.5 w-3.5 text-stone-500" /><dt className="sr-only">Time</dt><dd>Wed &middot; 10:00 &ndash; 11:00 AM</dd></div>
        </dl>
        <div className="mt-3 flex gap-2">
          <span className="flex-1 rounded-md bg-primary py-1.5 text-center text-[13px] font-medium text-primary-foreground">View booking</span>
          <span className="rounded-md border border-stone-200 px-2.5 py-1.5 text-[13px] font-medium text-stone-600">Cancel</span>
        </div>
      </div>
    </div>
  )
}

function Row({ time, row }: { time: string; row: Slot[] }) {
  return (
    <>
      <div className="flex h-14 items-start justify-end pr-1 pt-0.5 text-xs font-medium text-stone-500">{time}</div>
      {row.map((slot, i) => (
        <SlotCell key={i} slot={slot} extra={i >= 3} />
      ))}
    </>
  )
}
