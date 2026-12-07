"use client"

import { Clock, Eye } from "lucide-react"
import { Button } from "@/components/ui/button"

interface PendingRequestBannerProps {
  requestId: string
  submittedAt?: string | null
  changeCount: number
  onViewDetails?: () => void
}

export function PendingRequestBanner({
  submittedAt,
  changeCount,
  onViewDetails,
}: PendingRequestBannerProps) {
  const formatDate = (dateString?: string | null) => {
    if (!dateString) return 'recently'
    const date = new Date(dateString)
    if (isNaN(date.getTime())) return 'recently'
    return date.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    })
  }

  return (
    <div className="flex flex-col gap-3 rounded-md border border-brand-200 bg-brand-50 p-4 md:flex-row md:items-center md:justify-between">
      <div className="flex items-start gap-3">
        <Clock className="mt-0.5 h-4 w-4 flex-shrink-0 text-brand-800" />
        <div>
          <p className="font-medium text-brand-900">Schedule change pending approval</p>
          <p className="mt-0.5 text-sm text-brand-800">
            Your request with {changeCount} change{changeCount !== 1 ? 's' : ''} was submitted{' '}
            {submittedAt ? 'on ' : ''}{formatDate(submittedAt)} and is waiting for admin review.
            You can make new changes after it is reviewed.
          </p>
        </div>
      </div>
      {onViewDetails && (
        <Button variant="outline" size="sm" onClick={onViewDetails} className="border-brand-200 text-brand-800 hover:bg-brand-100">
          <Eye className="h-4 w-4 mr-1" />
          View Details
        </Button>
      )}
    </div>
  )
}
