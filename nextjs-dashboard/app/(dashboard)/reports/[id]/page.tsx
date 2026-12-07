'use client'

import { useState, useEffect, useCallback } from 'react'
import { useParams, useRouter } from 'next/navigation'
import { ClientReportForm } from '@/components/reports/ClientReportForm'
import { Button } from '@/components/ui/button'
import { ArrowLeft, Trash2 } from 'lucide-react'
import Link from 'next/link'
import { toast } from 'sonner'
import { LoadingSpinner } from '@/components/shared'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog'

export default function ReportViewPage() {
  const router = useRouter()
  const params = useParams<{ id: string }>()
  const reportId = params?.id ?? null

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [reportData, setReportData] = useState<any>(null)
  const [canEdit, setCanEdit] = useState(false)
  const [canDelete, setCanDelete] = useState(false)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [deleting, setDeleting] = useState(false)

  const fetchReport = useCallback(async (id: string) => {
    setLoading(true)
    setLoadError(null)
    try {
      const response = await fetch(`/api/reports/${encodeURIComponent(id)}`)
      const data = await response.json().catch(() => ({}))
      if (!response.ok) {
        setLoadError(response.status === 404 ? 'This report does not exist or you cannot view it.' : data.error || 'Failed to load report')
        return
      }
      setReportData(data.report)
      setCanEdit(data.can_edit === true)
      setCanDelete(data.can_delete === true)
    } catch (error) {
      console.error('Error fetching report:', error)
      setLoadError('Failed to load report')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (reportId) fetchReport(reportId)
  }, [reportId, fetchReport])

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const handleSave = async (data: any) => {
    if (!reportId) return

    const response = await fetch(`/api/reports/${encodeURIComponent(reportId)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    })
    const result = await response.json().catch(() => ({}))

    if (!response.ok) {
      const message = result.error || 'Failed to update report'
      toast.error(message)
      throw new Error(message)
    }

    toast.success('Report updated')
    // Keep the form in sync with what the server stored (normalized/sanitized values)
    if (result.report) {
      setReportData((prev: Record<string, unknown> | null) => ({ ...(prev ?? {}), ...result.report }))
    }
  }

  const handleDelete = async () => {
    if (!reportId || deleting) return
    setDeleting(true)
    try {
      const response = await fetch(`/api/reports/${encodeURIComponent(reportId)}`, {
        method: 'DELETE',
      })
      const result = await response.json().catch(() => ({}))
      if (!response.ok) {
        throw new Error(result.error || 'Failed to delete report')
      }

      toast.success('Report deleted')
      router.push('/reports')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to delete report')
      setDeleting(false)
    }
  }

  if (loading && !reportData) {
    return (
      <div className="p-6 max-w-7xl mx-auto">
        <LoadingSpinner size="lg" text="Loading report..." className="py-12" />
      </div>
    )
  }

  if (loadError || !reportData) {
    return (
      <div className="p-6 max-w-7xl mx-auto text-center space-y-4 py-12">
        <p className="text-destructive">{loadError || 'Report not found'}</p>
        <Button variant="outline" asChild>
          <Link href="/reports">
            <ArrowLeft className="h-4 w-4 mr-2" />
            Back to reports
          </Link>
        </Button>
      </div>
    )
  }

  return (
    <div className="p-6 max-w-7xl mx-auto">
      <div className="mb-6 flex justify-between items-center">
        <Button variant="ghost" size="sm" asChild>
          <Link href="/reports">
            <ArrowLeft className="h-4 w-4 mr-2" />
            Back to reports
          </Link>
        </Button>

        {canDelete && (
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button variant="destructive" size="sm" disabled={deleting}>
                <Trash2 className="h-4 w-4 mr-2" />
                {deleting ? 'Deleting...' : 'Delete report'}
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Delete this report?</AlertDialogTitle>
                <AlertDialogDescription>
                  This cannot be undone. The report for {reportData.client_name} will be permanently deleted.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction
                  onClick={handleDelete}
                  className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                >
                  Delete
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        )}
      </div>

      <div className="mb-6">
        <h1 className="text-3xl font-bold">{canEdit ? 'Edit client report' : 'Client report'}</h1>
        <p className="text-muted-foreground mt-2">
          {canEdit
            ? 'Update the report details below.'
            : 'You can view this report. Only its author or an administrator can change it.'}
        </p>
      </div>

      <ClientReportForm
        initialData={reportData}
        onSave={handleSave}
        onSubmit={handleSave}
        readOnly={!canEdit}
      />
    </div>
  )
}
