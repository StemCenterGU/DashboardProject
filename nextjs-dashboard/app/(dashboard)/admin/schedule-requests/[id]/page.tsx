import { redirect } from 'next/navigation'

// One-shot schedule change requests were replaced by the availability
// approval workflow (tutor proposes, admin reviews, tutor confirms, admin approves).
export default function ScheduleRequestsMovedPage() {
  redirect('/admin/availability')
}
