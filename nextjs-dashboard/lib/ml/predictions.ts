/**
 * Prediction Module
 * Lightweight statistical forecasts (linear regression, moving averages).
 * Pure functions with no heavy ML dependencies so they are cheap to run per request.
 */

/** Finite number or the fallback (guards against NaN/Infinity leaking into JSON). */
function finite(n: number, fallback = 0): number {
  return Number.isFinite(n) ? n : fallback
}

/**
 * Compare the recent part of a series with the earlier part.
 * Uses the last 7 points vs the rest when there is enough history,
 * otherwise splits the series in half (with fewer than 8 points the old code
 * compared against an empty "earlier" window and always reported "increasing").
 */
function detectTrend(data: number[]): 'increasing' | 'decreasing' | 'stable' {
  if (data.length < 2) return 'stable'
  const split = data.length >= 14 ? data.length - 7 : Math.floor(data.length / 2)
  const earlier = data.slice(0, split)
  const recent = data.slice(split)
  const avg = (arr: number[]) => arr.reduce((a, b) => a + b, 0) / arr.length
  const recentAvg = avg(recent)
  const earlierAvg = avg(earlier)
  if (earlierAvg === 0) return recentAvg > 0 ? 'increasing' : 'stable'
  if (recentAvg > earlierAvg * 1.1) return 'increasing'
  if (recentAvg < earlierAvg * 0.9) return 'decreasing'
  return 'stable'
}

/** Recent vs earlier growth in percent (0 when there is no earlier baseline). */
function growthPercent(data: number[]): number {
  if (data.length < 2) return 0
  const split = data.length >= 14 ? data.length - 7 : Math.floor(data.length / 2)
  const avg = (arr: number[]) => arr.reduce((a, b) => a + b, 0) / arr.length
  const earlierAvg = avg(data.slice(0, split))
  const recentAvg = avg(data.slice(split))
  return earlierAvg > 0 ? ((recentAvg - earlierAvg) / earlierAvg) * 100 : 0
}


export interface PredictionResult {
  predicted: number
  confidence: number
  trend: 'increasing' | 'decreasing' | 'stable'
}

/**
 * Simple linear regression for appointment forecasting
 */
export function predictAppointments(
  historicalData: number[],
  daysAhead: number = 7
): PredictionResult {
  historicalData = historicalData.map(v => finite(v))
  if (historicalData.length < 2) {
    return {
      predicted: Math.max(0, Math.round(historicalData[0] || 0)),
      confidence: 0.5,
      trend: 'stable'
    }
  }

  // Calculate linear regression
  const n = historicalData.length
  const sumX = (n * (n - 1)) / 2
  const sumY = historicalData.reduce((a, b) => a + b, 0)
  const sumXY = historicalData.reduce((sum, y, x) => sum + x * y, 0)
  const sumX2 = (n * (n - 1) * (2 * n - 1)) / 6

  const denominator = n * sumX2 - sumX * sumX
  const slope = denominator !== 0 ? (n * sumXY - sumX * sumY) / denominator : 0
  const intercept = (sumY - slope * sumX) / n

  // Predict future value
  const futureX = n + daysAhead - 1
  const predicted = Math.max(0, Math.round(finite(slope * futureX + intercept)))

  // Calculate confidence based on data variance
  const mean = sumY / n
  const variance = historicalData.reduce((sum, val) => sum + Math.pow(val - mean, 2), 0) / n
  const stdDev = Math.sqrt(variance)
  // No activity at all -> nothing to be confident about
  const confidence = mean === 0
    ? 0.3
    : Math.max(0.3, Math.min(0.95, 1 - (stdDev / mean)))

  const trend = detectTrend(historicalData)

  return {
    predicted,
    confidence: Math.round(confidence * 100) / 100,
    trend
  }
}

/**
 * Predict peak hours based on historical data
 */
export function predictPeakHours(hourlyData: number[]): number[] {
  if (hourlyData.length !== 24) {
    return []
  }

  const avg = hourlyData.reduce((a, b) => a + b, 0) / 24
  if (avg === 0) return []
  const threshold = avg * 1.2 // 20% above average

  return hourlyData
    .map((count, hour) => ({ hour, count }))
    .filter(({ count }) => count > threshold)
    .map(({ hour }) => hour)
}

/**
 * Recommend tutors based on course demand
 */
export function recommendTutors(
  courseId: string,
  tutorCapabilities: { tutor_id: string; courses: string[]; workload: number }[],
  maxWorkload: number = 20
): string[] {
  return tutorCapabilities
    .filter(tutor => 
      tutor.courses.includes(courseId) && 
      tutor.workload < maxWorkload
    )
    .sort((a, b) => a.workload - b.workload) // Less busy tutors first
    .slice(0, 5) // Top 5 recommendations
    .map(tutor => tutor.tutor_id)
}

