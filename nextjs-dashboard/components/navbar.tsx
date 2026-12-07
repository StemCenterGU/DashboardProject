"use client"

import { useState, useEffect } from "react"
import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import { supabase } from "@/lib/supabase"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import {
  LogOut,
  User,
  Settings,
  Users,
  CalendarClock,
  ClipboardList,
  FileText,
  UserPlus,
  Wrench,
  Menu,
  X,
  Code2,
  ChevronDown,
} from "lucide-react"
import { NotificationBell } from "@/components/notifications/NotificationBell"
import { canAccessPage, getHomePath, getRoleDisplayName, hasPermission } from "@/lib/roles"
import { cn } from "@/lib/utils"
import { isPageUnloading } from "@/lib/page-unload"

type NavUser = { email?: string; full_name?: string; role: string | null } | null

const MAIN_LINKS = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/scheduling", label: "Scheduling" },
  { href: "/calendar", label: "Calendar" },
  { href: "/charts", label: "Analytics" },
  { href: "/tutor-schedules", label: "Tutor Schedules" },
  { href: "/availability", label: "My Availability" },
  { href: "/reports", label: "Reports" },
]

const ADMIN_LINKS = [
  { href: "/admin/users", label: "User Management", icon: Users },
  { href: "/admin/availability", label: "Availability Approvals", icon: CalendarClock, permission: "APPROVE_SCHEDULE_REQUESTS" as const },
  { href: "/admin/form-setup", label: "Appointment Forms", icon: ClipboardList },
  { href: "/admin/report-options", label: "Client Report Forms", icon: FileText },
  { href: "/admin/registration-setup", label: "Registration Forms", icon: UserPlus },
  { href: "/replica", label: "Replica", icon: Code2 },
]

function isActive(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`)
}

export function Navbar() {
  const router = useRouter()
  const pathname = usePathname() || ""
  const [user, setUser] = useState<NavUser>(null)
  const [mounted, setMounted] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)

  useEffect(() => {
    setMounted(true)
  }, [])

  // Close the mobile menu on navigation
  useEffect(() => {
    setMobileOpen(false)
  }, [pathname])

  useEffect(() => {
    let cancelled = false
    const fetchUser = async () => {
      try {
        const { data: { session } } = await supabase.auth.getSession()
        if (!session?.user) {
          if (!cancelled) setUser(null)
          return
        }
        // Role always comes from the server (users table)
        const response = await fetch("/api/user-info")
        const data = response.ok ? await response.json() : null
        if (cancelled) return
        setUser(
          data ?? {
            email: session.user.email,
            full_name: session.user.user_metadata?.full_name || session.user.email,
            role: null, // unknown until the server confirms: only show links open to everyone
          }
        )
      } catch (error) {
        if (!cancelled && !isPageUnloading()) console.error("Error fetching user info:", error)
      }
    }

    fetchUser()
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session?.user) fetchUser()
      else setUser(null)
    })
    return () => {
      cancelled = true
      subscription.unsubscribe()
    }
  }, [])

  const handleLogout = async () => {
    try {
      const { error } = await supabase.auth.signOut()
      if (error) console.error("Logout error:", error)
      if (typeof window !== "undefined") localStorage.removeItem("user")
    } catch (err) {
      console.error("Logout error:", err)
    } finally {
      router.push("/login")
      router.refresh()
    }
  }

  const role = user?.role ?? null
  const mainLinks = MAIN_LINKS.filter((l) => canAccessPage(role, l.href))
  const adminLinks = ADMIN_LINKS.filter((l) =>
    l.permission ? hasPermission(role, l.permission) : canAccessPage(role, l.href)
  )
  const adminActive = adminLinks.some((l) => isActive(pathname, l.href))
  const displayName = user?.full_name || user?.email || "User"

  const linkClass = (active: boolean) =>
    cn(
      "rounded-md px-3 py-2 text-sm font-medium transition-colors",
      active ? "bg-accent text-accent-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground"
    )

  return (
    <nav className="sticky top-0 z-40 border-b bg-background">
      <div className="container mx-auto flex h-16 items-center justify-between gap-4 px-4">
        <div className="flex items-center gap-6">
          <Link href={getHomePath(role)} className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-md bg-primary text-xs font-semibold text-primary-foreground">
              GU
            </span>
            <span className="text-base font-semibold text-foreground">STEM Center</span>
          </Link>

          <div className="hidden lg:flex items-center gap-1">
            {mainLinks.map((l) => (
              <Link key={l.href} href={l.href} className={linkClass(isActive(pathname, l.href))}>
                {l.label}
              </Link>
            ))}
            {adminLinks.length > 0 && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button className={cn(linkClass(adminActive), "flex items-center gap-1")}>
                    <Wrench className="h-4 w-4" />
                    Admin
                    <ChevronDown className="h-3 w-3" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="w-56">
                  {adminLinks.map((l) => (
                    <DropdownMenuItem key={l.href} asChild>
                      <Link href={l.href} className="cursor-pointer">
                        <l.icon className="mr-2 h-4 w-4" />
                        {l.label}
                      </Link>
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </div>
        </div>

        {mounted ? (
          <div className="flex items-center gap-2">
            {user && <NotificationBell />}

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" className="relative h-9 w-9 rounded-full p-0" aria-label="Account menu">
                  <Avatar className="h-9 w-9">
                    <AvatarFallback className="bg-brand-100 text-brand-800 font-medium">
                      {displayName.charAt(0).toUpperCase()}
                    </AvatarFallback>
                  </Avatar>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent className="w-60" align="end" forceMount>
                <DropdownMenuLabel className="font-normal">
                  <div className="flex flex-col space-y-1">
                    <p className="text-sm font-medium leading-none">{displayName}</p>
                    {user?.email && <p className="text-xs leading-none text-muted-foreground">{user.email}</p>}
                    {role && <p className="pt-1 text-xs font-medium leading-none text-primary">{getRoleDisplayName(role)}</p>}
                  </div>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem asChild>
                  <Link href="/profile" className="cursor-pointer">
                    <User className="mr-2 h-4 w-4" />
                    Profile
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <Link href="/settings" className="cursor-pointer">
                    <Settings className="mr-2 h-4 w-4" />
                    Settings
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={handleLogout} className="cursor-pointer">
                  <LogOut className="mr-2 h-4 w-4" />
                  Log out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>

            <Button
              variant="ghost"
              size="icon"
              className="lg:hidden"
              aria-label={mobileOpen ? "Close menu" : "Open menu"}
              aria-expanded={mobileOpen}
              onClick={() => setMobileOpen((o) => !o)}
            >
              {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </Button>
          </div>
        ) : (
          <div className="h-9 w-9 rounded-full bg-muted" />
        )}
      </div>

      {mobileOpen && (
        <div className="border-t bg-background lg:hidden">
          <div className="container mx-auto flex flex-col gap-1 px-4 py-3">
            {mainLinks.map((l) => (
              <Link key={l.href} href={l.href} className={linkClass(isActive(pathname, l.href))}>
                {l.label}
              </Link>
            ))}
            {adminLinks.length > 0 && (
              <>
                <p className="px-3 pt-3 pb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Admin</p>
                {adminLinks.map((l) => (
                  <Link key={l.href} href={l.href} className={cn(linkClass(isActive(pathname, l.href)), "flex items-center gap-2")}>
                    <l.icon className="h-4 w-4" />
                    {l.label}
                  </Link>
                ))}
              </>
            )}
          </div>
        </div>
      )}
    </nav>
  )
}
