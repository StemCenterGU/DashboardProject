import { NextRequest, NextResponse } from 'next/server'
import { requirePermission, authErrorStatus } from '@/lib/auth'
import { createServerClient } from '@/lib/supabase-server'
import {
  SchedulingAnalytics,
  FilterValidationError,
  analyticsErrorResponse,
  parseDateRange,
  parseIntParam,
  eachDateInRange,
  formatLocalDate,
  isValidISODate,
} from '@/lib/analytics'
import {
  predictAppointments,
  predictPeakHours,
  detectAnomalies,
  predictCourseDemand,
  predictPeakHoursEnhanced,
  generateCapacityRecommendations,
  predictTutorWorkload,
  predictExtendedForecast,
} from '@/lib/ml/predictions'

const PREDICTION_TYPES = [
  'appointments',
  'peak_hours',
  'anomalies',
  'extended_forecast',
  'course_demand',
  'capacity_planning',
  'tutor_workload',
  'peak_hours_enhanced',
] as const

/** Longest history window used for a forecast (keeps per-day loops bounded). */
const MAX_WINDOW_DAYS = 730
/** History used when no date range is given */
const DEFAULT_WINDOW_DAYS = 30
/** Longest gap between the end of the history and today over which the trend is still projected */
const TREND_GAP_DAYS = 7

function shiftDate(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d))
  dt.setUTCDate(dt.getUTCDate() + days)
  return dt.toISOString().slice(0, 10)
}

/** Split a list of dates into `count` consecutive, roughly equal buckets. */
function bucketIndex(dateIndex: number, totalDays: number, count: number): number {
  return Math.min(count - 1, Math.floor((dateIndex * count) / Math.max(1, totalDays)))
}

