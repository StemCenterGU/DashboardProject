"use client"

import { cn } from "@/lib/utils"

interface AppointmentCardProps {
    studentName: string
    tutorName: string
    courseName?: string
    date?: string
    startTime: string
    endTime: string
    status: string
    variant?: "default" | "today" | "compact"
    className?: string
}

/** Status badge styles (single maroon palette + neutrals; destructive for missed) */
export const appointmentStatusStyles: Record<string, string> = {
    scheduled: "bg-brand-100 text-brand-800 border border-brand-200",
    booked: "bg-brand-100 text-brand-800 border border-brand-200",
    confirmed: "bg-brand-100 text-brand-800 border border-brand-200",
    completed: "bg-brand-700 text-white border border-brand-700",
    cancelled: "bg-stone-100 text-stone-500 border border-stone-200 line-through",
    missed: "bg-destructive/10 text-destructive border border-destructive/30",
    no_show: "bg-destructive/10 text-destructive border border-destructive/30",
}

export function formatStatusLabel(status: string): string {
    if (!status) return "Unknown"
    if (status === "no_show") return "No-show"
    return status.charAt(0).toUpperCase() + status.slice(1).replace(/_/g, " ")
}

/** "14:30:00" -> "2:30 PM"; returns input unchanged if it isn't a time */
export function formatTime12(time: string): string {
    const m = /^(\d{1,2}):(\d{2})/.exec(time ?? "")
    if (!m) return time ?? ""
    const h = Number(m[1])
    const suffix = h >= 12 ? "PM" : "AM"
    const h12 = h % 12 === 0 ? 12 : h % 12
    return `${h12}:${m[2]} ${suffix}`
}

/** "2026-12-06" -> "Sun, Dec 6, 2026" without timezone shifts */
function formatDateLabel(date: string): string {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date)
    if (!m) return date
    const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
    return d.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", year: "numeric" })
}

export function AppointmentCard({
    studentName,
    tutorName,
    courseName,
    date,
    startTime,
    endTime,
    status,
    variant = "default",
    className
}: AppointmentCardProps) {
    const statusColor = appointmentStatusStyles[status] || "bg-stone-100 text-stone-700 border border-stone-200"
    const timeRange = `${formatTime12(startTime)} - ${formatTime12(endTime)}`

    if (variant === "compact" || variant === "today") {
        return (
            <div className={cn(
                "border rounded-lg p-4 space-y-2 bg-card",
                variant === "today" && "border-l-4 border-l-primary",
                className
            )}>
                <div className="flex items-center justify-between gap-2">
                    <p className="font-medium truncate">{studentName}</p>
                    <span className={cn("text-xs px-2 py-0.5 rounded shrink-0", statusColor)}>
                        {formatStatusLabel(status)}
                    </span>
                </div>
                <p className="text-sm text-muted-foreground truncate">{tutorName}</p>
                <p className="text-sm font-medium">{timeRange}</p>
            </div>
        )
    }

    return (
        <div className={cn("border rounded-lg p-4 space-y-2 bg-card", className)}>
            <div className="flex items-center justify-between gap-4">
                <div className="min-w-0">
                    <p className="font-medium truncate">{studentName}</p>
                    <p className="text-sm text-muted-foreground truncate">
                        {tutorName} · {courseName || "No course"}
                    </p>
                </div>
                {date && (
                    <div className="text-right shrink-0">
                        <p className="text-sm font-medium">{formatDateLabel(date)}</p>
                        <p className="text-xs text-muted-foreground">{timeRange}</p>
                    </div>
                )}
            </div>
            <div className="flex items-center gap-2">
                <span className={cn("text-xs px-2 py-0.5 rounded", statusColor)}>
                    {formatStatusLabel(status)}
                </span>
            </div>
        </div>
    )
}
