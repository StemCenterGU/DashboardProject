'use client'

import { useState, useEffect, useRef } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Checkbox } from '@/components/ui/checkbox'
import { RichTextEditor } from './RichTextEditor'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Save, Send } from 'lucide-react'
import { toast } from 'sonner'

interface FocusOption {
  option_id: string
  category: string
  option_text: string
  display_order: number
}

interface ClientReportFormProps {
  appointmentId?: string
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  initialData?: any
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  onSave: (data: any) => Promise<void>
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  onSubmit: (data: any) => Promise<void>
  readOnly?: boolean
}

const today = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

const emptyForm = (appointmentId?: string) => ({
  appointment_id: appointmentId || '',
  client_name: '',
  report_date: today(),
  location: '',
  staff_resource_id: '',
  staff_resource_name: '',
  actual_appointment_length: '' as string | number,
  missing_information: [] as string[],
  department: '',
  course_id: '',
  instructor: '',
  email_automation_enabled: false,
  advisor_email: '',
  broad_appointment_focus: [] as string[],
  resources_utilized: [] as string[],
  wrc_detailed_focus: [] as string[],
  wrc_student_categories: [] as string[],
  gannon_101_credit: '',
  shared_notes: '',
  confidential_notes: '',
  email_recipients: {
    client: false,
    staff: false,
    resource: false,
  },
  attachment_paths: [] as string[],
})

type FormState = ReturnType<typeof emptyForm>

// Database rows contain nulls and joined objects; keep only form fields with safe defaults
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function fromReport(report: any): FormState {
  const base = emptyForm()
  const str = (v: unknown) => (v === null || v === undefined ? '' : String(v))
  const arr = (v: unknown) => (Array.isArray(v) ? v.map(String) : [])
  const r = report.email_recipients ?? {}
  return {
    appointment_id: str(report.appointment_id),
    client_name: str(report.client_name),
    report_date: str(report.report_date).slice(0, 10) || base.report_date,
    location: str(report.location),
    staff_resource_id: str(report.staff_resource_id),
    staff_resource_name: str(report.staff_resource_name),
    actual_appointment_length: str(report.actual_appointment_length),
    missing_information: arr(report.missing_information),
    department: str(report.department),
    course_id: str(report.course_id),
    instructor: str(report.instructor),
    email_automation_enabled: report.email_automation_enabled === true,
    advisor_email: str(report.advisor_email),
    broad_appointment_focus: arr(report.broad_appointment_focus),
    resources_utilized: arr(report.resources_utilized),
    wrc_detailed_focus: arr(report.wrc_detailed_focus),
    wrc_student_categories: arr(report.wrc_student_categories),
    gannon_101_credit: str(report.gannon_101_credit),
    shared_notes: str(report.shared_notes),
    confidential_notes: str(report.confidential_notes),
    email_recipients: { client: r.client === true, staff: r.staff === true, resource: r.resource === true },
    attachment_paths: arr(report.attachment_paths),
  }
}

