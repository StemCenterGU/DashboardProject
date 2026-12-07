"use client"

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Loader2, type LucideIcon } from "lucide-react"
import { cn } from "@/lib/utils"

interface StatsCardProps {
    title: string
    /** Value to show; null/undefined/NaN render as an em dash */
    value: string | number | null | undefined
    description?: string
    icon?: LucideIcon
    iconColor?: string
    loading?: boolean
    trend?: {
        value: number
        label: string
        isPositive?: boolean
    }
    className?: string
}

function formatValue(value: StatsCardProps["value"]): string {
    if (value === null || value === undefined) return "—"
    if (typeof value === "number") {
        if (!Number.isFinite(value)) return "—"
        return value.toLocaleString("en-US", { maximumFractionDigits: 1 })
    }
    return value
}

export function StatsCard({
    title,
    value,
    description,
    icon: Icon,
    iconColor = "text-primary",
    loading = false,
    trend,
    className
}: StatsCardProps) {
    const trendValid = trend && Number.isFinite(trend.value)
    return (
        <Card className={cn("", className)}>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium text-muted-foreground">{title}</CardTitle>
                {Icon && <Icon className={cn("h-4 w-4", iconColor)} aria-hidden="true" />}
            </CardHeader>
            <CardContent>
                <div className="text-2xl font-semibold tabular-nums text-foreground">
                    {loading ? (
                        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" aria-label="Loading" />
                    ) : (
                        formatValue(value)
                    )}
                </div>
                {description && (
                    <p className="mt-1 text-xs text-muted-foreground">{description}</p>
                )}
                {trendValid && !loading && (
                    <p className={cn(
                        "mt-1 text-xs font-medium",
                        trend!.isPositive ? "text-brand-700" : "text-destructive"
                    )}>
                        {trend!.value > 0 ? "+" : ""}{trend!.value}% {trend!.label}
                    </p>
                )}
            </CardContent>
        </Card>
    )
}
