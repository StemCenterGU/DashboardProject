'use client'

import { Suspense, useState, useEffect, useRef, useCallback } from 'react'
import { useSearchParams } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Plus, Search, FileText, Calendar, User, X } from 'lucide-react'
import Link from 'next/link'
import { format } from 'date-fns'
import { Pagination, LoadingSpinner, EmptyState } from '@/components/shared'

const PAGE_SIZE = 25

interface Report {
  report_id: string
  client_name: string
  report_date: string
  location: string | null
  staff_resource_name?: string | null
  staff: { tutor_name: string } | null
  course: { course_code: string; course_name: string } | null
  created_at: string
}

function formatDate(value: string | null | undefined): string {
  if (!value) return '-'
  // report_date is a date (or midnight timestamp): read the calendar day, not the local time
  const d = new Date(value.length <= 10 ? `${value}T00:00:00` : value)
  return Number.isNaN(d.getTime()) ? '-' : format(d, 'MMM dd, yyyy')
}

function ReportsList() {
  const searchParams = useSearchParams()
  const appointmentId = searchParams.get('appointment_id') || searchParams.get('appointmentId') || ''

  const [reports, setReports] = useState<Report[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const [page, setPage] = useState(1)
  const [total, setTotal] = useState(0)
  const requestSeq = useRef(0)

  useEffect(() => {
    const t = setTimeout(() => {
      setSearch(searchInput.trim())
      setPage(1)
    }, 300)
    return () => clearTimeout(t)
  }, [searchInput])

  const dateRangeInvalid = !!startDate && !!endDate && startDate > endDate

  const fetchReports = useCallback(async () => {
    if (dateRangeInvalid) return
    const seq = ++requestSeq.current
    setLoading(true)
    setLoadError(null)
    try {
      const params = new URLSearchParams({
        limit: String(PAGE_SIZE),
        offset: String((page - 1) * PAGE_SIZE),
      })
      if (startDate) params.append('start_date', startDate)
      if (endDate) params.append('end_date', endDate)
      if (search) params.append('search', search)
      if (appointmentId) params.append('appointment_id', appointmentId)

      const response = await fetch(`/api/reports?${params.toString()}`)
      const data = await response.json().catch(() => ({}))
      if (seq !== requestSeq.current) return
      if (!response.ok) {
        throw new Error(data.error || 'Failed to load reports')
      }
      setReports(data.reports || [])
      setTotal(data.total ?? 0)
    } catch (error) {
      if (seq !== requestSeq.current) return
      setReports([])
      setLoadError(error instanceof Error ? error.message : 'Failed to load reports')
    } finally {
      if (seq === requestSeq.current) setLoading(false)
    }
  }, [page, startDate, endDate, search, appointmentId, dateRangeInvalid])

  useEffect(() => {
    fetchReports()
  }, [fetchReports])

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const hasFilters = !!(search || startDate || endDate)
  const newReportHref = appointmentId
    ? `/reports/new?appointment_id=${encodeURIComponent(appointmentId)}`
    : '/reports/new'

  return (
    <div className="p-6 max-w-7xl mx-auto">
      <div className="flex flex-wrap justify-between items-center gap-4 mb-6">
        <div>
          <h1 className="text-3xl font-bold">Client Reports</h1>
          <p className="text-muted-foreground mt-1">
            {appointmentId ? 'Reports for this appointment' : 'View and manage client appointment reports'}
          </p>
        </div>
        <Button asChild>
          <Link href={newReportHref}>
            <Plus className="h-4 w-4 mr-2" />
            New report
          </Link>
        </Button>
      </div>

      {appointmentId && (
        <div className="mb-4 flex items-center gap-2 text-sm">
          <span className="rounded-md border border-brand-200 bg-brand-50 px-2 py-1 text-brand-800">
            Filtered to one appointment
          </span>
          <Link href="/reports" className="inline-flex items-center gap-1 text-primary hover:underline">
            <X className="h-3 w-3" /> Show all reports
          </Link>
        </div>
      )}

      {/* Filters */}
      <Card className="mb-6">
        <CardContent className="pt-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <Label htmlFor="report-search" className="text-xs text-muted-foreground">
                Client name
              </Label>
              <div className="relative mt-1">
                <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                <Input
                  id="report-search"
                  placeholder="Search by client name..."
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  className="pl-10"
                  maxLength={100}
                />
              </div>
            </div>
            <div>
              <Label htmlFor="report-from" className="text-xs text-muted-foreground">
                From
              </Label>
              <Input
                id="report-from"
                type="date"
                value={startDate}
                max={endDate || undefined}
                onChange={(e) => {
                  setStartDate(e.target.value)
                  setPage(1)
                }}
                className="mt-1"
              />
            </div>
            <div>
              <Label htmlFor="report-to" className="text-xs text-muted-foreground">
                To
              </Label>
              <Input
                id="report-to"
                type="date"
                value={endDate}
                min={startDate || undefined}
                onChange={(e) => {
                  setEndDate(e.target.value)
                  setPage(1)
                }}
                className="mt-1"
              />
            </div>
          </div>
          {dateRangeInvalid && (
            <p className="mt-3 text-sm text-destructive">The start date must be on or before the end date.</p>
          )}
        </CardContent>
      </Card>

      {/* Reports List */}
      {loading && reports.length === 0 ? (
        <LoadingSpinner size="lg" text="Loading reports..." className="py-12" />
      ) : loadError ? (
        <div className="text-center py-12 space-y-3">
          <p className="text-destructive">{loadError}</p>
          <Button variant="outline" size="sm" onClick={fetchReports}>
            Try again
          </Button>
        </div>
      ) : reports.length === 0 ? (
        <EmptyState
          icon={FileText}
          title={hasFilters ? 'No reports match these filters' : 'No reports yet'}
          className="py-12"
        >
          {!hasFilters && (
            <Button variant="outline" asChild>
              <Link href={newReportHref}>
                <Plus className="h-4 w-4 mr-2" />
                Create a report
              </Link>
            </Button>
          )}
        </EmptyState>
      ) : (
        <>
          <div className={`grid gap-3 ${loading ? 'opacity-60' : ''}`}>
            {reports.map((report) => (
              <Link
                key={report.report_id}
                href={`/reports/${report.report_id}`}
                className="block rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Card className="hover:border-brand-300 transition-colors">
                  <CardContent className="p-5">
                    <div className="flex flex-wrap justify-between items-start gap-2">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-3 mb-2">
                          <FileText className="h-5 w-5 text-primary shrink-0" />
                          <h3 className="text-lg font-semibold truncate">{report.client_name}</h3>
                        </div>
                        <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-muted-foreground">
                          <span className="flex items-center gap-2">
                            <Calendar className="h-4 w-4" />
                            {formatDate(report.report_date)}
                          </span>
                          {(report.staff?.tutor_name || report.staff_resource_name) && (
                            <span className="flex items-center gap-2">
                              <User className="h-4 w-4" />
                              {report.staff?.tutor_name || report.staff_resource_name}
                            </span>
                          )}
                          {report.course?.course_code && <span>{report.course.course_code}</span>}
                          {report.location && (
                            <span className="text-xs bg-secondary text-secondary-foreground px-2 py-1 rounded">
                              {report.location}
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="text-xs text-muted-foreground">
                        Created {formatDate(report.created_at)}
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </Link>
            ))}
          </div>
          <Pagination
            currentPage={page}
            totalPages={totalPages}
            totalCount={total}
            itemsPerPage={PAGE_SIZE}
            onPageChange={(p) => setPage(Math.min(Math.max(1, p), totalPages))}
          />
        </>
      )}
    </div>
  )
}

export default function ReportsPage() {
  return (
    <Suspense fallback={<LoadingSpinner size="lg" className="py-12" />}>
      <ReportsList />
    </Suspense>
  )
}
