"use client"

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Checkbox } from "@/components/ui/checkbox"
import { BarChart3, TrendingUp, Users, Calendar, Loader2, AlertCircle, Filter, X, Search, FileText, Image as ImageIcon, FileSpreadsheet, RefreshCw, Clock } from "lucide-react"
import { useState, useEffect, useRef } from "react"
import { PredictiveAnalytics } from "@/components/predictive-analytics"
import { StatsCard } from "@/components/dashboard"
import { UtilizationView, StudentsView, CourseCoverageView, TutorActivityView, TopicsView } from "@/components/analytics/insight-views"
import {
  BarChart,
  Bar,
  LineChart,
  Line,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer
} from "recharts"

interface ChartData {
  labels: string[]
  datasets: {
    label: string
    data: number[]
  }[]
  summary?: {
    total?: number
    average?: number
    min?: number
    max?: number
    // Chart-specific summary fields
    onlinePercent?: string
    online?: number
    inPerson?: number
    inPersonPercent?: string
    walkInPercent?: string
    walkIn?: number
    scheduled?: number
    scheduledPercent?: string
    missedPercent?: string
    missed?: number
    completed?: number
    completedPercent?: string
  }
}

interface SummaryStats {
  total_appointments: number
  total_hours: number
  unique_tutors: number
  unique_courses: number
  average_duration: number
}

interface Tutor {
  tutor_id: string
  tutor_name: string
}

interface Course {
  course_id: string
  course_name: string
  course_code?: string
}

interface StatusOption {
  value: string
  label: string
}

interface InstructorOption {
  value: string
  label: string
}

// Single-hue theme: Gannon maroon, sequential shades for categories, neutral for "other"
const PRIMARY = '#722a39'
const COLORS = ['#722a39', '#a14a5b', '#c06f7e', '#d9a0aa', '#ebc9cf']
const NEUTRAL = '#78716c'
const GRID_COLOR = '#e7e5e4'
const AXIS_COLOR = '#78716c'
const AXIS_TICK = { fill: AXIS_COLOR, fontSize: 12 }
const TOOLTIP_STYLE = { backgroundColor: '#ffffff', border: '1px solid #e7e5e4', borderRadius: 6, fontSize: 12 }

/** Color for the i-th slice/bar of a categorical chart; anything past the palette is neutral. */
function seriesColor(index: number) {
  return index < COLORS.length ? COLORS[index] : NEUTRAL
}

/** Heatmap cell color: sequential brand-50 -> brand-800 */
const HEAT_SCALE = ['#fbf4f5', '#f5e4e7', '#ebc9cf', '#d9a0aa', '#c06f7e', '#a14a5b', '#883646', '#722a39', '#5c2230']
function heatColor(value: number, max: number) {
  if (max <= 0 || value <= 0) return { backgroundColor: '#ffffff', color: '#a8a29e' }
  const idx = Math.min(HEAT_SCALE.length - 1, Math.max(1, Math.ceil((value / max) * (HEAT_SCALE.length - 1))))
  return { backgroundColor: HEAT_SCALE[idx], color: idx >= 5 ? '#ffffff' : '#1c1917' }
}

