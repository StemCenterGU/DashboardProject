/**
 * Admin User Management Page
 * Full-access users view all accounts and change roles.
 * Access to /admin is enforced by proxy.ts and admin/layout.tsx; the API re-checks it.
 */

'use client'

import { useState, useEffect, useRef, useCallback } from 'react'
import { useUser } from '@/contexts/AuthContext'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card'
import { Search, Loader2, UserCog, RefreshCw } from 'lucide-react'
import { toast } from 'sonner'
import { Pagination } from '@/components/shared'
import { ALL_ROLES, ROLE_DISPLAY_NAMES, getRoleDisplayName, isValidRole, type Role } from '@/lib/roles'

const PAGE_SIZE = 50

// One color family, darker = more access
const roleColors: Record<Role, string> = {
  admin: 'bg-brand-700 text-white border-transparent hover:bg-brand-700',
  project_manager: 'bg-brand-700 text-white border-transparent hover:bg-brand-700',
  student_manager: 'bg-brand-200 text-brand-900 border-transparent hover:bg-brand-200',
  tutor: 'bg-brand-50 text-brand-800 border-brand-200 hover:bg-brand-50',
  stem_pass_tutor: 'bg-brand-50 text-brand-800 border-brand-200 hover:bg-brand-50',
  student: 'bg-stone-100 text-stone-700 border-transparent hover:bg-stone-100',
}

interface UserRow {
  user_id: string
  email: string
  full_name?: string | null
  role: string
  active?: boolean | null
  created_at: string
}

