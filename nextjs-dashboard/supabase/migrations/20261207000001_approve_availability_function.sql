-- Final approval of an availability proposal, in one transaction:
-- lock the proposal, check its status, replace the tutor's live availability
-- with the proposal's hours, mark it approved and log the event.
-- Called only by the API (service role) after it has checked the caller is an admin.
BEGIN;

CREATE OR REPLACE FUNCTION public.approve_availability_proposal(
  p_proposal_id uuid,
  p_approver uuid,
  p_note text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  p public.availability_proposals%ROWTYPE;
  v_slots jsonb;
  v_count integer;
BEGIN
  SELECT * INTO p FROM public.availability_proposals
  WHERE proposal_id = p_proposal_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'proposal_not_found';
  END IF;
  IF p.status NOT IN ('submitted', 'tutor_confirmed') THEN
    RAISE EXCEPTION 'proposal_bad_status:%', p.status;
  END IF;

  SELECT
    COALESCE(jsonb_agg(jsonb_build_object(
      'day_of_week', day_of_week,
      'hour', EXTRACT(HOUR FROM start_time)::int,
      'slot_type', slot_type
    ) ORDER BY day_of_week, start_time), '[]'::jsonb),
    COUNT(*)
  INTO v_slots, v_count
  FROM public.availability_proposal_slots
  WHERE proposal_id = p_proposal_id;

  IF v_count = 0 THEN
    RAISE EXCEPTION 'proposal_empty';
  END IF;

  DELETE FROM public.tutor_availability WHERE tutor_id = p.tutor_id;

  INSERT INTO public.tutor_availability
    (tutor_id, day_of_week, start_time, end_time, is_available, slot_type, approved_at, approved_by)
  SELECT p.tutor_id, day_of_week, start_time, end_time, true, slot_type, now(), p_approver
  FROM public.availability_proposal_slots
  WHERE proposal_id = p_proposal_id;

  UPDATE public.availability_proposals
  SET status = 'approved',
      approved_at = now(),
      approved_by = p_approver,
      admin_note = COALESCE(NULLIF(p_note, ''), admin_note),
      updated_at = now()
  WHERE proposal_id = p_proposal_id;

  INSERT INTO public.availability_proposal_events
    (proposal_id, actor_user_id, actor_side, action, from_status, to_status, version, note, slots)
  VALUES
    (p_proposal_id, p_approver, 'admin', 'approved', p.status, 'approved', p.version, NULLIF(p_note, ''), v_slots);

  RETURN jsonb_build_object('tutor_id', p.tutor_id, 'hours', v_count, 'from_status', p.status);
END;
$$;

REVOKE ALL ON FUNCTION public.approve_availability_proposal(uuid, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.approve_availability_proposal(uuid, uuid, text) TO service_role;

COMMIT;