/** YYYY-MM-DD in the browser's local timezone (toISOString() would use UTC) */
function localDate(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function daysAgo(n: number) {
  const d = new Date()
  d.setDate(d.getDate() - n)
  return localDate(d)
}

const PHASE3_ML_CHARTS = ['extended_forecast', 'course_demand', 'capacity_planning', 'tutor_workload', 'peak_hours_enhanced']
const COMPARISON_CHARTS = ['time_period_comparison', 'tutor_comparison', 'course_comparison']
const INSIGHT_CHARTS = ['utilization', 'students', 'course_coverage', 'tutor_activity', 'topics']
const HEATMAP_CHARTS = ['day_hour_heatmap', 'tutor_day_heatmap', 'course_timeslot_heatmap']

const CHART_TITLES: Record<string, string> = {
  appointments_per_tutor: 'Appointments per Tutor',
  hours_per_tutor: 'Hours per Tutor',
  daily_appointments: 'Daily Appointments',
  hourly_appointments_dist: 'Hourly Distribution',
  day_of_week_analytics: 'Appointments by Day of Week',
  monthly_trends: 'Monthly Trends',
  appointments_by_status: 'Appointments by Status',
  online_vs_inperson: 'Online vs In-Person',
  walk_in_analytics: 'Walk-In vs Scheduled',
  missed_noshow_analytics: 'Missed / No-Show',
  course_popularity: 'Course Popularity',
  instructor_analytics: 'Appointments per Instructor',
  extended_forecast: '30-Day Forecast',
  course_demand: 'Course Demand Prediction',
  capacity_planning: 'Capacity Planning',
  tutor_workload: 'Tutor Workload Prediction',
  peak_hours_enhanced: 'Peak Hours',
  time_period_comparison: 'Period vs Previous Period',
  tutor_comparison: 'Tutor Comparison',
  course_comparison: 'Course Comparison',
  day_hour_heatmap: 'Day x Hour Heatmap',
  tutor_day_heatmap: 'Tutor x Day Heatmap',
  course_timeslot_heatmap: 'Course x Time Slot Heatmap',
  utilization: 'Booked vs Offered Hours',
  students: 'Repeat and New Students',
  course_coverage: 'Course Demand vs Tutor Coverage',
  tutor_activity: 'Tutor Activity',
  topics: 'What Students Come In For',
}



export default function ChartsPage() {
  const [selectedChart, setSelectedChart] = useState("appointments_per_tutor")
  const [chartData, setChartData] = useState<ChartData | null>(null)
  const [summaryStats, setSummaryStats] = useState<SummaryStats | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [courseViewType, setCourseViewType] = useState<"pie" | "bar" | "table">("bar")
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [exporting, setExporting] = useState<string | null>(null)
  const [autoRefresh, setAutoRefresh] = useState(false)
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null)
  const [todayStats, setTodayStats] = useState<SummaryStats | null>(null)
  const chartContainerRef = useRef<HTMLDivElement>(null)
  // Incremented per request so a slow, stale response can't overwrite a newer one
  const chartRequestId = useRef(0)
  const summaryRequestId = useRef(0)
  
  // Phase 3 state
  const [phase3Data, setPhase3Data] = useState<any>(null)
  const [comparisonData, setComparisonData] = useState<any>(null)
  const [heatmapData, setHeatmapData] = useState<any>(null)
  const [insightData, setInsightData] = useState<any>(null)

  // Filter states
  const [dateRange, setDateRange] = useState("all")
  const [customStartDate, setCustomStartDate] = useState("")
  const [customEndDate, setCustomEndDate] = useState("")
  const [selectedTutors, setSelectedTutors] = useState<string[]>([])
  const [selectedCourses, setSelectedCourses] = useState<string[]>([])
  const [selectedStatuses, setSelectedStatuses] = useState<string[]>([])
  const [isOnline, setIsOnline] = useState<boolean | null>(null)
  const [isWalkIn, setIsWalkIn] = useState<boolean | null>(null)
  const [startTime, setStartTime] = useState("")
  const [endTime, setEndTime] = useState("")
  const [minDuration, setMinDuration] = useState("")
  const [maxDuration, setMaxDuration] = useState("")
  const [selectedDaysOfWeek, setSelectedDaysOfWeek] = useState<number[]>([])
  const [selectedInstructors, setSelectedInstructors] = useState<string[]>([])
  const [isRepeating, setIsRepeating] = useState<boolean | null>(null)

  // Search filters for multi-selects
  const [tutorSearch, setTutorSearch] = useState("")
  const [courseSearch, setCourseSearch] = useState("")
  const [statusSearch, setStatusSearch] = useState("")
  const [instructorSearch, setInstructorSearch] = useState("")

  // Options for filters
  const [tutors, setTutors] = useState<Tutor[]>([])
  const [courses, setCourses] = useState<Course[]>([])
  const [statusOptions, setStatusOptions] = useState<StatusOption[]>([])
  const [instructorOptions, setInstructorOptions] = useState<InstructorOption[]>([])
  const [optionsLoading, setOptionsLoading] = useState(true)

  // Day of week options
  const DAYS_OF_WEEK = [
    { value: 0, label: 'Sunday' },
    { value: 1, label: 'Monday' },
    { value: 2, label: 'Tuesday' },
    { value: 3, label: 'Wednesday' },
    { value: 4, label: 'Thursday' },
    { value: 5, label: 'Friday' },
    { value: 6, label: 'Saturday' }
  ]

  // Fetch tutors, courses, statuses, and instructors for filter options
  useEffect(() => {
    const fetchOptions = async () => {
      try {
        const [tutorsRes, coursesRes, statusesRes, instructorsRes] = await Promise.all([
          fetch('/api/analytics/tutors'),
          fetch('/api/analytics/courses'),
          fetch('/api/analytics/statuses'),
          fetch('/api/analytics/instructors')
        ])
        if (tutorsRes.ok) {
          const tutorsData = await tutorsRes.json()
          setTutors(Array.isArray(tutorsData) ? tutorsData : [])
        }
        if (coursesRes.ok) {
          const coursesData = await coursesRes.json()
          setCourses(Array.isArray(coursesData) ? coursesData : [])
        }
        if (statusesRes.ok) {
          const statusesData = await statusesRes.json()
          setStatusOptions(Array.isArray(statusesData) ? statusesData : [])
        }
        if (instructorsRes.ok) {
          const instructorsData = await instructorsRes.json()
          setInstructorOptions(Array.isArray(instructorsData) ? instructorsData : [])
        }
      } catch {
        // Filters stay empty; the chart still loads unfiltered
      } finally {
        setOptionsLoading(false)
      }
    }
    fetchOptions()
  }, [])

  // Calculate date range
  const getDateRange = (): { start_date?: string; end_date?: string } => {
    if (dateRange === 'custom') {
      // Either bound may be left open
      return {
        ...(customStartDate ? { start_date: customStartDate } : {}),
        ...(customEndDate ? { end_date: customEndDate } : {})
      }
    }

    const today = localDate(new Date())
    switch (dateRange) {
      case "week":
        return { start_date: daysAgo(6), end_date: today }
      case "month":
        return { start_date: daysAgo(29), end_date: today }
      case "year":
        return { start_date: daysAgo(364), end_date: today }
      default:
        return {}
    }
  }

  /** Client-side check so obviously invalid filters show a message instead of a failed request */
  const getFilterError = (): string | null => {
    if (dateRange === 'custom' && customStartDate && customEndDate && customStartDate > customEndDate) {
      return 'The start date must be on or before the end date.'
    }
    const min = minDuration === '' ? null : Number(minDuration)
    const max = maxDuration === '' ? null : Number(maxDuration)
    if ((min !== null && (!Number.isFinite(min) || min < 0)) || (max !== null && (!Number.isFinite(max) || max < 0))) {
      return 'Durations must be non-negative numbers.'
    }
    if (min !== null && max !== null && min > max) {
      return 'The minimum duration must not exceed the maximum.'
    }
    return null
  }

  /** All active filters except the chart selection, as URLSearchParams */
  const buildFilterSearchParams = () => {
    const params = new URLSearchParams()
    for (const [key, value] of Object.entries(buildFilterParams())) {
      if (key === 'dataset' || key === 'chart_type') continue
      params.set(key, String(value))
    }
    return params
  }

  // Build filter params
  const buildFilterParams = () => {
    const dateFilters = getDateRange()
    const params: Record<string, string> = {
      dataset: selectedChart,
      chart_type: 'bar',
      ...dateFilters
    }

    if (selectedTutors.length > 0) {
      params.tutor_ids = selectedTutors.join(',')
    }
    if (selectedCourses.length > 0) {
      params.course_ids = selectedCourses.join(',')
    }
    if (selectedStatuses.length > 0) {
      params.status = selectedStatuses.join(',')
    }
    if (isOnline !== null) {
      params.is_online = isOnline.toString()
    }
    if (isWalkIn !== null) {
      params.is_walk_in = isWalkIn.toString()
    }
    if (startTime) {
      params.start_time = startTime
    }
    if (endTime) {
      params.end_time = endTime
    }
    if (minDuration) {
      params.min_duration = String(Number(minDuration))
    }
    if (maxDuration) {
      params.max_duration = String(Number(maxDuration))
    }
    if (selectedDaysOfWeek.length > 0) {
      params.day_of_week = selectedDaysOfWeek.join(',')
    }
    if (selectedInstructors.length > 0) {
      params.course_instructor = selectedInstructors.join(',')
    }
    if (isRepeating !== null) {
      params.is_repeating = isRepeating.toString()
    }

    return params
  }

  /** Read an error message from a failed response (JSON body, or a status-based fallback) */
  const responseError = async (response: Response, fallback: string) => {
    const body = await response.json().catch(() => ({}))
    if (response.status === 401) return 'Your session has expired. Please sign in again.'
    if (response.status === 403) return 'You do not have access to analytics.'
    return body.error || fallback
  }

  // Fetch chart data
  const fetchChartData = async () => {
    const requestId = ++chartRequestId.current
    const isCurrent = () => requestId === chartRequestId.current

    const filterError = getFilterError()
    if (filterError) {
      setError(filterError)
      setLoading(false)
      return
    }

    setLoading(true)
    setError(null)
    try {
      const filterParams = buildFilterSearchParams()
      const dateFilters = getDateRange()
      let url: string
      let kind: 'phase3' | 'comparison' | 'heatmap' | 'insight' | 'chart'

      if (PHASE3_ML_CHARTS.includes(selectedChart)) {
        // Predictions only use the date window
        const params = new URLSearchParams({ type: selectedChart })
        if (dateFilters.start_date) params.set('start_date', dateFilters.start_date)
        if (dateFilters.end_date) params.set('end_date', dateFilters.end_date)
        if (selectedChart === 'extended_forecast') params.set('days', '30')
        if (selectedChart === 'capacity_planning') params.set('days', '7')
        url = `/api/analytics/predict?${params.toString()}`
        kind = 'phase3'
      } else if (COMPARISON_CHARTS.includes(selectedChart)) {
        const params = new URLSearchParams()
        if (selectedChart === 'time_period_comparison') {
          // The selected range vs the equally long period before it; with no range the
          // server uses the latest week that has appointments
          params.set('type', 'time_period')
        } else if (selectedChart === 'tutor_comparison') {
          if (selectedTutors.length < 2) {
            throw new Error('Select at least 2 tutors in Filters to compare them.')
          }
          params.set('type', 'tutors')
          params.set('tutor_ids', selectedTutors.join(','))
        } else {
          if (selectedCourses.length < 2) {
            throw new Error('Select at least 2 courses in Filters to compare them.')
          }
          params.set('type', 'courses')
          params.set('course_ids', selectedCourses.join(','))
        }
        if (dateFilters.start_date) params.set('start_date', dateFilters.start_date)
        if (dateFilters.end_date) params.set('end_date', dateFilters.end_date)
        url = `/api/analytics/compare?${params.toString()}`
        kind = 'comparison'
      } else if (INSIGHT_CHARTS.includes(selectedChart)) {
        filterParams.set('type', selectedChart)
        url = `/api/analytics/insights?${filterParams.toString()}`
        kind = 'insight'
      } else if (HEATMAP_CHARTS.includes(selectedChart)) {
        filterParams.set('type',
          selectedChart === 'day_hour_heatmap' ? 'day_hour' :
          selectedChart === 'tutor_day_heatmap' ? 'tutor_day' : 'course_timeslot')
        url = `/api/analytics/heatmap?${filterParams.toString()}`
        kind = 'heatmap'
      } else {
        filterParams.set('dataset', selectedChart)
        url = `/api/analytics/chart-data?${filterParams.toString()}`
        kind = 'chart'
      }

      const response = await fetch(url)
      if (!response.ok) {
        throw new Error(await responseError(response, 'Failed to load chart data'))
      }
      const data = await response.json()
      if (!isCurrent()) return

      setChartData(kind === 'chart' ? data.chart_data ?? null : null)
      setPhase3Data(kind === 'phase3' ? data : null)
      setComparisonData(kind === 'comparison' ? data : null)
      setHeatmapData(kind === 'heatmap' ? data : null)
      setInsightData(kind === 'insight' ? data : null)
      if (kind === 'chart' && data.summary) setSummaryStats(data.summary)
    } catch (err) {
      if (!isCurrent()) return
      setChartData(null)
      setPhase3Data(null)
      setComparisonData(null)
      setHeatmapData(null)
      setInsightData(null)
      setError((err as Error).message || 'Failed to load chart data')
    } finally {
      if (isCurrent()) setLoading(false)
    }
  }

  // Fetch summary stats (filtered) and today's statistics
  const fetchSummaryStats = async () => {
    const requestId = ++summaryRequestId.current
    if (getFilterError()) return
    try {
      const today = localDate(new Date())
      const [filteredRes, todayRes] = await Promise.all([
        fetch(`/api/analytics/summary?${buildFilterSearchParams().toString()}`),
        fetch(`/api/analytics/summary?${new URLSearchParams({ start_date: today, end_date: today }).toString()}`),
      ])
      if (requestId !== summaryRequestId.current) return
      if (filteredRes.ok) setSummaryStats(await filteredRes.json())
      if (todayRes.ok) setTodayStats(await todayRes.json())
      setLastUpdated(new Date())
    } catch {
      // Summary cards keep their previous values; the chart area shows request errors
    }
  }

  const refreshAll = () => {
    fetchChartData()
    fetchSummaryStats()
  }
  // Auto-refresh must use the latest filters, not the ones captured when it was switched on
  const refreshAllRef = useRef(refreshAll)
  refreshAllRef.current = refreshAll

  useEffect(() => {
    refreshAll()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedChart, dateRange, customStartDate, customEndDate, selectedTutors, selectedCourses, selectedStatuses, isOnline, isWalkIn, startTime, endTime, minDuration, maxDuration, selectedDaysOfWeek, selectedInstructors, isRepeating])

  // Auto-refresh effect
  useEffect(() => {
    if (!autoRefresh) return

    const interval = setInterval(() => refreshAllRef.current(), 30000) // Refresh every 30 seconds

    return () => clearInterval(interval)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoRefresh])

  // Export functions
  const exportCSV = async () => {
    setExporting('csv')
    try {
      const filterError = getFilterError()
      if (filterError) throw new Error(filterError)
      const response = await fetch(`/api/analytics/export/csv?${buildFilterSearchParams().toString()}`)
      if (!response.ok) {
        throw new Error(
          response.status === 429
            ? 'Exports are limited to 2 per minute. Please wait a moment and try again.'
            : await responseError(response, 'Failed to export CSV')
        )
      }
      
      const blob = await response.blob()
      const url = window.URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `appointments_export_${localDate(new Date())}.csv`
      document.body.appendChild(a)
      a.click()
      window.URL.revokeObjectURL(url)
      document.body.removeChild(a)
    } catch (err) {
      alert((err as Error).message || 'Failed to export CSV. Please try again.')
    } finally {
      setExporting(null)
    }
  }

  const exportPDF = async () => {
    setExporting('pdf')
    try {
      const jsPDFModule = await import('jspdf')
      const jsPDF = (jsPDFModule as any).default || jsPDFModule
      const pdf = new jsPDF('landscape', 'mm', 'a4')
      const pageWidth = pdf.internal.pageSize.getWidth()
      const pageHeight = pdf.internal.pageSize.getHeight()
      
      // Add title
      pdf.setFontSize(18)
      pdf.text(`Analytics Report: ${CHART_TITLES[selectedChart] || selectedChart}`, 20, 20)
      
      // Add date
      pdf.setFontSize(10)
      pdf.text(`Generated: ${new Date().toLocaleString()}`, 20, 30)
      
      // Initialize yPos
      let yPos = 45
      
      // Add summary statistics
      if (summaryStats) {
        pdf.setFontSize(14)
        pdf.text('Summary Statistics', 20, yPos)
        pdf.setFontSize(10)
        yPos += 10
        pdf.text(`Total Appointments: ${summaryStats.total_appointments}`, 20, yPos)
        yPos += 7
        pdf.text(`Total Hours: ${Number(summaryStats.total_hours || 0).toFixed(1)}`, 20, yPos)
        yPos += 7
        pdf.text(`Active Tutors: ${summaryStats.unique_tutors}`, 20, yPos)
        yPos += 7
        pdf.text(`Unique Courses: ${summaryStats.unique_courses}`, 20, yPos)
        yPos += 7
        pdf.text(`Average Duration: ${Number(summaryStats.average_duration || 0).toFixed(1)} hours`, 20, yPos)
        yPos += 15
      }
      
      // Add chart data as table
      if (chartData) {
        pdf.setFontSize(14)
        pdf.text('Chart Data', 20, yPos)
        pdf.setFontSize(10)
        yPos += 10
        
        // Table headers
        pdf.text('Label', 20, yPos)
        pdf.text('Value', 100, yPos)
        yPos += 7
        
        // Table rows
        chartData.labels.forEach((rawLabel, index) => {
          if (yPos > pageHeight - 20) {
            pdf.addPage()
            yPos = 20
          }
          const label = String(rawLabel ?? '')
          const value = chartData.datasets[0]?.data[index] || 0
          pdf.text(label.length > 40 ? label.substring(0, 40) + '...' : label, 20, yPos)
          pdf.text(value.toString(), 100, yPos)
          yPos += 7
        })
      }
      
      // Add chart image if available
      if (chartContainerRef.current) {
        try {
          const html2canvasModule = await import('html2canvas')
          const html2canvas = (html2canvasModule as any).default || html2canvasModule
          if (html2canvas) {
            const canvas = await html2canvas(chartContainerRef.current, {
              backgroundColor: '#ffffff',
              scale: 2
            })
            const imgData = canvas.toDataURL('image/png')
            
            // Add new page for chart
            pdf.addPage()
            const imgWidth = pageWidth - 40
            const imgHeight = (canvas.height * imgWidth) / canvas.width
            
            if (imgHeight > pageHeight - 40) {
              pdf.addImage(imgData, 'PNG', 20, 20, imgWidth, pageHeight - 40)
            } else {
              pdf.addImage(imgData, 'PNG', 20, 20, imgWidth, imgHeight)
            }
          }
        } catch {
          // The PDF is still useful without the chart image
        }
      }
      
      pdf.save(`analytics_report_${localDate(new Date())}.pdf`)
    } catch {
      alert('Failed to export PDF. Please try again.')
    } finally {
      setExporting(null)
    }
  }

  const exportChartImage = async () => {
    setExporting('image')
    try {
      if (!chartContainerRef.current) {
        throw new Error('Chart container not found')
      }
      
      const html2canvasModule = await import('html2canvas')
      const html2canvas = (html2canvasModule as any).default || html2canvasModule
      const canvas = await html2canvas(chartContainerRef.current, {
        backgroundColor: '#ffffff',
        scale: 2
      })
      
      const url = canvas.toDataURL('image/png')
      const a = document.createElement('a')
      a.href = url
      a.download = `chart_${selectedChart}_${localDate(new Date())}.png`
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
    } catch {
      alert('Failed to export the chart image. Please try again.')
    } finally {
      setExporting(null)
    }
  }

  // Transform data for Recharts
  const getRechartsData = () => {
    if (!chartData) return []
    
    return (chartData.labels || []).map((rawLabel, index) => {
      const label = String(rawLabel ?? '')
      const value = Number(chartData.datasets?.[0]?.data?.[index])
      return {
        name: label.length > 20 ? label.substring(0, 20) + '...' : label,
        value: Number.isFinite(value) ? value : 0,
        fullName: label
      }
    })
  }

  const rechartsData = getRechartsData()

  // Get course popularity data sorted by value
  const getCoursePopularityData = () => {
    if (!chartData || selectedChart !== 'course_popularity') return []
    
    const total = chartData.summary?.total || 0
    return rechartsData
      .map(item => ({
        ...item,
        percentage: total > 0 ? ((item.value / total) * 100).toFixed(1) : '0.0'
      }))
      .sort((a, b) => b.value - a.value)
  }

  const courseData = getCoursePopularityData()

  // Clear all filters
  const clearFilters = () => {
    setDateRange("all")
    setCustomStartDate("")
    setCustomEndDate("")
    setSelectedTutors([])
    setSelectedCourses([])
    setSelectedStatuses([])
    setIsOnline(null)
    setIsWalkIn(null)
    setStartTime("")
    setEndTime("")
    setMinDuration("")
    setMaxDuration("")
    setSelectedDaysOfWeek([])
    setSelectedInstructors([])
    setIsRepeating(null)
  }

  // Count active filters
  const activeFiltersCount = () => {
    let count = 0
    if (dateRange !== 'all') count++
    if (selectedTutors.length > 0) count++
    if (selectedCourses.length > 0) count++
    if (selectedStatuses.length > 0) count++
    if (isOnline !== null) count++
    if (isWalkIn !== null) count++
    if (startTime) count++
    if (endTime) count++
    if (minDuration) count++
    if (maxDuration) count++
    if (selectedDaysOfWeek.length > 0) count++
    if (selectedInstructors.length > 0) count++
    if (isRepeating !== null) count++
    return count
  }

  const isHorizontalBarChart = ['appointments_per_tutor', 'hours_per_tutor', 'instructor_analytics'].includes(selectedChart)
    || (selectedChart === 'course_popularity' && courseViewType === 'bar')
  const isPieChart = ['appointments_by_status', 'online_vs_inperson', 'walk_in_analytics', 'missed_noshow_analytics'].includes(selectedChart)
    || (selectedChart === 'course_popularity' && courseViewType === 'pie')
  const valueLabel = selectedChart === 'hours_per_tutor' ? 'Hours' : 'Appointments'

  /** Hourly chart: trim the empty hours before the first and after the last appointment */
  const hourlyData = (() => {
    if (selectedChart !== 'hourly_appointments_dist') return rechartsData
    const first = rechartsData.findIndex(d => d.value > 0)
    if (first === -1) return rechartsData
    let last = rechartsData.length - 1
    while (last > first && rechartsData[last].value === 0) last--
    return rechartsData.slice(first, last + 1)
  })()

  const renderRegularChart = () => {
    const allZero = rechartsData.every(d => d.value === 0)
    if (rechartsData.length === 0 || allZero) {
      return (
        <EmptyState
          title="No appointments match these filters"
          message="Try a wider date range or clear some filters."
        />
      )
    }

    if (selectedChart === 'course_popularity' && courseViewType === 'table') {
      const maxValue = courseData[0]?.value || 1
      return (
        <div className="space-y-3">
          <div className="max-h-[480px] overflow-auto rounded-md border">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-muted">
                <tr>
                  <th className="p-3 text-left font-medium text-muted-foreground">Rank</th>
                  <th className="p-3 text-left font-medium text-muted-foreground">Course</th>
                  <th className="p-3 text-right font-medium text-muted-foreground">Appointments</th>
                  <th className="p-3 text-right font-medium text-muted-foreground">Share</th>
                  <th className="w-32 p-3"><span className="sr-only">Relative size</span></th>
                </tr>
              </thead>
              <tbody>
                {courseData.map((course, index) => (
                  <tr key={course.fullName} className="border-t">
                    <td className="p-3 tabular-nums text-muted-foreground">{index + 1}</td>
                    <td className="p-3 font-medium">{course.fullName}</td>
                    <td className="p-3 text-right font-semibold tabular-nums">{course.value}</td>
                    <td className="p-3 text-right tabular-nums text-muted-foreground">{course.percentage}%</td>
                    <td className="p-3">
                      <div className="h-2 overflow-hidden rounded-full bg-muted">
                        <div className="h-full rounded-full bg-primary" style={{ width: `${(course.value / maxValue) * 100}%` }} />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-center text-sm text-muted-foreground">
            {chartData?.summary?.total || 0} appointments across {courseData.length} courses
          </p>
        </div>
      )
    }

    if (isPieChart) {
      const pieData = selectedChart === 'course_popularity' ? courseData : rechartsData.filter(d => d.value > 0)
      const pieTotal = pieData.reduce((sum, d) => sum + d.value, 0)
      return (
        <div className="h-[340px]">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={pieData}
                cx="50%"
                cy="45%"
                outerRadius={110}
                innerRadius={selectedChart === 'course_popularity' ? 0 : 55}
                dataKey="value"
                nameKey="fullName"
                stroke="#ffffff"
                strokeWidth={2}
                isAnimationActive={false}
              >
                {pieData.map((entry, index) => (
                  <Cell key={entry.fullName} fill={seriesColor(index)} />
                ))}
              </Pie>
              <Tooltip
                contentStyle={TOOLTIP_STYLE}
                formatter={(value: any, _name: any, props: any) => {
                  const share = pieTotal > 0 ? ((Number(value) / pieTotal) * 100).toFixed(1) : '0.0'
                  return [`${value} (${share}%)`, props?.payload?.fullName]
                }}
              />
              <Legend
                wrapperStyle={{ fontSize: 12, color: AXIS_COLOR }}
                formatter={(value: any) => String(value).length > 28 ? `${String(value).slice(0, 28)}...` : value}
              />
            </PieChart>
          </ResponsiveContainer>
        </div>
      )
    }

    if (isHorizontalBarChart) {
      const barData = selectedChart === 'course_popularity' ? courseData : rechartsData
      const height = Math.max(300, barData.length * 28 + 40)
      return (
        <div className="max-h-[560px] overflow-y-auto">
          <div style={{ height }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={barData} layout="vertical" margin={{ left: 8, right: 16 }}>
                <CartesianGrid stroke={GRID_COLOR} horizontal={false} />
                <XAxis type="number" allowDecimals={selectedChart === 'hours_per_tutor'} tick={AXIS_TICK} stroke={GRID_COLOR} />
                <YAxis dataKey="name" type="category" width={160} tick={AXIS_TICK} stroke={GRID_COLOR} interval={0} />
                <Tooltip
                  contentStyle={TOOLTIP_STYLE}
                  cursor={{ fill: '#fbf4f5' }}
                  formatter={(value: any) => [value, valueLabel]}
                  labelFormatter={(label: any, payload: any) => payload?.[0]?.payload?.fullName ?? label}
                />
                <Bar dataKey="value" name={valueLabel} fill={PRIMARY} radius={[0, 3, 3, 0]} maxBarSize={22} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )
    }

    if (selectedChart === 'daily_appointments' || selectedChart === 'monthly_trends') {
      return (
        <div className="h-[340px]">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={rechartsData} margin={{ left: 0, right: 16, top: 8 }}>
              <CartesianGrid stroke={GRID_COLOR} vertical={false} />
              <XAxis dataKey="name" tick={AXIS_TICK} stroke={GRID_COLOR} angle={-35} textAnchor="end" height={70} minTickGap={8} />
              <YAxis allowDecimals={false} tick={AXIS_TICK} stroke={GRID_COLOR} />
              <Tooltip contentStyle={TOOLTIP_STYLE} formatter={(value: any) => [value, 'Appointments']} />
              <Line
                type="monotone"
                dataKey="value"
                name="Appointments"
                stroke={PRIMARY}
                strokeWidth={2}
                dot={rechartsData.length <= 40 ? { r: 3, fill: PRIMARY } : false}
                isAnimationActive={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )
    }

    // Vertical bars: day of week, hourly distribution
    const barData = selectedChart === 'hourly_appointments_dist' ? hourlyData : rechartsData
    const angled = barData.length > 8
    return (
      <div className="h-[340px]">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={barData} margin={{ left: 0, right: 16, top: 8 }}>
            <CartesianGrid stroke={GRID_COLOR} vertical={false} />
            <XAxis dataKey="name" tick={AXIS_TICK} stroke={GRID_COLOR} interval={0} angle={angled ? -35 : 0} textAnchor={angled ? 'end' : 'middle'} height={angled ? 60 : 30} />
            <YAxis allowDecimals={false} tick={AXIS_TICK} stroke={GRID_COLOR} />
            <Tooltip contentStyle={TOOLTIP_STYLE} cursor={{ fill: '#fbf4f5' }} formatter={(value: any) => [value, valueLabel]} />
            <Bar dataKey="value" name={valueLabel} fill={PRIMARY} radius={[3, 3, 0, 0]} maxBarSize={48} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    )
  }

  const renderHeatmap = () => {
    const columns: (string | number)[] = heatmapData?.columns
      ?? (heatmapData?.type === 'day_hour' ? Array.from({ length: 24 }, (_, i) => i)
        : heatmapData?.type === 'tutor_day' ? ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
        : ['8:00-10:00', '10:00-12:00', '12:00-14:00', '14:00-16:00', '16:00-18:00', '18:00-20:00', '20:00-22:00'])
    const rows: any[] = Array.isArray(heatmapData?.data) ? heatmapData.data : []
    const max = Number(heatmapData?.max_value) || 0
    if (rows.length === 0 || max <= 0) {
      return (
        <EmptyState
          title="No appointments to map"
          message="Try a wider date range or clear some filters."
        />
      )
    }
    const rowKey = heatmapData.type === 'day_hour' ? 'day' : heatmapData.type === 'tutor_day' ? 'tutor' : 'course'
    const columnLabel = (col: string | number) =>
      typeof col === 'number' ? `${col}` : heatmapData.type === 'tutor_day' ? String(col).slice(0, 3) : String(col)
    return (
      <div className="space-y-3">
        <div className="max-h-[520px] overflow-auto rounded-md border">
          <table className="w-full border-collapse text-xs">
            <thead className="sticky top-0 bg-background">
              <tr>
                <th className="border-b p-2 text-left font-medium text-muted-foreground">
                  {rowKey === 'day' ? 'Day' : rowKey === 'tutor' ? 'Tutor' : 'Course'}
                </th>
                {columns.map(col => (
                  <th key={col} className="border-b p-2 text-center font-medium text-muted-foreground">
                    {columnLabel(col)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, idx) => (
                <tr key={`${row[rowKey]}-${idx}`}>
                  <td className="whitespace-nowrap border-b p-2 font-medium">{row[rowKey]}</td>
                  {columns.map(col => {
                    const value = Number(row[col]) || 0
                    return (
                      <td
                        key={col}
                        className="border border-white p-2 text-center tabular-nums"
                        style={heatColor(value, max)}
                        title={`${row[rowKey]}, ${col}: ${value}`}
                      >
                        {value || ''}
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="flex items-center justify-end gap-2 text-xs text-muted-foreground">
          <span>0</span>
          <div className="flex">
            {HEAT_SCALE.map(color => (
              <span key={color} className="h-3 w-5" style={{ backgroundColor: color }} />
            ))}
          </div>
          <span>{max}</span>
          {heatmapData.type === 'day_hour' && <span>(columns are start hour, 24h)</span>}
        </div>
      </div>
    )
  }

  const renderComparison = () => {
    if (!comparisonData) return null
    if (selectedChart === 'time_period_comparison') {
      const c = comparisonData.comparison ?? {}
      const pctChange: number | null = c.appointment_change_percentage ?? null
      const diff: number = c.appointment_difference ?? 0
      const changeColor = pctChange === null || pctChange === 0 ? 'text-foreground' : pctChange > 0 ? 'text-brand-700' : 'text-destructive'
      const hasRange = Boolean(getDateRange().start_date || getDateRange().end_date)
      const periods: [string, any][] = [
        ['Previous period', comparisonData.period1],
        [hasRange ? 'Selected period' : 'Latest week with appointments', comparisonData.period2],
      ]
      return (
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            {periods.map(([label, period]) => (
              <div key={label} className="rounded-md border p-4">
                <p className="text-sm font-medium">{label}</p>
                <p className="text-xs text-muted-foreground">{period?.start} to {period?.end}</p>
                <p className="mt-3 text-2xl font-semibold tabular-nums">{period?.stats?.total_appointments ?? 0}</p>
                <p className="text-xs text-muted-foreground">
                  appointments · {period?.stats?.total_hours ?? 0} hours · {period?.stats?.unique_tutors ?? 0} tutors
                </p>
              </div>
            ))}
          </div>
          <div className="rounded-md bg-muted p-4">
            <p className="text-sm font-medium">Change</p>
            <p className={`text-2xl font-semibold tabular-nums ${changeColor}`}>
              {pctChange === null ? 'n/a' : `${pctChange > 0 ? '+' : ''}${pctChange}%`}
            </p>
            <p className="text-sm text-muted-foreground">
              {diff > 0 ? '+' : ''}{diff} appointments
              {pctChange === null && ' (no appointments in the previous period)'}
            </p>
          </div>
        </div>
      )
    }

    const rows = (comparisonData.comparisons ?? []).map((comp: any) => ({
      name: comp.tutor_name || (comp.course_code ? `${comp.course_code} ${comp.course_name}` : comp.course_name),
      appointments: comp.stats?.total_appointments ?? 0,
      hours: comp.stats?.total_hours ?? 0,
    }))
    if (rows.length === 0 || rows.every((r: any) => r.appointments === 0)) {
      return (
        <EmptyState
          title="No appointments for this selection"
          message={`None of the selected ${selectedChart === 'tutor_comparison' ? 'tutors' : 'courses'} have appointments in this date range.`}
        />
      )
    }
    return (
      <div className="h-[360px]">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows} margin={{ left: 0, right: 16, top: 8 }}>
            <CartesianGrid stroke={GRID_COLOR} vertical={false} />
            <XAxis dataKey="name" tick={AXIS_TICK} stroke={GRID_COLOR} interval={0} angle={-30} textAnchor="end" height={80} />
            <YAxis tick={AXIS_TICK} stroke={GRID_COLOR} />
            <Tooltip contentStyle={TOOLTIP_STYLE} cursor={{ fill: '#fbf4f5' }} />
            <Legend wrapperStyle={{ fontSize: 12, color: AXIS_COLOR }} />
            <Bar dataKey="appointments" name="Appointments" fill={COLORS[0]} radius={[3, 3, 0, 0]} maxBarSize={40} />
            <Bar dataKey="hours" name="Hours" fill={COLORS[2]} radius={[3, 3, 0, 0]} maxBarSize={40} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    )
  }

  const renderPrediction = () => {
    if (!phase3Data) return null
    const w = phase3Data.window
    const windowNote = w
      ? [
          `Based on appointments from ${w.start_date} to ${w.end_date}.`,
          w.latest_data_fallback
            ? `Nothing was booked in the last 30 days, so this uses the 30 days up to the most recent appointment.`
            : null,
          (selectedChart === 'extended_forecast' || selectedChart === 'capacity_planning') && w.days_since_history > 7
            ? `That history ended ${w.days_since_history} days ago, so the forecast repeats its weekly pattern without projecting a trend.`
            : null,
        ].filter(Boolean).join(' ')
      : null
    const noHistory = (
      <EmptyState
        title="Not enough history"
        message="There are no appointments in the selected window. Choose a date range that includes appointments."
      />
    )

    if (selectedChart === 'extended_forecast') {
      const forecast = phase3Data.forecast
      if (!forecast || !forecast.daily_predictions?.length) return noHistory
      return (
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-md border p-4">
              <p className="text-xs text-muted-foreground">Total predicted</p>
              <p className="text-2xl font-semibold tabular-nums text-primary">{forecast.total_predicted}</p>
            </div>
            <div className="rounded-md border p-4">
              <p className="text-xs text-muted-foreground">Average per day</p>
              <p className="text-2xl font-semibold tabular-nums">{forecast.average_daily}</p>
            </div>
            <div className="rounded-md border p-4">
              <p className="text-xs text-muted-foreground">Trend</p>
              <p className="text-2xl font-semibold capitalize">{forecast.trend_applied === false ? 'Not projected' : forecast.trend}</p>
            </div>
          </div>
          <div className="h-[300px]">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={forecast.daily_predictions} margin={{ left: 0, right: 16, top: 8 }}>
                <CartesianGrid stroke={GRID_COLOR} vertical={false} />
                <XAxis dataKey="date" tick={AXIS_TICK} stroke={GRID_COLOR} angle={-35} textAnchor="end" height={70} minTickGap={8} />
                <YAxis allowDecimals={false} tick={AXIS_TICK} stroke={GRID_COLOR} />
                <Tooltip contentStyle={TOOLTIP_STYLE} formatter={(value: any) => [value, 'Predicted appointments']} />
                <Line type="monotone" dataKey="predicted" stroke={PRIMARY} strokeWidth={2} dot={false} isAnimationActive={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
          {windowNote && <p className="text-xs text-muted-foreground">{windowNote}</p>}
        </div>
      )
    }

    if (selectedChart === 'course_demand' || selectedChart === 'tutor_workload') {
      const isCourse = selectedChart === 'course_demand'
      const rows: any[] = phase3Data.predictions ?? []
      if (rows.length === 0) return noHistory
      const height = Math.max(300, rows.length * 28 + 40)
      return (
        <div className="space-y-2">
          <div className="max-h-[560px] overflow-y-auto">
            <div style={{ height }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={rows} layout="vertical" margin={{ left: 8, right: 16 }}>
                  <CartesianGrid stroke={GRID_COLOR} horizontal={false} />
                  <XAxis type="number" allowDecimals={false} tick={AXIS_TICK} stroke={GRID_COLOR} />
                  <YAxis dataKey={isCourse ? 'course_name' : 'tutor_name'} type="category" width={180} tick={AXIS_TICK} stroke={GRID_COLOR} interval={0} />
                  <Tooltip
                    contentStyle={TOOLTIP_STYLE}
                    cursor={{ fill: '#fbf4f5' }}
                    formatter={(value: any) => [value, isCourse ? 'Predicted appointments (next period)' : 'Predicted appointments (next week)']}
                  />
                  <Bar dataKey="predicted_appointments" fill={PRIMARY} radius={[0, 3, 3, 0]} maxBarSize={22} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
          {windowNote && <p className="text-xs text-muted-foreground">{windowNote}</p>}
        </div>
      )
    }

    if (selectedChart === 'peak_hours_enhanced') {
      const hours: any[] = phase3Data.peak_hours ?? []
      const first = hours.findIndex(h => h.predicted_count > 0)
      if (first === -1) return noHistory
      let last = hours.length - 1
      while (last > first && hours[last].predicted_count === 0) last--
      const data = hours.slice(first, last + 1).map(h => ({
        ...h,
        label: `${h.hour % 12 === 0 ? 12 : h.hour % 12}${h.hour < 12 ? 'am' : 'pm'}`,
      }))
      return (
        <div className="space-y-2">
          <div className="h-[320px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data} margin={{ left: 0, right: 16, top: 8 }}>
                <CartesianGrid stroke={GRID_COLOR} vertical={false} />
                <XAxis dataKey="label" tick={AXIS_TICK} stroke={GRID_COLOR} interval={0} />
                <YAxis allowDecimals={false} tick={AXIS_TICK} stroke={GRID_COLOR} />
                <Tooltip
                  contentStyle={TOOLTIP_STYLE}
                  cursor={{ fill: '#fbf4f5' }}
                  formatter={(value: any, _n: any, props: any) => [value, props?.payload?.is_peak ? 'Appointments (peak hour)' : 'Appointments']}
                />
                <Bar dataKey="predicted_count" radius={[3, 3, 0, 0]} maxBarSize={40}>
                  {data.map(entry => (
                    <Cell key={entry.hour} fill={entry.is_peak ? COLORS[0] : COLORS[3]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
            <span className="flex items-center gap-1"><span className="h-3 w-3 rounded-sm" style={{ backgroundColor: COLORS[0] }} /> Peak hour (20%+ above average)</span>
            <span className="flex items-center gap-1"><span className="h-3 w-3 rounded-sm" style={{ backgroundColor: COLORS[3] }} /> Other hours</span>
          </div>
          {windowNote && <p className="text-xs text-muted-foreground">{windowNote}</p>}
        </div>
      )
    }

    // capacity_planning
    const recs: any[] = phase3Data.recommendations ?? []
    if (recs.length === 0) return noHistory
    return (
      <div className="space-y-3">
        <p className="text-sm text-muted-foreground">
          Compares the forecast with the tutors on the weekly availability schedule for each day, at the average
          appointment length in the history ({phase3Data.avg_appointment_hours ?? 1} h).
        </p>
        <div className="max-h-[480px] space-y-2 overflow-y-auto">
          {recs.map(rec => (
            <div key={rec.date} className="rounded-md border p-4">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="font-medium">{rec.date}</p>
                  <p className="text-sm text-muted-foreground">{rec.reason}</p>
                </div>
                <span className={`shrink-0 rounded px-2 py-0.5 text-xs font-medium ${
                  rec.recommendation === 'increase' ? 'bg-brand-100 text-brand-800' :
                  rec.recommendation === 'decrease' ? 'bg-stone-100 text-stone-700' :
                  'bg-muted text-muted-foreground'
                }`}>
                  {rec.recommendation === 'increase' ? 'Add tutors' : rec.recommendation === 'decrease' ? 'Reduce tutors' : 'Maintain'}
                </span>
              </div>
              <div className="mt-3 grid grid-cols-3 gap-4 text-sm">
                <div>
                  <p className="text-xs text-muted-foreground">Predicted</p>
                  <p className="font-medium tabular-nums">{rec.predicted_appointments}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Tutors needed / scheduled</p>
                  <p className="font-medium tabular-nums">{rec.recommended_tutors} / {rec.scheduled_tutors}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Utilization</p>
                  <p className="font-medium tabular-nums">{rec.utilization_rate === null ? 'No one scheduled' : `${rec.utilization_rate}%`}</p>
                </div>
              </div>
            </div>
          ))}
        </div>
        {windowNote && <p className="text-xs text-muted-foreground">{windowNote}</p>}
      </div>
    )
  }

  const renderVisualization = () => {
    if (loading) {
      return (
        <div className="flex h-[300px] items-center justify-center">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" aria-label="Loading" />
        </div>
      )
    }
    if (error) {
      return (
        <div className="flex h-[300px] items-center justify-center">
          <div className="space-y-2 text-center">
            <AlertCircle className="mx-auto h-8 w-8 text-destructive" aria-hidden="true" />
            <p className="max-w-sm text-sm font-medium text-destructive">{error}</p>
            <Button onClick={refreshAll} variant="outline" size="sm" className="mt-2">
              Retry
            </Button>
          </div>
        </div>
      )
    }
    if (HEATMAP_CHARTS.includes(selectedChart)) return heatmapData ? renderHeatmap() : null
    if (COMPARISON_CHARTS.includes(selectedChart)) return renderComparison()
    if (PHASE3_ML_CHARTS.includes(selectedChart)) return renderPrediction()
    if (INSIGHT_CHARTS.includes(selectedChart)) {
      if (!insightData) return null
      if (selectedChart === 'utilization') return <UtilizationView data={insightData} />
      if (selectedChart === 'students') return <StudentsView data={insightData} />
      if (selectedChart === 'tutor_activity') return <TutorActivityView data={insightData} />
      if (selectedChart === 'topics') return <TopicsView data={insightData} />
      return <CourseCoverageView data={insightData} />
    }
    return renderRegularChart()
  }

  return (
    <div className="container mx-auto p-6 space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Analytics &amp; Charts</h1>
          <p className="text-muted-foreground">View analytics and data visualizations</p>
        </div>
        <div className="flex gap-2">
          <Button 
            onClick={() => setFiltersOpen(!filtersOpen)} 
            variant="outline"
            className="flex items-center gap-2"
          >
            <Filter className="h-4 w-4" />
            Filters
            {activeFiltersCount() > 0 && (
              <span className="ml-1 px-2 py-0.5 text-xs bg-primary text-primary-foreground rounded-full">
                {activeFiltersCount()}
              </span>
            )}
          </Button>
        </div>
      </div>

      {/* Filters Panel */}
      {filtersOpen && (
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <div>
                <CardTitle>Filters</CardTitle>
                <CardDescription>Filter analytics data by various criteria</CardDescription>
              </div>
              <div className="flex gap-2">
                <Button onClick={clearFilters} variant="ghost" size="sm">
                  Clear All
                </Button>
                <Button onClick={() => setFiltersOpen(false)} variant="ghost" size="sm">
                  <X className="h-4 w-4" />
                </Button>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
              {/* Date Range */}
              <div className="space-y-2">
                <Label htmlFor="date-range" className="text-sm font-medium">Date Range</Label>
                <select 
                  id="date-range"
                  value={dateRange} 
                  onChange={(e) => setDateRange(e.target.value)}
                  className="h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                >
                  <option value="all">All Time</option>
                  <option value="week">Last 7 Days</option>
                  <option value="month">Last 30 Days</option>
                  <option value="year">Last 12 Months</option>
                  <option value="custom">Custom Range</option>
                </select>
                {dateRange === 'custom' && (
                  <div className="flex gap-2 mt-2">
                    <Input
                      type="date"
                      value={customStartDate}
                      max={customEndDate || undefined}
                      onChange={(e) => setCustomStartDate(e.target.value)}
                      aria-label="Start date"
                      className="flex-1"
                    />
                    <Input
                      type="date"
                      value={customEndDate}
                      min={customStartDate || undefined}
                      onChange={(e) => setCustomEndDate(e.target.value)}
                      aria-label="End date"
                      className="flex-1"
                    />
                  </div>
                )}
              </div>

              {/* Tutors */}
              <div className="space-y-2">
                <Label className="text-sm font-medium">
                  Tutors {selectedTutors.length > 0 && <span className="text-muted-foreground">({selectedTutors.length})</span>}
                </Label>
                <div className="border rounded-md bg-background">
                  <div className="p-2 border-b">
                    <div className="relative">
                      <Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
                      <Input
                        type="text"
                        placeholder="Search tutors..."
                        value={tutorSearch}
                        onChange={(e) => setTutorSearch(e.target.value)}
                        className="pl-8 h-8 text-sm"
                      />
                    </div>
                  </div>
                  <div className="max-h-40 overflow-y-auto p-2 space-y-1">
                    {tutors
                      .filter(tutor => tutor.tutor_name.toLowerCase().includes(tutorSearch.toLowerCase()))
                      .map(tutor => {
                        const isSelected = selectedTutors.includes(tutor.tutor_id)
                        return (
                          <label
                            key={tutor.tutor_id}
                            className="flex items-center space-x-2 p-2 rounded hover:bg-muted cursor-pointer"
                          >
                            <Checkbox
                              checked={isSelected}
                              onCheckedChange={(checked) => {
                                if (checked) {
                                  setSelectedTutors([...selectedTutors, tutor.tutor_id])
                                } else {
                                  setSelectedTutors(selectedTutors.filter(id => id !== tutor.tutor_id))
                                }
                              }}
                            />
                            <span className="text-sm flex-1">{tutor.tutor_name}</span>
                          </label>
                        )
                      })}
                    {tutors.filter(tutor => tutor.tutor_name.toLowerCase().includes(tutorSearch.toLowerCase())).length === 0 && (
                      <p className="text-xs text-muted-foreground text-center py-2">No tutors found</p>
                    )}
                  </div>
                </div>
              </div>

              {/* Courses */}
              <div className="space-y-2">
                <Label className="text-sm font-medium">
                  Courses {selectedCourses.length > 0 && <span className="text-muted-foreground">({selectedCourses.length})</span>}
                </Label>
                <div className="border rounded-md bg-background">
                  <div className="p-2 border-b">
                    <div className="relative">
                      <Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
                      <Input
                        type="text"
                        placeholder="Search courses..."
                        value={courseSearch}
                        onChange={(e) => setCourseSearch(e.target.value)}
                        className="pl-8 h-8 text-sm"
                      />
                    </div>
                  </div>
                  <div className="max-h-40 overflow-y-auto p-2 space-y-1">
                    {courses
                      .filter(course => {
                        const searchTerm = courseSearch.toLowerCase()
                        const name = course.course_name.toLowerCase()
                        const code = (course.course_code || '').toLowerCase()
                        return name.includes(searchTerm) || code.includes(searchTerm)
                      })
                      .map(course => {
                        const isSelected = selectedCourses.includes(course.course_id)
                        return (
                          <label
                            key={course.course_id}
                            className="flex items-center space-x-2 p-2 rounded hover:bg-muted cursor-pointer"
                          >
                            <Checkbox
                              checked={isSelected}
                              onCheckedChange={(checked) => {
                                if (checked) {
                                  setSelectedCourses([...selectedCourses, course.course_id])
                                } else {
                                  setSelectedCourses(selectedCourses.filter(id => id !== course.course_id))
                                }
                              }}
                            />
                            <span className="text-sm flex-1">
                              {course.course_code ? `${course.course_code} - ` : ''}{course.course_name}
                            </span>
                          </label>
                        )
                      })}
                    {courses.filter(course => {
                      const searchTerm = courseSearch.toLowerCase()
                      const name = course.course_name.toLowerCase()
                      const code = (course.course_code || '').toLowerCase()
                      return name.includes(searchTerm) || code.includes(searchTerm)
                    }).length === 0 && (
                      <p className="text-xs text-muted-foreground text-center py-2">No courses found</p>
                    )}
                  </div>
                </div>
              </div>

              {/* Status */}
              <div className="space-y-2">
                <Label className="text-sm font-medium">
                  Status {selectedStatuses.length > 0 && <span className="text-muted-foreground">({selectedStatuses.length})</span>}
                </Label>
                {statusOptions.length > 0 ? (
                  <div className="border rounded-md bg-background">
                    <div className="p-2 border-b">
                      <div className="relative">
                        <Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
                        <Input
                          type="text"
                          placeholder="Search statuses..."
                          value={statusSearch}
                          onChange={(e) => setStatusSearch(e.target.value)}
                          className="pl-8 h-8 text-sm"
                        />
                      </div>
                    </div>
                    <div className="max-h-40 overflow-y-auto p-2 space-y-1">
                      {statusOptions
                        .filter(status => status.label.toLowerCase().includes(statusSearch.toLowerCase()))
                        .map(status => {
                          const isSelected = selectedStatuses.includes(status.value)
                          return (
                            <label
                              key={status.value}
                              className="flex items-center space-x-2 p-2 rounded hover:bg-muted cursor-pointer"
                            >
                              <Checkbox
                                checked={isSelected}
                                onCheckedChange={(checked) => {
                                  if (checked) {
                                    setSelectedStatuses([...selectedStatuses, status.value])
                                  } else {
                                    setSelectedStatuses(selectedStatuses.filter(val => val !== status.value))
                                  }
                                }}
                              />
                              <span className="text-sm flex-1">{status.label}</span>
                            </label>
                          )
                        })}
                      {statusOptions.filter(status => status.label.toLowerCase().includes(statusSearch.toLowerCase())).length === 0 && (
                        <p className="text-xs text-muted-foreground text-center py-2">No statuses found</p>
                      )}
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground">{optionsLoading ? 'Loading statuses...' : 'No statuses available'}</p>
                )}
              </div>

              {/* Online/In-Person */}
              <div className="space-y-2">
                <Label htmlFor="appointment-type" className="text-sm font-medium">Appointment Type</Label>
                <select 
                  id="appointment-type"
                  value={isOnline === null ? '' : isOnline.toString()}
                  onChange={(e) => setIsOnline(e.target.value === '' ? null : e.target.value === 'true')}
                  className="h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                >
                  <option value="">All</option>
                  <option value="true">Online Only</option>
                  <option value="false">In-Person Only</option>
                </select>
              </div>

              {/* Walk-In */}
              <div className="space-y-2">
                <Label htmlFor="walk-in" className="text-sm font-medium">Walk-In</Label>
                <select 
                  id="walk-in"
                  value={isWalkIn === null ? '' : isWalkIn.toString()}
                  onChange={(e) => setIsWalkIn(e.target.value === '' ? null : e.target.value === 'true')}
                  className="h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                >
                  <option value="">All</option>
                  <option value="true">Walk-In Only</option>
                  <option value="false">Scheduled Only</option>
                </select>
              </div>

              {/* Time Range */}
              <div className="space-y-2">
                <Label className="text-sm font-medium">Time Range</Label>
                <div className="flex gap-2">
                  <div className="flex-1 space-y-1">
                    <Label htmlFor="start-time" className="text-xs text-muted-foreground">Start Time</Label>
                    <Input
                      id="start-time"
                      type="time"
                      value={startTime}
                      onChange={(e) => setStartTime(e.target.value)}
                      placeholder="00:00"
                      className="h-10"
                    />
                  </div>
                  <div className="flex-1 space-y-1">
                    <Label htmlFor="end-time" className="text-xs text-muted-foreground">End Time</Label>
                    <Input
                      id="end-time"
                      type="time"
                      value={endTime}
                      onChange={(e) => setEndTime(e.target.value)}
                      placeholder="23:59"
                      className="h-10"
                    />
                  </div>
                </div>
                {(startTime || endTime) && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setStartTime("")
                      setEndTime("")
                    }}
                    className="h-6 text-xs"
                  >
                    Clear time
                  </Button>
                )}
              </div>

              {/* Duration Range */}
              <div className="space-y-2">
                <Label className="text-sm font-medium">Duration Range (hours)</Label>
                <div className="flex gap-2">
                  <div className="flex-1 space-y-1">
                    <Label htmlFor="min-duration" className="text-xs text-muted-foreground">Min</Label>
                    <Input
                      id="min-duration"
                      type="number"
                      step="0.5"
                      min="0"
                      value={minDuration}
                      onChange={(e) => setMinDuration(e.target.value)}
                      placeholder="0.5"
                      className="h-10"
                    />
                  </div>
                  <div className="flex-1 space-y-1">
                    <Label htmlFor="max-duration" className="text-xs text-muted-foreground">Max</Label>
                    <Input
                      id="max-duration"
                      type="number"
                      step="0.5"
                      min="0"
                      value={maxDuration}
                      onChange={(e) => setMaxDuration(e.target.value)}
                      placeholder="4.0"
                      className="h-10"
                    />
                  </div>
                </div>
                {(minDuration || maxDuration) && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setMinDuration("")
                      setMaxDuration("")
                    }}
                    className="h-6 text-xs"
                  >
                    Clear duration
                  </Button>
                )}
              </div>

              {/* Day of Week */}
              <div className="space-y-2">
                <Label className="text-sm font-medium">
                  Day of Week {selectedDaysOfWeek.length > 0 && <span className="text-muted-foreground">({selectedDaysOfWeek.length})</span>}
                </Label>
                <div className="border rounded-md bg-background p-2">
                  <div className="grid grid-cols-2 gap-2">
                    {DAYS_OF_WEEK.map(day => {
                      const isSelected = selectedDaysOfWeek.includes(day.value)
                      return (
                        <label
                          key={day.value}
                          className="flex items-center space-x-2 p-2 rounded hover:bg-muted cursor-pointer"
                        >
                          <Checkbox
                            checked={isSelected}
                            onCheckedChange={(checked) => {
                              if (checked) {
                                setSelectedDaysOfWeek([...selectedDaysOfWeek, day.value])
                              } else {
                                setSelectedDaysOfWeek(selectedDaysOfWeek.filter(d => d !== day.value))
                              }
                            }}
                          />
                          <span className="text-sm flex-1">{day.label}</span>
                        </label>
                      )
                    })}
                  </div>
                </div>
              </div>

              {/* Course Instructor */}
              <div className="space-y-2">
                <Label className="text-sm font-medium">
                  Course Instructor {selectedInstructors.length > 0 && <span className="text-muted-foreground">({selectedInstructors.length})</span>}
                </Label>
                {instructorOptions.length > 0 ? (
                  <div className="border rounded-md bg-background">
                    <div className="p-2 border-b">
                      <div className="relative">
                        <Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
                        <Input
                          type="text"
                          placeholder="Search instructors..."
                          value={instructorSearch}
                          onChange={(e) => setInstructorSearch(e.target.value)}
                          className="pl-8 h-8 text-sm"
                        />
                      </div>
                    </div>
                    <div className="max-h-40 overflow-y-auto p-2 space-y-1">
                      {instructorOptions
                        .filter(instructor => instructor.label.toLowerCase().includes(instructorSearch.toLowerCase()))
                        .map(instructor => {
                          const isSelected = selectedInstructors.includes(instructor.value)
                          return (
                            <label
                              key={instructor.value}
                              className="flex items-center space-x-2 p-2 rounded hover:bg-muted cursor-pointer"
                            >
                              <Checkbox
                                checked={isSelected}
                                onCheckedChange={(checked) => {
                                  if (checked) {
                                    setSelectedInstructors([...selectedInstructors, instructor.value])
                                  } else {
                                    setSelectedInstructors(selectedInstructors.filter(val => val !== instructor.value))
                                  }
                                }}
                              />
                              <span className="text-sm flex-1">{instructor.label}</span>
                            </label>
                          )
                        })}
                      {instructorOptions.filter(instructor => instructor.label.toLowerCase().includes(instructorSearch.toLowerCase())).length === 0 && (
                        <p className="text-xs text-muted-foreground text-center py-2">No instructors found</p>
                      )}
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground">{optionsLoading ? 'Loading instructors...' : 'No instructors available'}</p>
                )}
              </div>

              {/* Repeating Appointments */}
              <div className="space-y-2">
                <Label htmlFor="repeating" className="text-sm font-medium">Repeating Appointments</Label>
                <select 
                  id="repeating"
                  value={isRepeating === null ? '' : isRepeating.toString()}
                  onChange={(e) => setIsRepeating(e.target.value === '' ? null : e.target.value === 'true')}
                  className="h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                >
                  <option value="">All</option>
                  <option value="true">Repeating Only</option>
                  <option value="false">One-Time Only</option>
                </select>
              </div>

            </div>
          </CardContent>
        </Card>
      )}

      {/* Controls and Status */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-4">
          <Button
            variant={autoRefresh ? "default" : "outline"}
            size="sm"
            onClick={() => setAutoRefresh(!autoRefresh)}
            aria-pressed={autoRefresh}
          >
            Auto-refresh {autoRefresh ? 'on' : 'off'}
          </Button>
          {lastUpdated && (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Clock className="h-4 w-4" aria-hidden="true" />
              Last updated {lastUpdated.toLocaleTimeString()}
            </div>
          )}
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={refreshAll}
          disabled={loading}
          className="flex items-center gap-2"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          Refresh
        </Button>
      </div>

      {/* Summary Cards (respect the current filters) */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <StatsCard
          title="Total Appointments"
          icon={Calendar}
          loading={!summaryStats}
          value={summaryStats?.total_appointments}
          description={summaryStats?.total_appointments === 0 ? 'No appointments match the filters' : 'Matching the current filters'}
        />
        <StatsCard
          title="Total Hours"
          icon={TrendingUp}
          loading={!summaryStats}
          value={summaryStats?.total_hours}
          description="Scheduled tutoring hours"
        />
        <StatsCard
          title="Active Tutors"
          icon={Users}
          loading={!summaryStats}
          value={summaryStats?.unique_tutors}
          description="Tutors with appointments"
        />
        <StatsCard
          title="Avg. Duration"
          icon={BarChart3}
          loading={!summaryStats}
          value={summaryStats ? `${Number(summaryStats.average_duration || 0).toFixed(1)}h` : null}
          description="Per appointment"
        />
      </div>

      {/* Today's Statistics */}
      {todayStats && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Today</CardTitle>
            <CardDescription>
              {new Date().toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {todayStats.total_appointments === 0 ? (
              <p className="text-sm text-muted-foreground">No appointments scheduled today.</p>
            ) : (
              <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
                {([
                  ['Appointments', todayStats.total_appointments],
                  ['Hours', Number(todayStats.total_hours || 0).toFixed(1)],
                  ['Active tutors', todayStats.unique_tutors],
                  ['Courses', todayStats.unique_courses],
                  ['Avg. duration', `${Number(todayStats.average_duration || 0).toFixed(1)}h`],
                ] as [string, string | number][]).map(([label, value]) => (
                  <div key={label}>
                    <dt className="text-sm text-muted-foreground">{label}</dt>
                    <dd className="text-2xl font-semibold tabular-nums">{value}</dd>
                  </div>
                ))}
              </dl>
            )}
          </CardContent>
        </Card>
      )}

      {/* Chart Selection and Visualization */}
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-1">
          <CardHeader>
            <CardTitle>Chart</CardTitle>
            <CardDescription>Choose what to display</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <select
              value={selectedChart}
              onChange={(e) => setSelectedChart(e.target.value)}
              aria-label="Chart"
              className="h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
            >
              <optgroup label="Tutors">
                <option value="appointments_per_tutor">Appointments per Tutor</option>
                <option value="hours_per_tutor">Hours per Tutor</option>
              </optgroup>
              <optgroup label="Time">
                <option value="daily_appointments">Daily Appointments</option>
                <option value="hourly_appointments_dist">Hourly Distribution</option>
                <option value="day_of_week_analytics">Day of Week</option>
                <option value="monthly_trends">Monthly Trends</option>
              </optgroup>
              <optgroup label="Status and Type">
                <option value="appointments_by_status">Appointments by Status</option>
                <option value="online_vs_inperson">Online vs In-Person</option>
                <option value="walk_in_analytics">Walk-In vs Scheduled</option>
                <option value="missed_noshow_analytics">Missed / No-Show</option>
              </optgroup>
              <optgroup label="Courses and Instructors">
                <option value="course_popularity">Course Popularity</option>
                <option value="instructor_analytics">Appointments per Instructor</option>
              </optgroup>
              <optgroup label="Forecasts">
                <option value="extended_forecast">30-Day Forecast</option>
                <option value="course_demand">Course Demand Prediction</option>
                <option value="capacity_planning">Capacity Planning</option>
                <option value="tutor_workload">Tutor Workload Prediction</option>
                <option value="peak_hours_enhanced">Peak Hours</option>
              </optgroup>
              <optgroup label="Comparisons">
                <option value="time_period_comparison">Period vs Previous Period</option>
                <option value="tutor_comparison">Tutor Comparison</option>
                <option value="course_comparison">Course Comparison</option>
              </optgroup>
              <optgroup label="Staffing and Students">
                <option value="utilization">Booked vs Offered Hours</option>
                <option value="students">Repeat and New Students</option>
                <option value="course_coverage">Course Demand vs Tutor Coverage</option>
                <option value="tutor_activity">Tutor Activity</option>
                <option value="topics">What Students Come In For</option>
              </optgroup>
              <optgroup label="Heatmaps">
                <option value="day_hour_heatmap">Day x Hour</option>
                <option value="tutor_day_heatmap">Tutor x Day</option>
                <option value="course_timeslot_heatmap">Course x Time Slot</option>
              </optgroup>
            </select>

            {(selectedChart === 'tutor_comparison' || selectedChart === 'course_comparison') && (
              <p className="text-xs text-muted-foreground">
                Pick 2 to 20 {selectedChart === 'tutor_comparison' ? 'tutors' : 'courses'} in Filters to compare.
              </p>
            )}
            {PHASE3_ML_CHARTS.includes(selectedChart) && (
              <p className="text-xs text-muted-foreground">
                Forecasts use the selected date range as history (the last 30 days when no range is set). Other filters do not apply.
              </p>
            )}

            {chartData?.summary && !loading && !error && (
              <dl className="space-y-2 border-t pt-4 text-sm">
                <div className="flex justify-between gap-4">
                  <dt className="text-muted-foreground">Total</dt>
                  <dd className="font-medium tabular-nums">{chartData.summary.total ?? '—'}</dd>
                </div>
                {selectedChart === 'course_popularity' && courseData.length > 0 && (
                  <>
                    <div className="flex justify-between gap-4">
                      <dt className="text-muted-foreground">Top course</dt>
                      <dd className="truncate text-right font-medium" title={courseData[0].fullName}>{courseData[0].fullName}</dd>
                    </div>
                    <div className="flex justify-between gap-4">
                      <dt className="text-muted-foreground">Top course share</dt>
                      <dd className="font-medium tabular-nums">{courseData[0].percentage}%</dd>
                    </div>
                  </>
                )}
                {selectedChart === 'online_vs_inperson' && (
                  <>
                    <div className="flex justify-between gap-4">
                      <dt className="text-muted-foreground">Online</dt>
                      <dd className="font-medium tabular-nums">{chartData.summary.online ?? 0} ({chartData.summary.onlinePercent ?? '0.0'}%)</dd>
                    </div>
                    <div className="flex justify-between gap-4">
                      <dt className="text-muted-foreground">In-person</dt>
                      <dd className="font-medium tabular-nums">{chartData.summary.inPerson ?? 0} ({chartData.summary.inPersonPercent ?? '0.0'}%)</dd>
                    </div>
                  </>
                )}
                {selectedChart === 'walk_in_analytics' && (
                  <>
                    <div className="flex justify-between gap-4">
                      <dt className="text-muted-foreground">Walk-in</dt>
                      <dd className="font-medium tabular-nums">{chartData.summary.walkIn ?? 0} ({chartData.summary.walkInPercent ?? '0.0'}%)</dd>
                    </div>
                    <div className="flex justify-between gap-4">
                      <dt className="text-muted-foreground">Scheduled</dt>
                      <dd className="font-medium tabular-nums">{chartData.summary.scheduled ?? 0} ({chartData.summary.scheduledPercent ?? '0.0'}%)</dd>
                    </div>
                  </>
                )}
                {selectedChart === 'missed_noshow_analytics' && (
                  <>
                    <div className="flex justify-between gap-4">
                      <dt className="text-muted-foreground">Missed / no-show</dt>
                      <dd className="font-medium tabular-nums text-destructive">{chartData.summary.missed ?? 0} ({chartData.summary.missedPercent ?? '0.0'}%)</dd>
                    </div>
                    <div className="flex justify-between gap-4">
                      <dt className="text-muted-foreground">Not missed</dt>
                      <dd className="font-medium tabular-nums">{chartData.summary.completed ?? 0} ({chartData.summary.completedPercent ?? '0.0'}%)</dd>
                    </div>
                  </>
                )}
                {!['course_popularity', 'online_vs_inperson', 'walk_in_analytics', 'missed_noshow_analytics'].includes(selectedChart) && (
                  <>
                    <div className="flex justify-between gap-4">
                      <dt className="text-muted-foreground">Average</dt>
                      <dd className="font-medium tabular-nums">{Number.isFinite(chartData.summary.average) ? Number(chartData.summary.average).toFixed(1) : '—'}</dd>
                    </div>
                    <div className="flex justify-between gap-4">
                      <dt className="text-muted-foreground">Min</dt>
                      <dd className="font-medium tabular-nums">{chartData.summary.min ?? '—'}</dd>
                    </div>
                    <div className="flex justify-between gap-4">
                      <dt className="text-muted-foreground">Max</dt>
                      <dd className="font-medium tabular-nums">{chartData.summary.max ?? '—'}</dd>
                    </div>
                  </>
                )}
              </dl>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <CardTitle>{CHART_TITLES[selectedChart] || selectedChart}</CardTitle>
                <CardDescription>
                  {activeFiltersCount() > 0 ? `${activeFiltersCount()} filter${activeFiltersCount() === 1 ? '' : 's'} applied` : 'All appointments'}
                </CardDescription>
              </div>
              <div className="flex items-center gap-2">
                {selectedChart === 'course_popularity' && (
                  <div className="flex gap-1" role="group" aria-label="Course view">
                    {(['bar', 'pie', 'table'] as const).map(view => (
                      <Button
                        key={view}
                        variant={courseViewType === view ? 'default' : 'outline'}
                        size="sm"
                        onClick={() => setCourseViewType(view)}
                        className="capitalize"
                      >
                        {view}
                      </Button>
                    ))}
                  </div>
                )}
                <div className="flex gap-1">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={exportCSV}
                    disabled={exporting !== null || loading}
                    title="Export the filtered appointments as CSV"
                    aria-label="Export CSV"
                  >
                    {exporting === 'csv' ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileSpreadsheet className="h-4 w-4" />}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={exportPDF}
                    disabled={exporting !== null || loading}
                    title="Export report as PDF"
                    aria-label="Export PDF"
                  >
                    {exporting === 'pdf' ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileText className="h-4 w-4" />}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={exportChartImage}
                    disabled={exporting !== null || loading || !!error}
                    title="Export chart as image"
                    aria-label="Export chart image"
                  >
                    {exporting === 'image' ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImageIcon className="h-4 w-4" />}
                  </Button>
                </div>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <div ref={chartContainerRef} className="w-full bg-card">
              {renderVisualization()}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Forecast */}
      <PredictiveAnalytics />
    </div>
  )
}

function EmptyState({ title, message }: { title: string; message: string }) {
  return (
    <div className="flex h-[300px] items-center justify-center rounded-md border border-dashed">
      <div className="max-w-sm space-y-2 px-6 text-center">
        <BarChart3 className="mx-auto h-10 w-10 text-muted-foreground" aria-hidden="true" />
        <p className="text-sm font-medium">{title}</p>
        <p className="text-sm text-muted-foreground">{message}</p>
      </div>
    </div>
  )
}
