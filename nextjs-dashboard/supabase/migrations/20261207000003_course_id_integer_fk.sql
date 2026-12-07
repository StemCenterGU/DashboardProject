-- appointments.course_id and client_reports.course_id were uuid while courses.id is an integer,
-- so no appointment or report could ever reference a course and the analytics course filter
-- rejected every course id. Both columns were empty, so the type change loses nothing.
-- Afterwards: link existing appointments to their course using the course code at the start of
-- course_code / course_name / focus (e.g. "MATH141 Calculus 2"), and fill in course_code.

BEGIN;

ALTER TABLE appointments ALTER COLUMN course_id TYPE integer USING NULL;
ALTER TABLE appointments
  ADD CONSTRAINT appointments_course_id_fkey
  FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_appointments_course_id ON appointments(course_id);

ALTER TABLE client_reports ALTER COLUMN course_id TYPE integer USING NULL;
ALTER TABLE client_reports
  ADD CONSTRAINT client_reports_course_id_fkey
  FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE SET NULL;

UPDATE appointments a
SET course_id = c.id,
    course_code = c.code
FROM courses c
WHERE a.course_id IS NULL
  AND c.code = coalesce(
    nullif(upper(trim(a.course_code)), ''),
    substring(upper(trim(coalesce(nullif(trim(a.course_name), ''), a.focus, ''))) from '^([A-Z]{2,}[0-9]+[A-Z]?)(?:[^0-9A-Z]|$)'),
    substring(upper(trim(coalesce(nullif(trim(a.course_name), ''), a.focus, ''))) from '^([A-Z]{2,}[0-9]+)')
  );

COMMIT;