export function ClientReportForm({
  appointmentId,
  initialData,
  onSave,
  onSubmit,
  readOnly = false,
}: ClientReportFormProps) {
  const [loading, setLoading] = useState(false)
  const busy = useRef(false)
  const [focusOptions, setFocusOptions] = useState<Record<string, FocusOption[]>>({})

  // Form state
  const [formData, setFormData] = useState<FormState>(() =>
    initialData ? fromReport(initialData) : emptyForm(appointmentId)
  )

  // Load focus options from API
  useEffect(() => {
    const fetchFocusOptions = async () => {
      try {
        const response = await fetch('/api/reports/focus-options')
        if (response.ok) {
          const data = await response.json()
          setFocusOptions(data.options || {})
        }
      } catch (error) {
        console.error('Failed to fetch focus options:', error)
      }
    }
    fetchFocusOptions()
  }, [])

  // Load appointment data if creating from appointment
  useEffect(() => {
    const fetchAppointmentData = async () => {
      if (appointmentId && !initialData) {
        try {
          const response = await fetch(
            `/api/scheduling/appointments?appointment_id=${encodeURIComponent(appointmentId)}`
          )
          if (response.ok) {
            const data = await response.json()
            // Only use the matching appointment, never whatever happens to be first in the list
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const apt = (data.appointments ?? []).find((a: any) => a.appointment_id === appointmentId)
            if (apt) {
              setFormData((prev) => ({
                ...prev,
                client_name: prev.client_name || apt.student_name || '',
                report_date: (apt.appointment_date || apt.start_time || '').slice(0, 10) || prev.report_date,
                staff_resource_id: prev.staff_resource_id || apt.tutor_id || '',
                staff_resource_name: prev.staff_resource_name || apt.tutor_name || '',
                location:
                  prev.location ||
                  (typeof apt.is_online === 'boolean' ? (apt.is_online ? 'Online' : 'In-Person') : ''),
              }))
            }
          }
        } catch (error) {
          console.error('Failed to fetch appointment data:', error)
        }
      }
    }
    fetchAppointmentData()
  }, [appointmentId, initialData])

  // Reload the form when a (re)fetched report arrives
  useEffect(() => {
    if (initialData) {
      setFormData(fromReport(initialData))
    }
  }, [initialData])

  const handleCheckboxChange = (field: string, optionId: string, checked: boolean) => {
    setFormData((prev) => {
      const currentValues = prev[field as keyof typeof prev] as string[]
      return {
        ...prev,
        [field]: checked
          ? [...currentValues, optionId]
          : currentValues.filter((id) => id !== optionId),
      }
    })
  }

  const validate = (): string | null => {
    if (!formData.client_name.trim()) return 'Client name is required'
    if (!formData.report_date) return 'Report date is required'
    const length = String(formData.actual_appointment_length).trim()
    if (length && (!/^\d+$/.test(length) || Number(length) > 1440)) {
      return 'Appointment length must be a whole number of minutes (0-1440)'
    }
    if (formData.email_automation_enabled && formData.advisor_email.trim() &&
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.advisor_email.trim())) {
      return 'Advisor email is not a valid email address'
    }
    return null
  }

  // One request at a time; the ref blocks double clicks before React re-renders
  const run = async (action: (data: FormState) => Promise<void>) => {
    if (busy.current || readOnly) return
    const problem = validate()
    if (problem) {
      toast.error(problem)
      return
    }
    busy.current = true
    setLoading(true)
    try {
      await action(formData)
    } catch {
      // The page shows the error message
    } finally {
      busy.current = false
      setLoading(false)
    }
  }

  const handleSave = () => run(onSave)
  const handleSubmit = () => run(onSubmit)

  return (
    <fieldset disabled={readOnly} className="space-y-6 min-w-0">
      {/* Basic Information */}
      <Card>
        <CardHeader>
          <CardTitle>Basic Information</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <Label htmlFor="client_name">Client Name *</Label>
              <Input
                id="client_name"
                value={formData.client_name}
                onChange={(e) => setFormData({ ...formData, client_name: e.target.value })}
                maxLength={200}
                required
              />
            </div>
            <div>
              <Label htmlFor="report_date">Report Date *</Label>
              <Input
                id="report_date"
                type="date"
                value={formData.report_date}
                onChange={(e) => setFormData({ ...formData, report_date: e.target.value })}
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <Label htmlFor="location">Location</Label>
              <Input
                id="location"
                value={formData.location}
                onChange={(e) => setFormData({ ...formData, location: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="actual_appointment_length">Actual Appointment Length (minutes)</Label>
              <Input
                id="actual_appointment_length"
                type="number"
                min={0}
                max={1440}
                step={1}
                value={formData.actual_appointment_length}
                onChange={(e) => setFormData({ ...formData, actual_appointment_length: e.target.value })}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <Label htmlFor="department">Department</Label>
              <Input
                id="department"
                value={formData.department}
                onChange={(e) => setFormData({ ...formData, department: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="instructor">Instructor</Label>
              <Input
                id="instructor"
                value={formData.instructor}
                onChange={(e) => setFormData({ ...formData, instructor: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="gannon_101_credit">Gannon 101 Credit</Label>
              <Input
                id="gannon_101_credit"
                value={formData.gannon_101_credit}
                onChange={(e) => setFormData({ ...formData, gannon_101_credit: e.target.value })}
              />
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Missing Information */}
      {focusOptions.missing_info && (
        <Card>
          <CardHeader>
            <CardTitle>Missing Information</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {focusOptions.missing_info.map((option) => (
                <div key={option.option_id} className="flex items-center space-x-2">
                  <Checkbox
                    id={`missing-${option.option_id}`}
                    checked={formData.missing_information.includes(option.option_id)}
                    onCheckedChange={(checked) =>
                      handleCheckboxChange('missing_information', option.option_id, checked as boolean)
                    }
                  />
                  <Label htmlFor={`missing-${option.option_id}`} className="text-sm font-normal">
                    {option.option_text}
                  </Label>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Broad Appointment Focus */}
      {focusOptions.broad_focus && (
        <Card>
          <CardHeader>
            <CardTitle>Broad Appointment Focus</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {focusOptions.broad_focus.map((option) => (
                <div key={option.option_id} className="flex items-center space-x-2">
                  <Checkbox
                    id={`broad-${option.option_id}`}
                    checked={formData.broad_appointment_focus.includes(option.option_id)}
                    onCheckedChange={(checked) =>
                      handleCheckboxChange('broad_appointment_focus', option.option_id, checked as boolean)
                    }
                  />
                  <Label htmlFor={`broad-${option.option_id}`} className="text-sm font-normal">
                    {option.option_text}
                  </Label>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Equipment / Resources Utilized */}
      {focusOptions.resources && (
        <Card>
          <CardHeader>
            <CardTitle>Equipment / Resources Utilized</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {focusOptions.resources.map((option) => (
                <div key={option.option_id} className="flex items-center space-x-2">
                  <Checkbox
                    id={`resources-${option.option_id}`}
                    checked={formData.resources_utilized.includes(option.option_id)}
                    onCheckedChange={(checked) =>
                      handleCheckboxChange('resources_utilized', option.option_id, checked as boolean)
                    }
                  />
                  <Label htmlFor={`resources-${option.option_id}`} className="text-sm font-normal">
                    {option.option_text}
                  </Label>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* WRC Detailed Focus */}
      {focusOptions.wrc_detailed && (
        <Card>
          <CardHeader>
            <CardTitle>WRC Detailed Focus (Check All That Apply)</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {focusOptions.wrc_detailed.map((option) => (
                <div key={option.option_id} className="flex items-center space-x-2">
                  <Checkbox
                    id={`wrc-${option.option_id}`}
                    checked={formData.wrc_detailed_focus.includes(option.option_id)}
                    onCheckedChange={(checked) =>
                      handleCheckboxChange('wrc_detailed_focus', option.option_id, checked as boolean)
                    }
                  />
                  <Label htmlFor={`wrc-${option.option_id}`} className="text-sm font-normal">
                    {option.option_text}
                  </Label>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* WRC Student Categories */}
      {focusOptions.wrc_categories && (
        <Card>
          <CardHeader>
            <CardTitle>WRC Student Categories (Check All That Apply)</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              {focusOptions.wrc_categories.map((option) => (
                <div key={option.option_id} className="flex items-center space-x-2">
                  <Checkbox
                    id={`cat-${option.option_id}`}
                    checked={formData.wrc_student_categories.includes(option.option_id)}
                    onCheckedChange={(checked) =>
                      handleCheckboxChange('wrc_student_categories', option.option_id, checked as boolean)
                    }
                  />
                  <Label htmlFor={`cat-${option.option_id}`} className="text-sm font-normal">
                    {option.option_text}
                  </Label>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Shared Notes */}
      <Card>
        <CardHeader>
          <CardTitle>Shared Notes (Visible to Client and Staff)</CardTitle>
        </CardHeader>
        <CardContent>
          <RichTextEditor
            content={formData.shared_notes}
            onChange={(html) => setFormData((prev) => ({ ...prev, shared_notes: html }))}
            placeholder="Enter notes that can be shared with the client..."
            readOnly={readOnly}
          />
        </CardContent>
      </Card>

      {/* Confidential Notes */}
      <Card>
        <CardHeader>
          <CardTitle>Confidential Notes (Staff Only)</CardTitle>
        </CardHeader>
        <CardContent>
          <RichTextEditor
            content={formData.confidential_notes}
            onChange={(html) => setFormData((prev) => ({ ...prev, confidential_notes: html }))}
            placeholder="Enter confidential notes visible only to staff..."
            readOnly={readOnly}
          />
        </CardContent>
      </Card>

      {/* Email Settings */}
      <Card>
        <CardHeader>
          <CardTitle>Email Settings</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center space-x-2">
            <Checkbox
              id="email_automation_enabled"
              checked={formData.email_automation_enabled}
              onCheckedChange={(checked) =>
                setFormData({ ...formData, email_automation_enabled: checked as boolean })
              }
            />
            <Label htmlFor="email_automation_enabled">Enable Email Automation</Label>
          </div>

          {formData.email_automation_enabled && (
            <>
              <div>
                <Label htmlFor="advisor_email">Advisor Email</Label>
                <Input
                  id="advisor_email"
                  type="email"
                  value={formData.advisor_email}
                  onChange={(e) => setFormData({ ...formData, advisor_email: e.target.value })}
                />
              </div>

              <div className="space-y-2">
                <Label>Send Email To:</Label>
                <div className="flex gap-4">
                  <div className="flex items-center space-x-2">
                    <Checkbox
                      id="email_client"
                      checked={formData.email_recipients.client}
                      onCheckedChange={(checked) =>
                        setFormData({
                          ...formData,
                          email_recipients: { ...formData.email_recipients, client: checked as boolean },
                        })
                      }
                    />
                    <Label htmlFor="email_client">Client</Label>
                  </div>
                  <div className="flex items-center space-x-2">
                    <Checkbox
                      id="email_staff"
                      checked={formData.email_recipients.staff}
                      onCheckedChange={(checked) =>
                        setFormData({
                          ...formData,
                          email_recipients: { ...formData.email_recipients, staff: checked as boolean },
                        })
                      }
                    />
                    <Label htmlFor="email_staff">Staff</Label>
                  </div>
                  <div className="flex items-center space-x-2">
                    <Checkbox
                      id="email_resource"
                      checked={formData.email_recipients.resource}
                      onCheckedChange={(checked) =>
                        setFormData({
                          ...formData,
                          email_recipients: { ...formData.email_recipients, resource: checked as boolean },
                        })
                      }
                    />
                    <Label htmlFor="email_resource">Resource</Label>
                  </div>
                </div>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {/* Action Buttons */}
      {!readOnly && (
        <div className="flex justify-end gap-3 sticky bottom-0 bg-background/95 backdrop-blur p-4 border-t">
          <Button type="button" variant="outline" onClick={handleSave} disabled={loading}>
            <Save className="h-4 w-4 mr-2" />
            {loading ? 'Saving...' : 'Save draft'}
          </Button>
          <Button type="button" onClick={handleSubmit} disabled={loading}>
            <Send className="h-4 w-4 mr-2" />
            Submit report
          </Button>
        </div>
      )}
    </fieldset>
  )
}
