CREATE TABLE capx_core.beacon_practice_attempts (
  id uuid PRIMARY KEY,
  learner_id uuid NOT NULL REFERENCES capx_core.users(id),
  course_id text NOT NULL,
  course_version integer NOT NULL CHECK (course_version > 0),
  unit_id text NOT NULL,
  idempotency_key uuid NOT NULL,
  response jsonb NOT NULL,
  feedback jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (learner_id, course_id, course_version, unit_id, idempotency_key)
);
CREATE INDEX beacon_practice_latest ON capx_core.beacon_practice_attempts
  (learner_id, course_id, course_version, unit_id, created_at DESC);
