CREATE TABLE capx_core.beacon_assignment_revisions (
  id uuid PRIMARY KEY,
  learner_id uuid NOT NULL REFERENCES capx_core.users(id),
  course_id text NOT NULL,
  course_version integer NOT NULL CHECK (course_version > 0),
  revision integer NOT NULL CHECK (revision > 0),
  document jsonb NOT NULL,
  document_hash text NOT NULL,
  status text NOT NULL CHECK (status IN ('submitted', 'passed', 'changes_requested')),
  reviewer_id uuid REFERENCES capx_core.users(id),
  feedback text,
  submitted_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz,
  UNIQUE (learner_id, course_id, course_version, revision)
);
