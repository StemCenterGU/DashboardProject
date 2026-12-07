"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import Link from "next/link"
import { AlertCircle, ArrowRight, CheckCircle2, KeyRound, Loader2, TimerOff } from "lucide-react"
import { supabase } from "@/lib/supabase"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { AuthShell } from "@/components/auth/auth-shell"
import { PasswordInput } from "@/components/auth/password-input"

const ICON_CLASS = "flex h-14 w-14 items-center justify-center rounded-full bg-brand-50"
const MIN_LENGTH = 8

type Stage = "checking" | "no_session" | "form" | "done"

/**
 * Reached from the password-reset email: /auth/callback has already turned the
 * link into a session, so the user only has to choose a new password here.
 */
export default function ResetPasswordPage() {
  const router = useRouter()
  const [stage, setStage] = useState<Stage>("checking")
  const [email, setEmail] = useState<string | null>(null)
  const [password, setPassword] = useState("")
  const [confirm, setConfirm] = useState("")
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState("")

  useEffect(() => {
    let cancelled = false
    supabase.auth.getSession().then(({ data }) => {
      if (cancelled) return
      if (data.session?.user) {
        setEmail(data.session.user.email ?? null)
        setStage("form")
      } else {
        setStage("no_session")
      }
    })
    return () => {
      cancelled = true
    }
  }, [])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (saving) return
    setError("")
    if (password.length < MIN_LENGTH) {
      setError(`Use at least ${MIN_LENGTH} characters.`)
      return
    }
    if (password !== confirm) {
      setError("The two passwords don't match.")
      return
    }
    setSaving(true)
    try {
      const { error: updateError } = await supabase.auth.updateUser({ password })
      if (updateError) {
        if (/different from the old/i.test(updateError.message)) {
          setError("Choose a password you haven't used before.")
        } else if (/session|jwt|expired/i.test(updateError.message)) {
          setStage("no_session")
        } else {
          setError(updateError.message || "Could not update your password. Please try again.")
        }
        return
      }
      setStage("done")
      // "/" sends each role to its own home page
      setTimeout(() => {
        router.replace("/")
        router.refresh()
      }, 1500)
    } catch {
      setError("Could not update your password. Check your connection and try again.")
    } finally {
      setSaving(false)
    }
  }

  if (stage === "checking") {
    return (
      <AuthShell title="Set a new password">
        <div className="flex justify-center py-12">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" aria-label="Loading" />
        </div>
      </AuthShell>
    )
  }

  if (stage === "no_session") {
    return (
      <AuthShell
        title="This link isn't valid anymore"
        icon={
          <span className={ICON_CLASS}>
            <TimerOff className="h-7 w-7 text-primary" aria-hidden />
          </span>
        }
        description="Reset links work once and expire after an hour. Request a new one and open it in this browser."
      >
        <div className="space-y-4">
          <Button asChild className="h-12 w-full text-base font-semibold">
            <Link href="/forgot-password">Request a new link</Link>
          </Button>
          <p className="text-center text-base">
            <Link href="/login" className="font-semibold text-primary underline-offset-4 hover:underline">
              Back to sign in
            </Link>
          </p>
        </div>
      </AuthShell>
    )
  }

  if (stage === "done") {
    return (
      <AuthShell
        title="Password updated"
        icon={
          <span className={ICON_CLASS}>
            <CheckCircle2 className="h-7 w-7 text-primary" aria-hidden />
          </span>
        }
        description="You're signed in. Taking you to your dashboard..."
      >
        <div className="flex justify-center py-4" role="status">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" aria-label="Redirecting" />
        </div>
      </AuthShell>
    )
  }

  return (
    <AuthShell
      title="Set a new password"
      icon={
        <span className={ICON_CLASS}>
          <KeyRound className="h-7 w-7 text-primary" aria-hidden />
        </span>
      }
      description={
        email ? (
          <>
            For <span className="font-semibold text-foreground">{email}</span>. Choose something you don&apos;t use
            on other sites.
          </>
        ) : (
          "Choose something you don't use on other sites."
        )
      }
    >
      <form onSubmit={handleSubmit} className="space-y-5">
        {error && (
          <Alert variant="destructive" role="alert">
            <AlertCircle className="h-5 w-5" />
            <AlertDescription className="text-base">{error}</AlertDescription>
          </Alert>
        )}
        <div className="space-y-2">
          <Label htmlFor="password" className="text-base">
            New password
          </Label>
          <PasswordInput
            id="password"
            autoComplete="new-password"
            placeholder={`At least ${MIN_LENGTH} characters`}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            minLength={MIN_LENGTH}
            autoFocus
            disabled={saving}
            className="h-12 text-base"
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="confirmPassword" className="text-base">
            Confirm new password
          </Label>
          <PasswordInput
            id="confirmPassword"
            autoComplete="new-password"
            placeholder="Re-enter it"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            required
            disabled={saving}
            className="h-12 text-base"
          />
        </div>
        <Button type="submit" className="h-12 w-full text-base font-semibold" disabled={saving}>
          {saving ? (
            <>
              <Loader2 className="h-5 w-5 animate-spin" />
              Saving...
            </>
          ) : (
            <>
              Update password
              <ArrowRight className="h-5 w-5" />
            </>
          )}
        </Button>
      </form>
    </AuthShell>
  )
}
