CREATE TABLE capx_core.resource_votes (
  learner_id uuid NOT NULL REFERENCES capx_core.users,
  course_id text NOT NULL,
  course_version integer NOT NULL CHECK (course_version > 0),
  unit_id text NOT NULL,
  resource_id text NOT NULL,
  helpful boolean NOT NULL,
  difficulty text NOT NULL CHECK (difficulty IN ('too_easy','fits','too_hard')),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (learner_id, course_id, course_version, unit_id, resource_id)
);
CREATE INDEX vote_resource ON capx_core.resource_votes (course_id, course_version, unit_id, resource_id);

CREATE TABLE capx_core.resource_flags (
  learner_id uuid NOT NULL REFERENCES capx_core.users,
  course_id text NOT NULL,
  course_version integer NOT NULL CHECK (course_version > 0),
  unit_id text NOT NULL,
  resource_id text NOT NULL,
  reason text NOT NULL CHECK (reason IN ('incorrect','broken','unsafe','attribution')),
  at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (learner_id, course_id, course_version, unit_id, resource_id)
);
CREATE INDEX flag_resource ON capx_core.resource_flags (course_id, course_version, unit_id, resource_id);

CREATE TABLE capx_core.resource_flag_reviews (
  course_id text NOT NULL,
  course_version integer NOT NULL CHECK (course_version > 0),
  unit_id text NOT NULL,
  resource_id text NOT NULL,
  reviewer_id uuid NOT NULL REFERENCES capx_core.users,
  status text NOT NULL CHECK (status IN ('restored','hidden')),
  at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (course_id, course_version, unit_id, resource_id)
);

CREATE TABLE capx_core.unit_questions (
  id uuid PRIMARY KEY,
  learner_id uuid NOT NULL REFERENCES capx_core.users,
  course_id text NOT NULL,
  course_version integer NOT NULL CHECK (course_version > 0),
  unit_id text NOT NULL,
  resource_id text NOT NULL,
  anchor_second integer CHECK (anchor_second >= 0),
  body text NOT NULL CHECK (length(body) BETWEEN 5 AND 1200),
  at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);
CREATE INDEX questions_resource ON capx_core.unit_questions (course_id, course_version, unit_id, resource_id, at);

CREATE TABLE capx_core.unit_answers (
  id uuid PRIMARY KEY,
  question_id uuid NOT NULL REFERENCES capx_core.unit_questions,
  author_id uuid NOT NULL REFERENCES capx_core.users,
  body text NOT NULL CHECK (length(body) BETWEEN 5 AND 1200),
  accepted boolean NOT NULL DEFAULT false,
  at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);
CREATE UNIQUE INDEX accepted_answer ON capx_core.unit_answers (question_id) WHERE accepted AND deleted_at IS NULL;