/**
 * Detect anomalies in appointment patterns
 */
export function detectAnomalies(
  data: number[],
  threshold: number = 2
): { index: number; value: number; deviation: number }[] {
  if (data.length < 3) return []

  const mean = data.reduce((a, b) => a + b, 0) / data.length
  const variance = data.reduce((sum, val) => sum + Math.pow(val - mean, 2), 0) / data.length
  const stdDev = Math.sqrt(variance)

  return data
    .map((value, index) => ({
      index,
      value,
      deviation: Math.abs((value - mean) / (stdDev || 1))
    }))
    .filter(({ deviation }) => deviation > threshold)
}

/**
 * Predict course demand for next period
 */
export interface CourseDemandPrediction {
  course_id: string
  course_name: string
  predicted_appointments: number
  confidence: number
  trend: 'increasing' | 'decreasing' | 'stable'
  growth_percentage: number
}

export function predictCourseDemand(
  courseData: { course_id: string; course_name: string; historical_counts: number[] }[]
): CourseDemandPrediction[] {
  return courseData.map(course => {
    if (course.historical_counts.length < 2) {
      return {
        course_id: course.course_id,
        course_name: course.course_name,
        predicted_appointments: course.historical_counts[0] || 0,
        confidence: 0.5,
        trend: 'stable' as const,
        growth_percentage: 0
      }
    }

    // One step ahead: the series is already bucketed into periods
    const prediction = predictAppointments(course.historical_counts, 1)
    const growth = growthPercent(course.historical_counts)

    return {
      course_id: course.course_id,
      course_name: course.course_name,
      predicted_appointments: prediction.predicted,
      confidence: prediction.confidence,
      trend: prediction.trend as 'increasing' | 'decreasing' | 'stable',
      growth_percentage: Math.round(growth * 10) / 10
    }
  }).sort((a, b) => b.predicted_appointments - a.predicted_appointments)
}

/**
 * Enhanced peak hours prediction with confidence
 */
export interface PeakHourPrediction {
  hour: number
  predicted_count: number
  confidence: number
  is_peak: boolean
}

export function predictPeakHoursEnhanced(hourlyData: number[]): PeakHourPrediction[] {
  if (hourlyData.length !== 24) {
    return []
  }

  const avg = hourlyData.reduce((a, b) => a + b, 0) / 24
  const variance = hourlyData.reduce((sum, val) => sum + Math.pow(val - avg, 2), 0) / 24
  const stdDev = Math.sqrt(variance)
  const threshold = avg * 1.2
  // With no appointments nothing is a peak
  if (avg === 0) {
    return hourlyData.map((count, hour) => ({ hour, predicted_count: count, confidence: 0.3, is_peak: false }))
  }

  return hourlyData.map((count, hour) => {
    const confidence = stdDev > 0 ? Math.max(0.3, Math.min(0.95, 1 - (Math.abs(count - avg) / (stdDev * 2)))) : 0.5
    return {
      hour,
      predicted_count: count,
      confidence: Math.round(confidence * 100) / 100,
      is_peak: count > threshold
    }
  })
}

/**
 * Capacity planning recommendations
 */
export interface CapacityRecommendation {
  date: string
  /** Tutors needed to cover the predicted appointments */
  recommended_tutors: number
  /** Tutors with availability on this weekday (from the weekly schedule) */
  scheduled_tutors: number
  /** Tutor hours on the weekly schedule for this weekday */
  scheduled_hours: number
  predicted_appointments: number
  /** Appointments the scheduled hours can hold at the average appointment length */
  current_capacity: number
  /** Share of scheduled tutor hours the predicted appointments would use; null when nobody is scheduled */
  utilization_rate: number | null
  recommendation: 'increase' | 'decrease' | 'maintain'
  reason: string
}

/** Predicted use above this share of scheduled tutor hours suggests adding tutors */
export const HIGH_UTILIZATION_PERCENT = 90
/** Predicted use below this share (with more than one tutor scheduled) suggests the day is overstaffed */
export const LOW_UTILIZATION_PERCENT = 50

export interface CapacityDay {
  date: string
  predicted: number
  scheduledTutors: number
  scheduledHours: number
}

/**
 * Compare predicted demand with the tutors actually scheduled that day.
 * @param avgAppointmentHours average appointment length in the history window
 * @param avgHoursPerTutorDay average scheduled hours per tutor per working day (used when nobody is scheduled)
 */
