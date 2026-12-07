-- Approving a "delete" change could not delete the tutor_availability row:
-- original_slot_id is ON DELETE SET NULL, but check_original_slot required it to
-- stay NOT NULL for modify/delete, so Postgres rejected the delete.
-- Allow modify/delete rows to lose their link once the slot is gone (request history
-- is kept). The API still requires original_slot_id when a change is created.
BEGIN;

ALTER TABLE public.schedule_change_slots DROP CONSTRAINT IF EXISTS check_original_slot;
ALTER TABLE public.schedule_change_slots ADD CONSTRAINT check_original_slot CHECK (
  ((action)::text = 'add' AND original_slot_id IS NULL)
  OR (action)::text IN ('modify', 'delete')
);

COMMIT;
