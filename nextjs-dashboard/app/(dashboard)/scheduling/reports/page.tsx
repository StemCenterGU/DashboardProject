import { redirect } from "next/navigation"

// Appointment reports live under /reports; keep this old link working
export default async function ViewExistingReportsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const params = await searchParams
  const raw = params.appointmentId ?? params.appointment_id
  const appointmentId = Array.isArray(raw) ? raw[0] : raw
  redirect(appointmentId ? `/reports?appointment_id=${encodeURIComponent(appointmentId)}` : "/reports")
}
