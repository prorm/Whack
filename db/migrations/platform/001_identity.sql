CREATE TABLE capx_core.users (
  id uuid PRIMARY KEY,
  email text NOT NULL UNIQUE CHECK (email = lower(email) AND length(email) <= 254),
  display_name text NOT NULL CHECK (length(display_name) BETWEEN 1 AND 120),
  password_hash text NOT NULL,
  role text NOT NULL CHECK (role IN ('learner', 'employer', 'mentor', 'admin')),
  scopes text[] NOT NULL DEFAULT '{}',
  demo boolean NOT NULL DEFAULT false,
  disabled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE capx_core.organizations (
  id text PRIMARY KEY,
  name text NOT NULL,
  demo boolean NOT NULL DEFAULT false
);

CREATE TABLE capx_core.memberships (
  user_id uuid NOT NULL REFERENCES capx_core.users,
  org_id text NOT NULL REFERENCES capx_core.organizations,
  PRIMARY KEY (user_id, org_id)
);

CREATE TABLE capx_core.mentor_assignments (
  mentor_id uuid NOT NULL REFERENCES capx_core.users,
  learner_id uuid NOT NULL REFERENCES capx_core.users,
  PRIMARY KEY (mentor_id, learner_id),
  CHECK (mentor_id <> learner_id)
);

CREATE TABLE capx_core.sessions (
  token_hash text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES capx_core.users,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  CHECK (expires_at > created_at)
);
CREATE INDEX sessions_user ON capx_core.sessions (user_id, expires_at);

CREATE TABLE capx_core.rate_limits (
  key text PRIMARY KEY,
  expires_at timestamptz NOT NULL,
  hits integer NOT NULL CHECK (hits > 0)
);
CREATE INDEX rate_limits_expiry ON capx_core.rate_limits (expires_at);

CREATE TABLE capx_core.audit_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor_id uuid REFERENCES capx_core.users,
  action text NOT NULL,
  subject_id text,
  details jsonb NOT NULL DEFAULT '{}',
  at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_actor_time ON capx_core.audit_events (actor_id, at DESC);
