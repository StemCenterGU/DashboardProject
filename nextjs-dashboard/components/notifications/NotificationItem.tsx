"use client"

import { useRouter } from "next/navigation"
import { Clock, CheckCircle2, XCircle, Bell, Calendar } from "lucide-react"
import { formatDistanceToNow } from "date-fns"

interface Notification {
  notification_id: string
  type: string
  title: string
  message: string
  link?: string
  read: boolean
  created_at: string
}

interface NotificationItemProps {
  notification: Notification
  onMarkAsRead: (id: string) => void
  onClose: () => void
}

export function NotificationItem({ notification, onMarkAsRead, onClose }: NotificationItemProps) {
  const router = useRouter()

  const getIcon = (type: string) => {
    switch (type) {
      case 'schedule_submitted':
        return <Clock className="h-4 w-4 text-muted-foreground" />
      case 'schedule_approved':
        return <CheckCircle2 className="h-4 w-4 text-primary" />
      case 'schedule_rejected':
        return <XCircle className="h-4 w-4 text-destructive" />
      case 'schedule_reminder':
        return <Calendar className="h-4 w-4 text-primary" />
      default:
        return <Bell className="h-4 w-4 text-muted-foreground" />
    }
  }

  // Only follow links inside this app ("/path"), never external or javascript: URLs
  const safeLink =
    notification.link && /^\/(?!\/)/.test(notification.link) && !/[\\\s]/.test(notification.link)
      ? notification.link
      : null

  const handleClick = () => {
    if (!notification.read) {
      onMarkAsRead(notification.notification_id)
    }
    if (safeLink) {
      router.push(safeLink)
      onClose()
    }
  }

  const getTimeAgo = (dateString: string) => {
    try {
      return formatDistanceToNow(new Date(dateString), { addSuffix: true })
    } catch {
      return 'Recently'
    }
  }

  return (
    <div
      role="button"
      tabIndex={0}
      className={`p-4 hover:bg-muted transition-colors cursor-pointer focus:outline-none focus-visible:bg-muted ${
        !notification.read ? 'bg-brand-50/60' : ''
      }`}
      onClick={handleClick}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          handleClick()
        }
      }}
    >
      <div className="flex items-start gap-3">
        <div className="mt-0.5">{getIcon(notification.type)}</div>
        <div className="flex-1 min-w-0">
          <div className="flex items-start justify-between gap-2">
            <p className={`text-sm ${!notification.read ? 'font-semibold text-foreground' : 'font-medium text-muted-foreground'}`}>
              {notification.title}
            </p>
            {!notification.read && (
              <div className="h-2 w-2 rounded-full bg-primary flex-shrink-0 mt-1.5" aria-label="Unread" />
            )}
          </div>
          <p className="text-sm text-muted-foreground mt-0.5 line-clamp-2">{notification.message}</p>
          <p className="text-xs text-muted-foreground mt-1">{getTimeAgo(notification.created_at)}</p>
        </div>
      </div>
    </div>
  )
}