export default function AdminUsersPage() {
  const { user } = useUser()

  const [users, setUsers] = useState<UserRow[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [roleFilter, setRoleFilter] = useState('all')
  const [page, setPage] = useState(1)
  const [total, setTotal] = useState(0)
  const [totalPages, setTotalPages] = useState(1)
  const [updatingUserId, setUpdatingUserId] = useState<string | null>(null)
  const requestSeq = useRef(0)

  // Debounce the search box so every keystroke doesn't fire a request
  useEffect(() => {
    const t = setTimeout(() => {
      setSearch(searchInput.trim())
      setPage(1)
    }, 300)
    return () => clearTimeout(t)
  }, [searchInput])

  const fetchUsers = useCallback(async () => {
    const seq = ++requestSeq.current
    setLoading(true)
    setLoadError(null)
    try {
      const params = new URLSearchParams({ page: String(page), limit: String(PAGE_SIZE) })
      if (search) params.append('search', search)
      if (roleFilter !== 'all') params.append('role', roleFilter)

      const res = await fetch(`/api/admin/users?${params.toString()}`)
      const data = await res.json().catch(() => ({}))
      if (seq !== requestSeq.current) return // a newer request is in flight
      if (!res.ok) {
        throw new Error(data.error || 'Failed to load users')
      }
      setUsers(data.users || [])
      setTotal(data.pagination?.total ?? 0)
      setTotalPages(Math.max(1, data.pagination?.totalPages ?? 1))
    } catch (error) {
      if (seq !== requestSeq.current) return
      setUsers([])
      setLoadError(error instanceof Error ? error.message : 'Failed to load users')
    } finally {
      if (seq === requestSeq.current) setLoading(false)
    }
  }, [page, search, roleFilter])

  useEffect(() => {
    fetchUsers()
  }, [fetchUsers])

  const handleRoleChange = async (target: UserRow, newRole: Role) => {
    if (user && target.user_id === user.id) {
      toast.error('You cannot change your own role')
      return
    }
    if (newRole === target.role) return

    if (
      !confirm(
        `Change ${target.full_name || target.email} from ${getRoleDisplayName(target.role)} to ${ROLE_DISPLAY_NAMES[newRole]}?`
      )
    ) {
      return
    }

    setUpdatingUserId(target.user_id)
    try {
      const res = await fetch(`/api/admin/users/${target.user_id}/role`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role: newRole }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        throw new Error(data.error || 'Failed to update role')
      }

      setUsers((prev) =>
        prev.map((u) => (u.user_id === target.user_id ? { ...u, role: data.user?.role ?? newRole } : u))
      )
      toast.success(`${target.full_name || target.email} is now ${ROLE_DISPLAY_NAMES[newRole]}`)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to update role')
    } finally {
      setUpdatingUserId(null)
    }
  }

  return (
    <div className="container mx-auto p-6">
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="flex items-center gap-2 text-2xl font-semibold leading-none tracking-tight">
                <UserCog className="h-6 w-6 text-primary" aria-hidden />
                User Management
              </h1>
              <CardDescription>View accounts and change their roles</CardDescription>
            </div>
            <div className="flex items-center gap-2">
              <Badge variant="outline" className="text-sm">
                {total} {total === 1 ? 'user' : 'users'}
              </Badge>
              <Button
                variant="outline"
                size="sm"
                onClick={fetchUsers}
                disabled={loading}
                aria-label="Refresh"
              >
                <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
              </Button>
            </div>
          </div>
        </CardHeader>

        <CardContent>
          {/* Filters */}
          <div className="flex flex-wrap gap-4 mb-6">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground h-4 w-4" />
              <Input
                placeholder="Search by name or email..."
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                className="pl-10"
                maxLength={100}
              />
            </div>

            <Select
              value={roleFilter}
              onValueChange={(v) => {
                setRoleFilter(v)
                setPage(1)
              }}
            >
              <SelectTrigger className="w-[220px]">
                <SelectValue placeholder="Filter by role" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All roles</SelectItem>
                {ALL_ROLES.map((roleOption) => (
                  <SelectItem key={roleOption} value={roleOption}>
                    {ROLE_DISPLAY_NAMES[roleOption]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            {(searchInput || roleFilter !== 'all') && (
              <Button
                variant="outline"
                onClick={() => {
                  setSearchInput('')
                  setSearch('')
                  setRoleFilter('all')
                  setPage(1)
                }}
              >
                Clear
              </Button>
            )}
          </div>

          {/* Users Table */}
          {loading && users.length === 0 ? (
            <div className="flex justify-center items-center py-12">
              <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
            </div>
          ) : loadError ? (
            <div className="text-center py-12 space-y-3">
              <p className="text-destructive">{loadError}</p>
              <Button variant="outline" size="sm" onClick={fetchUsers}>
                Try again
              </Button>
            </div>
          ) : users.length === 0 ? (
            <div className="text-center py-12 text-muted-foreground">
              {search || roleFilter !== 'all' ? 'No users match these filters' : 'No users found'}
            </div>
          ) : (
            <>
              <div className={`rounded-md border ${loading ? 'opacity-60' : ''}`}>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>User</TableHead>
                      <TableHead>Email</TableHead>
                      <TableHead>Current role</TableHead>
                      <TableHead>Joined</TableHead>
                      <TableHead className="text-right">Change role</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {users.map((userItem) => {
                      const isSelf = !!user && userItem.user_id === user.id
                      const knownRole = isValidRole(userItem.role)
                      return (
                        <TableRow key={userItem.user_id}>
                          <TableCell className="font-medium">
                            {userItem.full_name || 'Unnamed'}
                            {isSelf && (
                              <Badge variant="outline" className="ml-2 text-xs">
                                You
                              </Badge>
                            )}
                            {userItem.active === false && (
                              <Badge variant="outline" className="ml-2 text-xs text-muted-foreground">
                                Inactive
                              </Badge>
                            )}
                          </TableCell>

                          <TableCell className="text-muted-foreground">{userItem.email}</TableCell>

                          <TableCell>
                            <Badge
                              variant="outline"
                              className={knownRole ? roleColors[userItem.role as Role] : 'bg-stone-100 text-stone-700'}
                            >
                              {getRoleDisplayName(userItem.role)}
                            </Badge>
                          </TableCell>

                          <TableCell className="text-sm text-muted-foreground">
                            {userItem.created_at ? new Date(userItem.created_at).toLocaleDateString() : '-'}
                          </TableCell>

                          <TableCell className="text-right">
                            <Select
                              value={knownRole ? userItem.role : undefined}
                              onValueChange={(newRole) => handleRoleChange(userItem, newRole as Role)}
                              disabled={isSelf || updatingUserId !== null}
                            >
                              <SelectTrigger
                                className="w-[220px] ml-auto"
                                title={isSelf ? 'You cannot change your own role' : undefined}
                              >
                                {updatingUserId === userItem.user_id && (
                                  <Loader2 className="h-4 w-4 animate-spin mr-2" />
                                )}
                                <SelectValue placeholder="Choose a role" />
                              </SelectTrigger>
                              <SelectContent>
                                {ALL_ROLES.map((roleOption) => (
                                  <SelectItem key={roleOption} value={roleOption}>
                                    {ROLE_DISPLAY_NAMES[roleOption]}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </TableCell>
                        </TableRow>
                      )
                    })}
                  </TableBody>
                </Table>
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
        </CardContent>
      </Card>
    </div>
  )
}
