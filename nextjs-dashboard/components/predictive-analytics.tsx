"use client"

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { TrendingUp, TrendingDown, Minus, Loader2 } from "lucide-react"
import { useCallback, useEffect, useState } from "react"

interface Forecast {
  daily_predictions: { date: string; predicted: number; confidence: number }[]
  total_predicted: number
  average_daily: number
  peak_day: { date: string; predicted: number }
  trend_applied?: boolean
  trend: 'increasing' | 'decreasing' | 'stable'
}

interface ForecastResponse {
  forecast: Forecast | null
  window?: {
    start_date: string
    end_date: string
    days: number
    latest_data_fallback?: boolean
    days_since_history?: number
  }
}

function formatDay(date: string) {
  const [y, m, d] = date.split('-').map(Number)
  if (!y || !m || !d) return date
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
}

/**
 * Next-7-days appointment forecast. History is the latest 30 days, or the 30 days up to the most
 * recent appointment when nothing was booked recently (the API reports which).
 */
export function PredictiveAnalytics() {
  const [data, setData] = useState<ForecastResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetchPrediction = useCallback(async (signal?: AbortSignal) => {
    setLoading(true)
    setError(null)
    try {
      const response = await fetch('/api/analytics/predict?type=extended_forecast&days=7', { signal })
      const body = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(body.error || 'Could not load the forecast')
      setData(body)
    } catch (err) {
      if ((err as Error).name === 'AbortError') return
      setError((err as Error).message || 'Could not load the forecast')
    } finally {
      if (!signal?.aborted) setLoading(false)
    }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    fetchPrediction(controller.signal)
    return () => controller.abort()
  }, [fetchPrediction])

  const forecast = data?.forecast ?? null
  const avgConfidence = forecast && forecast.daily_predictions.length > 0
    ? forecast.daily_predictions.reduce((s, p) => s + p.confidence, 0) / forecast.daily_predictions.length
    : null

  const TrendIcon = forecast?.trend === 'increasing' ? TrendingUp : forecast?.trend === 'decreasing' ? TrendingDown : Minus
  const trendColor = forecast?.trend === 'decreasing' ? 'text-destructive' : forecast?.trend === 'increasing' ? 'text-brand-700' : 'text-muted-foreground'

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          Appointment Forecast
          {forecast && <TrendIcon className={`h-4 w-4 ${trendColor}`} aria-hidden="true" />}
        </CardTitle>
        <CardDescription>
          {data?.window
            ? data.window.latest_data_fallback
              ? `Next 7 days. Nothing was booked recently, so this uses the ${data.window.days} days up to the latest appointment (${formatDay(data.window.start_date)} to ${formatDay(data.window.end_date)}).`
              : `Next 7 days, projected from appointments ${formatDay(data.window.start_date)} to ${formatDay(data.window.end_date)}`
            : 'Next 7 days'}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {loading ? (
          <div className="flex items-center justify-center py-8">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" aria-label="Loading" />
          </div>
        ) : error ? (
          <div className="flex flex-col items-center gap-3 py-6 text-center">
            <p className="text-sm text-destructive">{error}</p>
            <Button variant="outline" size="sm" onClick={() => fetchPrediction()}>Retry</Button>
          </div>
        ) : forecast ? (
          <div className="grid gap-6 sm:grid-cols-4">
            <div>
              <p className="text-sm text-muted-foreground">Expected appointments</p>
              <p className="text-3xl font-semibold tabular-nums text-primary">{forecast.total_predicted}</p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Average per day</p>
              <p className="text-lg font-semibold tabular-nums">{forecast.average_daily}</p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Busiest day</p>
              <p className="text-lg font-semibold">
                {forecast.peak_day.date ? `${formatDay(forecast.peak_day.date)} (${forecast.peak_day.predicted})` : '—'}
              </p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Trend</p>
              <p className={`text-lg font-semibold capitalize ${trendColor}`}>
                {forecast.trend_applied === false ? 'Not projected' : forecast.trend}
                {avgConfidence !== null && (
                  <span className="ml-2 text-xs font-normal text-muted-foreground">
                    {Math.round(avgConfidence * 100)}% confidence
                  </span>
                )}
              </p>
            </div>
          </div>
        ) : (
          <p className="py-6 text-center text-sm text-muted-foreground">
            There are no appointments yet, so there is nothing to forecast.
          </p>
        )}
      </CardContent>
    </Card>
  )
}
