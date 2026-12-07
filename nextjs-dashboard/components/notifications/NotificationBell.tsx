"use client"

import { useState, useEffect } from "react"
import { Bell } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { NotificationDropdown } from "./NotificationDropdown"
import { isPageUnloading } from "@/lib/page-unload"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"

export function NotificationBell() {
  const [unreadCount, setUnreadCount] = useState(0)
  const [open, setOpen] = useState(false)

  const fetchUnreadCount = async () => {
    try {
      const response = await fetch('/api/notifications/unread-count')
      if (response.ok) {
        const data = await response.json()
        setUnreadCount(data.unreadCount || 0)
      }
    } catch (error) {
      if (!isPageUnloading()) console.error('Failed to fetch unread count:', error)
    }
  }

  useEffect(() => {
    // Initial fetch
    fetchUnreadCount()

    // Poll every 30 seconds while the tab is visible
    const interval = setInterval(() => {
      if (document.visibilityState === 'visible') fetchUnreadCount()
    }, 30000)

    return () => clearInterval(interval)
  }, [])

  // count = how many were just marked read, or 'all'
  const handleNotificationsRead = (count: number | 'all') => {
    setUnreadCount((prev) => (count === 'all' ? 0 : Math.max(0, prev - count)))
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          className="relative"
          aria-label={unreadCount > 0 ? `Notifications, ${unreadCount} unread` : 'Notifications'}
        >
          <Bell className="h-5 w-5" />
          {unreadCount > 0 && (
            <Badge
              className="absolute -top-1 -right-1 h-5 min-w-5 px-1 flex items-center justify-center bg-primary text-primary-foreground text-xs border-transparent hover:bg-primary"
            >
              {unreadCount > 9 ? '9+' : unreadCount}
            </Badge>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-96 p-0" align="end">
        <NotificationDropdown
          onClose={() => setOpen(false)}
          onNotificationsRead={handleNotificationsRead}
        />
      </PopoverContent>
    </Popover>
  )
}
