import { redirect } from "next/navigation"

// New reports are created at /reports/new; keep this old link working
export default async function AddNewReportPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const params = await searchParams
  const raw = params.appointmentId ?? params.appointment_id
  const appointmentId = Array.isArray(raw) ? raw[0] : raw
  redirect(appointmentId ? `/reports/new?appointment_id=${encodeURIComponent(appointmentId)}` : "/reports/new")
}