export function generateCapacityRecommendations(
  days: CapacityDay[],
  avgAppointmentHours: number,
  avgHoursPerTutorDay: number
): CapacityRecommendation[] {
  const apptHours = avgAppointmentHours > 0 ? avgAppointmentHours : 1
  return days.map(({ date, predicted, scheduledTutors, scheduledHours }) => {
    const neededHours = predicted * apptHours
    const hoursPerTutor = scheduledTutors > 0 ? scheduledHours / scheduledTutors : avgHoursPerTutorDay
    const recommendedTutors = predicted > 0 && hoursPerTutor > 0 ? Math.ceil(neededHours / hoursPerTutor) : 0
    const capacity = Math.floor(scheduledHours / apptHours)
    const utilization = scheduledHours > 0 ? (neededHours / scheduledHours) * 100 : null
    const expected = Math.round(predicted * 10) / 10

    let recommendation: CapacityRecommendation['recommendation'] = 'maintain'
    let reason: string
    if (utilization === null) {
      if (predicted > 0) {
        recommendation = 'increase'
        reason = `No tutors are scheduled on this weekday, but about ${expected} appointment(s) are expected. Consider scheduling ${Math.max(1, recommendedTutors)} tutor(s).`
      } else {
        reason = 'No tutors are scheduled and no appointments are expected.'
      }
    } else if (utilization > HIGH_UTILIZATION_PERCENT) {
      recommendation = 'increase'
      reason = `Expected bookings fill ${utilization.toFixed(0)}% of the ${scheduledHours} scheduled tutor hours. Consider adding ${Math.max(1, recommendedTutors - scheduledTutors)} tutor(s).`
    } else if (utilization < LOW_UTILIZATION_PERCENT && scheduledTutors > 1) {
      recommendation = 'decrease'
      reason = `Expected bookings use ${utilization.toFixed(0)}% of the ${scheduledHours} scheduled tutor hours; ${Math.max(1, recommendedTutors)} of ${scheduledTutors} tutors would cover them.`
    } else {
      reason = `Expected bookings use ${utilization.toFixed(0)}% of the ${scheduledHours} scheduled tutor hours.`
    }

    return {
      date,
      recommended_tutors: recommendedTutors,
      scheduled_tutors: scheduledTutors,
      scheduled_hours: Math.round(scheduledHours * 10) / 10,
      predicted_appointments: expected,
      current_capacity: capacity,
      utilization_rate: utilization === null ? null : Math.round(utilization * 10) / 10,
      recommendation,
      reason,
    }
  })
}

/**
 * Tutor workload predictions
 */
export interface TutorWorkloadPrediction {
  tutor_id: string
  tutor_name: string
  predicted_appointments: number
  predicted_hours: number
  current_workload: number
  workload_change: number
  /** Hours the tutor is on the weekly schedule */
  weekly_available_hours: number
  /** Predicted hours as a share of scheduled hours; null when the tutor has no schedule */
  utilization_rate: number | null
  recommendation: 'overloaded' | 'optimal' | 'underutilized' | 'no_schedule'
}

export function predictTutorWorkload(
  tutorData: {
    tutor_id: string
    tutor_name: string
    historical_appointments: number[]
    historical_hours: number[]
    weekly_available_hours: number
  }[],
  daysAhead: number = 7
): TutorWorkloadPrediction[] {
  const weeksAhead = Math.max(1, Math.round(daysAhead / 7))
  return tutorData.map(tutor => {
    // Series are weekly buckets; predict the next bucket
    const appointmentPrediction = predictAppointments(tutor.historical_appointments, weeksAhead)
    const hoursPrediction = predictAppointments(tutor.historical_hours, weeksAhead)
    const currentAppointments = tutor.historical_appointments[tutor.historical_appointments.length - 1] || 0

    const available = tutor.weekly_available_hours
    const utilization = available > 0 ? (hoursPrediction.predicted / available) * 100 : null
    let recommendation: TutorWorkloadPrediction['recommendation'] = 'optimal'
    if (utilization === null) recommendation = 'no_schedule'
    else if (utilization > HIGH_UTILIZATION_PERCENT) recommendation = 'overloaded'
    else if (utilization < LOW_UTILIZATION_PERCENT) recommendation = 'underutilized'

    return {
      tutor_id: tutor.tutor_id,
      tutor_name: tutor.tutor_name,
      predicted_appointments: appointmentPrediction.predicted,
      predicted_hours: Math.round(hoursPrediction.predicted * 10) / 10,
      current_workload: currentAppointments,
      workload_change: appointmentPrediction.predicted - currentAppointments,
      weekly_available_hours: Math.round(available * 10) / 10,
      utilization_rate: utilization === null ? null : Math.round(utilization * 10) / 10,
      recommendation,
    }
  }).sort((a, b) => b.predicted_appointments - a.predicted_appointments)
}

/**
 * Extended (multi-day) forecast with a daily breakdown
 */
