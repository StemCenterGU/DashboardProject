-- Tutor availability approval workflow
--
-- A tutor proposes a weekly schedule; an administrator reviews it and either
-- approves it or sends it back with changes; the tutor confirms (or edits and
-- resubmits); the administrator gives final approval. The approved proposal
-- becomes the tutor's live availability (tutor_availability).
--
-- Every hour is either:
--   fixed : committed, paid hours the tutor must attend (admin-approved, N per week)
--   open  : on-call hours; the tutor comes in only if a session is booked.
--           Tutors may open/close these themselves after approval.
BEGIN;

-- 1. Slot type on live availability (existing rows are on-call hours)
ALTER TABLE public.tutor_availability
  ADD COLUMN IF NOT EXISTS slot_type text NOT NULL DEFAULT 'open';
ALTER TABLE public.tutor_availability DROP CONSTRAINT IF EXISTS tutor_availability_slot_type_check;
ALTER TABLE public.tutor_availability
  ADD CONSTRAINT tutor_availability_slot_type_check CHECK (slot_type IN ('fixed', 'open'));

-- 2. Settings (single row)
CREATE TABLE IF NOT EXISTS public.scheduling_settings (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  required_fixed_hours_per_week numeric(4,1) NOT NULL DEFAULT 3
    CHECK (required_fixed_hours_per_week >= 0 AND required_fixed_hours_per_week <= 40),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES public.users(user_id) ON DELETE SET NULL
);
INSERT INTO public.scheduling_settings (id) VALUES (true) ON CONFLICT (id) DO NOTHING;

-- 3. Proposals
CREATE TABLE IF NOT EXISTS public.availability_proposals (
  proposal_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tutor_id uuid NOT NULL REFERENCES public.tutors(tutor_id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN (
    'draft',            -- tutor editing, not sent yet
    'submitted',        -- waiting for admin review
    'changes_proposed', -- admin edited and sent back; waiting for tutor
    'tutor_confirmed',  -- tutor accepted admin's version; waiting for final approval
    'approved',         -- final; applied to tutor_availability
    'withdrawn'         -- tutor cancelled before approval
  )),
  version integer NOT NULL DEFAULT 1,
  tutor_note text,
  admin_note text,
  created_by uuid REFERENCES public.users(user_id) ON DELETE SET NULL,
  submitted_at timestamptz,
  approved_at timestamptz,
  approved_by uuid REFERENCES public.users(user_id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- At most one proposal in progress per tutor
CREATE UNIQUE INDEX IF NOT EXISTS availability_proposals_one_open
  ON public.availability_proposals (tutor_id)
  WHERE status IN ('draft', 'submitted', 'changes_proposed', 'tutor_confirmed');
CREATE INDEX IF NOT EXISTS availability_proposals_status_idx ON public.availability_proposals (status);

-- 4. Proposed slots (whole hours; the current version of the proposal)
CREATE TABLE IF NOT EXISTS public.availability_proposal_slots (
  slot_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  proposal_id uuid NOT NULL REFERENCES public.availability_proposals(proposal_id) ON DELETE CASCADE,
  day_of_week integer NOT NULL CHECK (day_of_week BETWEEN 0 AND 6),
  start_time time NOT NULL,
  end_time time NOT NULL,
  slot_type text NOT NULL CHECK (slot_type IN ('fixed', 'open')),
  CHECK (end_time > start_time),
  UNIQUE (proposal_id, day_of_week, start_time)
);

-- 5. Event log: every step with who, what, note and a snapshot of the slots
CREATE TABLE IF NOT EXISTS public.availability_proposal_events (
  event_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  proposal_id uuid NOT NULL REFERENCES public.availability_proposals(proposal_id) ON DELETE CASCADE,
  actor_user_id uuid REFERENCES public.users(user_id) ON DELETE SET NULL,
  actor_side text NOT NULL CHECK (actor_side IN ('tutor', 'admin')),
  action text NOT NULL CHECK (action IN (
    'created', 'saved', 'submitted', 'changes_proposed', 'confirmed', 'approved', 'withdrawn'
  )),
  from_status text,
  to_status text NOT NULL,
  version integer NOT NULL,
  note text,
  slots jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS availability_proposal_events_proposal_idx
  ON public.availability_proposal_events (proposal_id, created_at);

-- 6. Row-level security. The API checks access in code and writes with the
--    service role; signed-in users may only read their own tutors' proposals
--    (full-access roles read everything). No direct client writes.
ALTER TABLE public.scheduling_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.availability_proposals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.availability_proposal_slots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.availability_proposal_events ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.scheduling_settings, public.availability_proposals,
  public.availability_proposal_slots, public.availability_proposal_events FROM anon;

CREATE POLICY scheduling_settings_read ON public.scheduling_settings
  FOR SELECT TO authenticated USING (true);

CREATE POLICY availability_proposals_read ON public.availability_proposals
  FOR SELECT TO authenticated
  USING (public.is_full_access() OR tutor_id::text IN (SELECT public.my_tutor_ids()));

CREATE POLICY availability_proposal_slots_read ON public.availability_proposal_slots
  FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.availability_proposals p
    WHERE p.proposal_id = availability_proposal_slots.proposal_id
      AND (public.is_full_access() OR p.tutor_id::text IN (SELECT public.my_tutor_ids()))
  ));

CREATE POLICY availability_proposal_events_read ON public.availability_proposal_events
  FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.availability_proposals p
    WHERE p.proposal_id = availability_proposal_events.proposal_id
      AND (public.is_full_access() OR p.tutor_id::text IN (SELECT public.my_tutor_ids()))
  ));

COMMIT;
