"use client"

import { useState, useEffect, useMemo, useCallback, useRef } from "react"
import { useRouter } from "next/navigation"
import { Card } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs"
import { Loader2, Search, Clock, CheckCircle2, XCircle, Eye, Calendar } from "lucide-react"
import { useUser } from "@/contexts/AuthContext"
import { hasPermission } from "@/lib/roles"

interface ScheduleRequest {
  request_id: string
  tutor_id: string
  status: 'pending' | 'approved' | 'rejected'
  submitted_at: string | null
  reviewed_at?: string | null
  tutors: {
    tutor_name: string
    username: string
    role: string
  } | null
  users: {
    email: string
    full_name: string
  } | null
  changeCount: number
  addCount: number
  deleteCount: number
  modifyCount: number
}

export default function AdminScheduleRequestsPage() {
  const [requests, setRequests] = useState<ScheduleRequest[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [searchQuery, setSearchQuery] = useState("")
  const [statusFilter, setStatusFilter] = useState<'pending' | 'all'>('pending')
  const requestSeq = useRef(0)
  const { role, isLoading: authLoading } = useUser()
  const router = useRouter()

  // Check permissions
  const canViewRequests = role ? hasPermission(role, 'VIEW_SCHEDULE_REQUESTS') : false

  useEffect(() => {
    if (!authLoading && !canViewRequests) {
      router.replace('/tutor-schedules')
    }
  }, [authLoading, canViewRequests, router])

  const fetchRequests = useCallback(async (status: 'pending' | 'all') => {
    const seq = ++requestSeq.current
    setLoading(true)
    setLoadError(null)
    try {
      const response = await fetch(`/api/admin/schedule-requests?status=${status}&limit=200`)
      const data = await response.json().catch(() => ({}))
      if (!response.ok) {
        throw new Error(data.error || 'Failed to load requests')
      }
      if (seq === requestSeq.current) setRequests(data.requests || [])
    } catch (error: any) {
      if (seq === requestSeq.current) {
        setRequests([])
        setLoadError(error.message || 'Failed to load requests')
      }
    } finally {
      if (seq === requestSeq.current) setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (canViewRequests && !authLoading) {
      fetchRequests(statusFilter)
    }
  }, [statusFilter, canViewRequests, authLoading, fetchRequests])

  // Search runs on the loaded list (tutor name, username or submitter email)
  const filteredRequests = useMemo(() => {
    const query = searchQuery.trim().toLowerCase()
    if (!query) return requests
    return requests.filter((req) =>
      (req.tutors?.tutor_name || '').toLowerCase().includes(query) ||
      (req.tutors?.username || '').toLowerCase().includes(query) ||
      (req.users?.email || '').toLowerCase().includes(query) ||
      (req.users?.full_name || '').toLowerCase().includes(query)
    )
  }, [searchQuery, requests])

  const formatDate = (dateString?: string | null) => {
    if (!dateString) return 'Not recorded'
    const date = new Date(dateString)
    if (isNaN(date.getTime())) return 'Not recorded'
    return date.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    })
  }

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'pending':
        return (
          <Badge variant="outline" className="border-brand-200 bg-brand-50 text-brand-800 font-medium">
            <Clock className="h-3 w-3 mr-1" />
            Pending
          </Badge>
        )
      case 'approved':
        return (
          <Badge variant="outline" className="border-transparent bg-brand-700 text-white font-medium">
            <CheckCircle2 className="h-3 w-3 mr-1" />
            Approved
          </Badge>
        )
      case 'rejected':
        return (
          <Badge variant="outline" className="border-transparent bg-destructive/10 text-destructive font-medium">
            <XCircle className="h-3 w-3 mr-1" />
            Rejected
          </Badge>
        )
      default:
        return <Badge variant="outline">{status}</Badge>
    }
  }

  if (authLoading) {
    return (
      <div className="flex items-center justify-center py-24">
        <Loader2 className="h-6 w-6 animate-spin text-primary" />
      </div>
    )
  }

  if (!canViewRequests) {
    return null
  }

  return (
    <div className="p-6 space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">Schedule Change Requests</h1>
        <p className="mt-1 text-sm text-muted-foreground">Review and approve tutor schedule changes</p>
      </div>

      {/* Filters */}
      <Card className="p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="flex-1">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search by tutor name or email..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-10"
              />
            </div>
          </div>
          <Tabs defaultValue="pending" value={statusFilter} onValueChange={(val) => setStatusFilter(val === 'all' ? 'all' : 'pending')}>
            <TabsList>
              <TabsTrigger value="pending">Pending Only</TabsTrigger>
              <TabsTrigger value="all">All Requests</TabsTrigger>
            </TabsList>
          </Tabs>
        </div>
      </Card>

      {/* Requests List */}
      {loading ? (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="h-6 w-6 animate-spin text-primary" />
          <span className="ml-2 text-sm text-muted-foreground">Loading requests...</span>
        </div>
      ) : loadError ? (
        <div className="rounded-md border border-destructive/30 bg-destructive/10 p-5">
          <p className="font-medium text-destructive">Could not load requests</p>
          <p className="mt-1 text-sm text-destructive">{loadError}</p>
          <Button variant="outline" size="sm" className="mt-3" onClick={() => fetchRequests(statusFilter)}>
            Try again
          </Button>
        </div>
      ) : filteredRequests.length === 0 ? (
        <Card className="p-12 text-center">
          <Calendar className="h-10 w-10 text-muted-foreground/40 mx-auto mb-3" />
          <h3 className="text-base font-semibold text-foreground mb-1">No requests found</h3>
          <p className="text-sm text-muted-foreground">
            {searchQuery
              ? `No requests matching "${searchQuery}"`
              : statusFilter === 'pending'
              ? "All schedule change requests have been reviewed"
              : "No schedule change requests yet"}
          </p>
        </Card>
      ) : (
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">
            Showing {filteredRequests.length} request{filteredRequests.length !== 1 ? 's' : ''}
            {searchQuery && ` matching "${searchQuery}"`}
          </p>
          {filteredRequests.map((request) => (
            <Card key={request.request_id} className="p-5 transition-colors hover:border-stone-300">
              <div className="flex items-start justify-between gap-4">
                <div className="flex-1">
                  <div className="flex items-center gap-3 mb-2">
                    <h3 className="text-base font-semibold text-foreground">
                      {request.tutors?.tutor_name || 'Unknown tutor'}
                    </h3>
                    {getStatusBadge(request.status)}
                  </div>

                  <div className="space-y-1 text-sm text-muted-foreground">
                    {request.users?.email && (
                      <p>
                        <span className="font-medium text-foreground">Submitted by:</span>{' '}
                        {request.users.full_name ? `${request.users.full_name} (${request.users.email})` : request.users.email}
                      </p>
                    )}
                    <p>
                      <span className="font-medium text-foreground">Submitted:</span> {formatDate(request.submitted_at)}
                    </p>
                    {request.reviewed_at && (
                      <p>
                        <span className="font-medium text-foreground">Reviewed:</span> {formatDate(request.reviewed_at)}
                      </p>
                    )}
                    <p>
                      <span className="font-medium text-foreground">Changes:</span>{' '}
                      {[
                        request.addCount > 0 ? `${request.addCount} added` : null,
                        request.modifyCount > 0 ? `${request.modifyCount} modified` : null,
                        request.deleteCount > 0 ? `${request.deleteCount} removed` : null,
                      ].filter(Boolean).join(', ') || 'None'}
                    </p>
                  </div>
                </div>

                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => router.push(`/admin/schedule-requests/${request.request_id}`)}
                  className="flex-shrink-0"
                >
                  <Eye className="h-4 w-4 mr-2" />
                  {request.status === 'pending' ? 'Review' : 'View Details'}
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  )
}