export async function GET(request: NextRequest) {
  try {
    await requirePermission('VIEW_ANALYTICS')
  } catch (error) {
    return NextResponse.json({ error: 'Forbidden' }, { status: authErrorStatus(error) })
  }

  try {
    const supabase = await createServerClient()
    if (!supabase) {
      return NextResponse.json({ error: 'Database not configured' }, { status: 503 })
    }
    const analytics = new SchedulingAnalytics(supabase)

    const searchParams = request.nextUrl.searchParams
    const predictionType = searchParams.get('type') || 'appointments'
    if (!(PREDICTION_TYPES as readonly string[]).includes(predictionType)) {
      throw new FilterValidationError('Invalid prediction type')
    }

    const defaultDays = predictionType === 'extended_forecast' ? 30 : 7
    const daysAhead = parseIntParam(searchParams.get('days'), defaultDays, 1, 90)

    // History window: the requested range, or the latest 30 days. When nothing was booked in the
    // 30 days ending today, the default window moves back to end on the most recent appointment
    // so the forecast still has history (the response says so through window.latest_data_fallback).
    const today = formatLocalDate(new Date())
    const range = parseDateRange(searchParams.get('start_date'), searchParams.get('end_date'))
    let end = range.end_date ?? today
    let latestDataFallback = false
    if (!range.start_date && !range.end_date) {
      const latest = await analytics.getLatestAppointmentDate(today)
      if (latest && latest < shiftDate(today, -(DEFAULT_WINDOW_DAYS - 1))) {
        end = latest
        latestDataFallback = true
      }
    }
    let start = range.start_date ?? shiftDate(end, -(DEFAULT_WINDOW_DAYS - 1))
    if (start > end) {
      throw new FilterValidationError('start_date must be on or before end_date')
    }
    let windowDates = eachDateInRange(start, end, MAX_WINDOW_DAYS + 1)
    if (windowDates.length > MAX_WINDOW_DAYS) {
      // Keep the most recent MAX_WINDOW_DAYS days
      start = shiftDate(end, -(MAX_WINDOW_DAYS - 1))
      windowDates = eachDateInRange(start, end, MAX_WINDOW_DAYS)
    }
    const filters = { start_date: start, end_date: end }
    // The trend is only projected forward when the history runs up to (about) today
    const daysSinceHistory = Math.max(0, eachDateInRange(end, today, MAX_WINDOW_DAYS + 2).length - 1)
    const applyTrend = end <= today && daysSinceHistory <= TREND_GAP_DAYS
    const window = {
      start_date: start,
      end_date: end,
      days: windowDates.length,
      latest_data_fallback: latestDataFallback,
      days_since_history: daysSinceHistory,
    }
    /** The days being forecast: tomorrow onwards */
    const forecastDates = Array.from({ length: daysAhead }, (_, i) => shiftDate(today, i + 1))

    /** Daily counts for every day in the window, including days with no appointments */
    const dailySeries = async () => {
      const daily = await analytics.getDailyAppointments(filters)
      const counts = new Map(daily.labels.map((label, i) => [label, daily.datasets[0]?.data[i] || 0]))
      return { dates: windowDates, values: windowDates.map(d => counts.get(d) || 0) }
    }

    if (predictionType === 'appointments') {
      const { values } = await dailySeries()
      return NextResponse.json({
        type: 'appointments',
        prediction: predictAppointments(values, daysAhead),
        historical_data: values,
        days_ahead: daysAhead,
        window,
      })
    }

    if (predictionType === 'peak_hours' || predictionType === 'peak_hours_enhanced') {
      const hourlyData = await analytics.getHourlyDistribution(filters)
      const hourlyCounts = hourlyData.datasets[0]?.data ?? new Array(24).fill(0)
      if (predictionType === 'peak_hours') {
        return NextResponse.json({ type: 'peak_hours', peak_hours: predictPeakHours(hourlyCounts), hourly_data: hourlyCounts, window })
      }
      const total = hourlyCounts.reduce((a, b) => a + b, 0)
      return NextResponse.json({
        type: 'peak_hours_enhanced',
        peak_hours: total > 0 ? predictPeakHoursEnhanced(hourlyCounts) : [],
        window,
      })
    }

    if (predictionType === 'anomalies') {
      const { dates, values } = await dailySeries()
      return NextResponse.json({
        type: 'anomalies',
        anomalies: detectAnomalies(values).map(anomaly => ({
          date: dates[anomaly.index],
          value: anomaly.value,
          deviation: Math.round(anomaly.deviation * 100) / 100,
        })),
        window,
      })
    }

    if (predictionType === 'extended_forecast') {
      const { dates, values } = await dailySeries()
      const hasHistory = values.some(v => v > 0)
      return NextResponse.json({
        type: 'extended_forecast',
        forecast: hasHistory
          ? predictExtendedForecast(dates.map((date, i) => ({ date, count: values[i] })), forecastDates, applyTrend)
          : null,
        window,
      })
    }

    if (predictionType === 'capacity_planning') {
      const [{ dates, values }, appointments, availability] = await Promise.all([
        dailySeries(),
        analytics.getAppointments(filters),
        analytics.getWeeklyAvailability(),
      ])
      if (!values.some(v => v > 0)) {
        return NextResponse.json({ type: 'capacity_planning', recommendations: [], window })
      }
      const forecast = predictExtendedForecast(dates.map((date, i) => ({ date, count: values[i] })), forecastDates, applyTrend)
      // Average appointment length in the history window
      const lengths = appointments.map((apt: any) => analytics.appointmentHours(apt)).filter(h => h > 0)
      const avgAppointmentHours = lengths.length ? lengths.reduce((a, b) => a + b, 0) / lengths.length : 1
      // Average scheduled hours per tutor on a working day (for weekdays with nobody scheduled)
      const working = availability.byWeekday.filter(d => d.tutors > 0)
      const avgHoursPerTutorDay = working.length
        ? working.reduce((s, d) => s + d.hours, 0) / working.reduce((s, d) => s + d.tutors, 0)
        : 0
      const recommendations = generateCapacityRecommendations(
        forecast.daily_predictions.map(p => {
          const day = availability.byWeekday[new Date(`${p.date}T00:00:00Z`).getUTCDay()]
          return { date: p.date, predicted: p.predicted, scheduledTutors: day.tutors, scheduledHours: day.hours }
        }),
        avgAppointmentHours,
        avgHoursPerTutorDay
      )
      return NextResponse.json({
        type: 'capacity_planning',
        recommendations,
        avg_appointment_hours: Math.round(avgAppointmentHours * 100) / 100,
        window,
      })
    }

    if (predictionType === 'course_demand') {
      // Real history: each course's appointment counts in 7 equal periods across the window
      const BUCKETS = 7
      const appointments = await analytics.getAppointments(filters)
      const dateIndex = new Map(windowDates.map((d, i) => [d, i]))
      const courses = new Map<string, { course_id: string; course_name: string; historical_counts: number[] }>()

      appointments.forEach((apt: any) => {
        const date = String(apt.appointment_date || '').split('T')[0]
        const idx = isValidISODate(date) ? dateIndex.get(date) : undefined
        if (idx === undefined) return
        const name = apt.course_name || (apt.course_code ? String(apt.course_code) : 'No course')
        const key = apt.course_id || name
        let entry = courses.get(key)
        if (!entry) {
          entry = { course_id: key, course_name: name, historical_counts: new Array(BUCKETS).fill(0) }
          courses.set(key, entry)
        }
        entry.historical_counts[bucketIndex(idx, windowDates.length, BUCKETS)]++
      })

      return NextResponse.json({
        type: 'course_demand',
        predictions: predictCourseDemand(Array.from(courses.values())).slice(0, 25),
        window,
      })
    }

    // tutor_workload: weekly appointment and hour totals per tutor across the window
    const weeks = Math.max(2, Math.ceil(windowDates.length / 7))
    const [appointments, tutorsResult, availability] = await Promise.all([
      analytics.getAppointments(filters),
      supabase.from('tutors').select('tutor_id, tutor_name'),
      analytics.getWeeklyAvailability(),
    ])
    const tutorNames = new Map((tutorsResult.data || []).map((t: any) => [t.tutor_id, t.tutor_name]))
    const dateIndex = new Map(windowDates.map((d, i) => [d, i]))
    const tutors = new Map<
      string,
      { tutor_id: string; tutor_name: string; historical_appointments: number[]; historical_hours: number[]; weekly_available_hours: number }
    >()

    appointments.forEach((apt: any) => {
      const date = String(apt.appointment_date || '').split('T')[0]
      const idx = dateIndex.get(date)
      if (idx === undefined || !apt.tutor_id) return
      let entry = tutors.get(apt.tutor_id)
      if (!entry) {
        entry = {
          tutor_id: apt.tutor_id,
          tutor_name: tutorNames.get(apt.tutor_id) || apt.tutor_name || 'Unknown tutor',
          historical_appointments: new Array(weeks).fill(0),
          historical_hours: new Array(weeks).fill(0),
          weekly_available_hours: availability.hoursByTutor.get(apt.tutor_id) || 0,
        }
        tutors.set(apt.tutor_id, entry)
      }
      const week = Math.min(weeks - 1, Math.floor(idx / 7))
      entry.historical_appointments[week]++
      entry.historical_hours[week] += analytics.appointmentHours(apt)
    })

    return NextResponse.json({
      type: 'tutor_workload',
      predictions: predictTutorWorkload(Array.from(tutors.values()), daysAhead).slice(0, 30),
      window,
    })
  } catch (error) {
    return analyticsErrorResponse(error, 'predictions')
  }
}