export interface ExtendedForecast {
  daily_predictions: { date: string; predicted: number; confidence: number }[]
  total_predicted: number
  average_daily: number
  peak_day: { date: string; predicted: number }
  trend: 'increasing' | 'decreasing' | 'stable'
  /** False when the history ends too long before the forecast to project its trend */
  trend_applied: boolean
  /** Average appointments per weekday in the history (Sunday first) */
  weekday_averages: number[]
}

const DAY_MS = 24 * 60 * 60 * 1000
function utcDay(date: string): number {
  const [y, m, d] = date.split('-').map(Number)
  return Date.UTC(y, m - 1, d)
}
function weekdayOf(date: string): number {
  return new Date(utcDay(date)).getUTCDay()
}

/**
 * Forecast each date from the history alone:
 * - the weekly pattern is each weekday's average relative to the overall average,
 * - the level and trend come from a linear fit of the history with that pattern removed,
 * - confidence shrinks with the fit's error and with distance from the history.
 * @param applyTrend set false when the history ended long ago; the trend is then not extended across the gap
 */
export function predictExtendedForecast(
  history: { date: string; count: number }[],
  forecastDates: string[],
  applyTrend = true
): ExtendedForecast {
  const values = history.map(h => finite(h.count))
  const n = values.length
  const mean = n > 0 ? values.reduce((a, b) => a + b, 0) / n : 0
  const empty: ExtendedForecast = {
    daily_predictions: [],
    total_predicted: 0,
    average_daily: 0,
    peak_day: { date: '', predicted: 0 },
    trend: 'stable',
    trend_applied: false,
    weekday_averages: new Array(7).fill(0),
  }
  if (n < 2 || forecastDates.length === 0 || mean === 0) return empty

  // Weekly pattern learned from the history
  const daySum = new Array(7).fill(0)
  const dayCount = new Array(7).fill(0)
  history.forEach((h, i) => {
    const d = weekdayOf(h.date)
    daySum[d] += values[i]
    dayCount[d]++
  })
  const weekdayAverages = daySum.map((s, d) => (dayCount[d] ? s / dayCount[d] : 0))
  // A weekday absent from the history gets the overall average (no information either way)
  const factor = weekdayAverages.map((avg, d) => (dayCount[d] ? avg / mean : 1))

  // History with the weekly pattern removed (weekdays that never have appointments carry no signal)
  const points: [number, number][] = []
  values.forEach((v, i) => {
    const f = factor[weekdayOf(history[i].date)]
    if (f > 0) points.push([i, v / f])
  })
  const m = points.length
  const xMean = points.reduce((s, [x]) => s + x, 0) / m
  const yMean = points.reduce((s, [, y]) => s + y, 0) / m
  const sxx = points.reduce((s, [x]) => s + (x - xMean) ** 2, 0)
  const sxy = points.reduce((s, [x, y]) => s + (x - xMean) * (y - yMean), 0)
  // A trend needs at least two weeks of usable history
  const useTrend = applyTrend && m >= 14 && sxx > 0
  const slope = useTrend ? sxy / sxx : 0
  const fitted = (x: number) => yMean + slope * (x - xMean)
  const residualStd = Math.sqrt(points.reduce((s, [x, y]) => s + (y - fitted(x)) ** 2, 0) / m)
  const baseConfidence = Math.max(0.1, Math.min(0.95, 1 - residualStd / Math.max(yMean, 1e-9)))

  const lastIndex = n - 1
  const lastDay = utcDay(history[lastIndex].date)
  const dailyPredictions = forecastDates.map(date => {
    const stepsAhead = Math.max(1, Math.round((utcDay(date) - lastDay) / DAY_MS))
    const level = useTrend ? fitted(lastIndex + stepsAhead) : yMean
    const predicted = Math.round(Math.max(0, level) * factor[weekdayOf(date)] * 10) / 10
    const confidence = Math.max(0.1, baseConfidence * Math.sqrt(n / (n + stepsAhead)))
    return { date, predicted, confidence: Math.round(confidence * 100) / 100 }
  })

  let trend: ExtendedForecast['trend'] = 'stable'
  if (useTrend && yMean > 0) {
    const weeklyChange = (slope * 7) / yMean
    if (weeklyChange > 0.1) trend = 'increasing'
    else if (weeklyChange < -0.1) trend = 'decreasing'
  }

  const total = dailyPredictions.reduce((s, p) => s + p.predicted, 0)
  const peakDay = dailyPredictions.reduce((max, p) => (p.predicted > max.predicted ? p : max), dailyPredictions[0])

  return {
    daily_predictions: dailyPredictions,
    total_predicted: Math.round(total),
    average_daily: Math.round((total / dailyPredictions.length) * 10) / 10,
    peak_day: { date: peakDay.date, predicted: peakDay.predicted },
    trend,
    trend_applied: useTrend,
    weekday_averages: weekdayAverages.map(v => Math.round(v * 100) / 100),
  }
}
