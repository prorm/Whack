ALTER TABLE capx_core.trials ADD COLUMN archived_at timestamptz;
ALTER TABLE capx_core.users ADD COLUMN role_version integer NOT NULL DEFAULT 1 CHECK (role_version > 0);

CREATE TABLE capx_core.enrollments (
  learner_id uuid NOT NULL REFERENCES capx_core.users,
  course_id text NOT NULL,
  course_version integer NOT NULL CHECK (course_version > 0),
  enrolled_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (learner_id, course_id)
);

CREATE TABLE capx_core.unit_progress (
  learner_id uuid NOT NULL REFERENCES capx_core.users,
  course_id text NOT NULL,
  course_version integer NOT NULL CHECK (course_version > 0),
  unit_id text NOT NULL,
  lane text NOT NULL CHECK (lane IN ('watch', 'read', 'explain', 'practice')),
  opened_resource_ids text[] NOT NULL DEFAULT '{}',
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (learner_id, course_id, course_version, unit_id)
);

CREATE TABLE capx_core.checkpoint_attempts (
  id uuid PRIMARY KEY,
  learner_id uuid NOT NULL REFERENCES capx_core.users,
  course_id text NOT NULL,
  course_version integer NOT NULL CHECK (course_version > 0),
  unit_id text NOT NULL,
  checkpoint_id text NOT NULL,
  answers jsonb NOT NULL,
  result jsonb NOT NULL,
  attempt_key text NOT NULL,
  at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (learner_id, attempt_key)
);
CREATE INDEX checkpoint_learner_unit ON capx_core.checkpoint_attempts (learner_id, course_id, course_version, unit_id, at);

CREATE TABLE capx_core.learner_notes (
  learner_id uuid NOT NULL REFERENCES capx_core.users,
  course_id text NOT NULL,
  unit_id text NOT NULL,
  note text NOT NULL CHECK (length(note) <= 8000),
  version integer NOT NULL CHECK (version > 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (learner_id, course_id, unit_id)
);

CREATE TABLE capx_core.review_settings (
  learner_id uuid PRIMARY KEY REFERENCES capx_core.users,
  desired_retention double precision NOT NULL CHECK (desired_retention BETWEEN .80 AND .95),
  daily_limit integer NOT NULL CHECK (daily_limit BETWEEN 10 AND 15)
);

CREATE TABLE capx_core.review_cards (
  id uuid PRIMARY KEY,
  learner_id uuid NOT NULL REFERENCES capx_core.users,
  concept_id text NOT NULL,
  state jsonb NOT NULL,
  due_at timestamptz NOT NULL,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  UNIQUE (learner_id, concept_id)
);
CREATE INDEX review_cards_due ON capx_core.review_cards (learner_id, due_at);

CREATE TABLE capx_core.review_events (
  learner_id uuid NOT NULL REFERENCES capx_core.users,
  card_id uuid NOT NULL REFERENCES capx_core.review_cards ON DELETE CASCADE,
  event_id text NOT NULL,
  rating integer NOT NULL CHECK (rating BETWEEN 1 AND 4),
  answer_correct boolean NOT NULL,
  state jsonb NOT NULL,
  at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (learner_id, event_id)
);
CREATE INDEX review_events_daily ON capx_core.review_events (learner_id, at);

CREATE TABLE capx_core.invitations (
  id uuid PRIMARY KEY,
  employer_id uuid NOT NULL REFERENCES capx_core.users,
  learner_id uuid NOT NULL REFERENCES capx_core.users,
  org_id text NOT NULL REFERENCES capx_core.organizations,
  role_id text NOT NULL,
  proposed_at timestamptz NOT NULL,
  message text NOT NULL CHECK (length(message) <= 1200),
  created_at timestamptz NOT NULL DEFAULT now()
);
