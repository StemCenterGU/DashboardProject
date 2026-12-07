'use client'

import { Suspense } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { ClientReportForm } from '@/components/reports/ClientReportForm'
import { ArrowLeft } from 'lucide-react'
import { Button } from '@/components/ui/button'
import Link from 'next/link'
import { toast } from 'sonner'
import { LoadingSpinner } from '@/components/shared'

function NewReport() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const appointmentId = searchParams.get('appointment_id') || searchParams.get('appointmentId')

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const createReport = async (data: any, successMessage: string) => {
    const response = await fetch('/api/reports', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    })
    const result = await response.json().catch(() => ({}))

    if (!response.ok) {
      const message = result.error || 'Failed to save report'
      toast.error(message)
      throw new Error(message)
    }

    toast.success(successMessage)
    // Go to the saved report so a second click cannot create a duplicate
    router.replace(result.report?.report_id ? `/reports/${result.report.report_id}` : '/reports')
  }

  return (
    <div className="p-6 max-w-7xl mx-auto">
      <div className="mb-6">
        <Button variant="ghost" size="sm" asChild>
          <Link href="/reports">
            <ArrowLeft className="h-4 w-4 mr-2" />
            Back to reports
          </Link>
        </Button>
      </div>

      <div className="mb-6">
        <h1 className="text-3xl font-bold">New client report</h1>
        <p className="text-muted-foreground mt-2">
          Complete the form below to create a new client report.
          {appointmentId && ' This report is linked to an appointment.'}
        </p>
      </div>

      <ClientReportForm
        appointmentId={appointmentId || undefined}
        onSave={(data) => createReport(data, 'Draft saved')}
        onSubmit={(data) => createReport(data, 'Report submitted')}
      />
    </div>
  )
}

export default function NewReportPage() {
  return (
    <Suspense fallback={<LoadingSpinner size="lg" className="py-12" />}>
      <NewReport />
    </Suspense>
  )
}
