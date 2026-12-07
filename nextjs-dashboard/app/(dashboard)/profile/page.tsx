"use client"

import { useEffect, useState } from "react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Button } from "@/components/ui/button"
import { toast } from "sonner"
import { LoadingSpinner } from "@/components/shared"
import { getRoleDisplayName } from "@/lib/roles"

interface Profile {
  user_id: string
  email: string
  full_name: string
  role: string
}

const MAX_NAME_LENGTH = 100

export default function ProfilePage() {
  const [profile, setProfile] = useState<Profile | null>(null)
  const [fullName, setFullName] = useState("")
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const loadProfile = async () => {
    setLoading(true)
    setLoadError(null)
    try {
      const res = await fetch("/api/profile")
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || "Failed to load your profile")
      setProfile(data)
      setFullName(data.full_name || "")
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Failed to load your profile")
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadProfile()
  }, [])

  const trimmed = fullName.replace(/\s+/g, " ").trim()
  const unchanged = trimmed === (profile?.full_name ?? "")
  const nameError = !trimmed
    ? "Name cannot be empty"
    : trimmed.length > MAX_NAME_LENGTH
      ? `Name must be at most ${MAX_NAME_LENGTH} characters`
      : /[<>]/.test(trimmed)
        ? "Name cannot contain < or >"
        : null

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    if (saving || unchanged || nameError) return
    setSaving(true)
    try {
      // Only the name is sent; email and role cannot be changed here
      const res = await fetch("/api/profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ full_name: trimmed }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || "Failed to update your name")
      const saved = data.full_name ?? trimmed
      setProfile((p) => (p ? { ...p, full_name: saved } : p))
      setFullName(saved)
      toast.success("Profile updated")
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to update your name")
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="container mx-auto p-6 space-y-6 max-w-3xl">
      <div>
        <h1 className="text-3xl font-bold">Profile</h1>
        <p className="text-muted-foreground">Your account information</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Profile information</CardTitle>
          <CardDescription>Your name is shown to staff on appointments and reports.</CardDescription>
        </CardHeader>
        <CardContent>
          {loading ? (
            <LoadingSpinner text="Loading profile..." />
          ) : loadError || !profile ? (
            <div className="space-y-3 py-4 text-center">
              <p className="text-destructive">{loadError || "Failed to load your profile"}</p>
              <Button variant="outline" size="sm" onClick={loadProfile}>
                Try again
              </Button>
            </div>
          ) : (
            <form onSubmit={handleSave} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="fullName">Full name</Label>
                <Input
                  id="fullName"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Your full name"
                  maxLength={MAX_NAME_LENGTH + 20}
                  autoComplete="name"
                  aria-invalid={!!nameError}
                />
                {nameError && !unchanged && <p className="text-sm text-destructive">{nameError}</p>}
              </div>
              <div className="space-y-2">
                <Label htmlFor="email">Email</Label>
                <Input id="email" type="email" value={profile.email} disabled readOnly />
              </div>
              <div className="space-y-2">
                <Label htmlFor="role">Role</Label>
                <Input id="role" value={getRoleDisplayName(profile.role)} disabled readOnly />
                <p className="text-xs text-muted-foreground">
                  Roles are assigned by an administrator.
                </p>
              </div>
              <Button type="submit" disabled={saving || unchanged || !!nameError}>
                {saving ? "Saving..." : "Save changes"}
              </Button>
            </form>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
