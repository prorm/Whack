CREATE SCHEMA IF NOT EXISTS capx_intel;

CREATE TABLE IF NOT EXISTS capx_intel.roles (
  id text PRIMARY KEY,
  org_id text NOT NULL,
  company_name text NOT NULL,
  demo boolean NOT NULL DEFAULT false,
  version integer NOT NULL CHECK (version > 0),
  published_version integer CHECK (published_version > 0),
  course_id text UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS intel_role_org ON capx_intel.roles (org_id, id);

CREATE TABLE IF NOT EXISTS capx_intel.role_versions (
  role_id text NOT NULL REFERENCES capx_intel.roles(id) ON DELETE CASCADE,
  version integer NOT NULL CHECK (version > 0),
  title text NOT NULL,
  status text NOT NULL CHECK (status IN ('draft', 'confirmed', 'published', 'archived')),
  source_hash text NOT NULL,
  work_profile jsonb NOT NULL,
  compilation jsonb NOT NULL,
  change_summary jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (role_id, version)
);

CREATE TABLE IF NOT EXISTS capx_intel.courses (
  id text PRIMARY KEY,
  role_id text NOT NULL UNIQUE REFERENCES capx_intel.roles(id) ON DELETE CASCADE,
  version integer NOT NULL CHECK (version > 0),
  published_version integer CHECK (published_version > 0)
);
CREATE TABLE IF NOT EXISTS capx_intel.course_versions (
  course_id text NOT NULL REFERENCES capx_intel.courses(id) ON DELETE CASCADE,
  version integer NOT NULL CHECK (version > 0),
  role_id text NOT NULL,
  role_version integer NOT NULL,
  status text NOT NULL CHECK (status IN ('draft', 'published', 'stale', 'archived')),
  document jsonb NOT NULL,
  published_at timestamptz,
  PRIMARY KEY (course_id, version),
  UNIQUE (role_id, role_version),
  FOREIGN KEY (role_id, role_version) REFERENCES capx_intel.role_versions(role_id, version) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS capx_intel.checkpoints (
  course_id text NOT NULL,
  course_version integer NOT NULL,
  unit_id text NOT NULL,
  id text NOT NULL,
  spec jsonb NOT NULL,
  PRIMARY KEY (course_id, course_version, unit_id),
  UNIQUE (course_id, course_version, id),
  FOREIGN KEY (course_id, course_version) REFERENCES capx_intel.course_versions(course_id, version) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS capx_intel.gates (
  id text PRIMARY KEY,
  role_id text NOT NULL,
  role_version integer NOT NULL,
  kind text NOT NULL CHECK (kind IN ('G1', 'G2', 'G3', 'G4', 'G5')),
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  status text NOT NULL CHECK (status IN ('pending', 'approved', 'changes_requested', 'rejected')),
  title text NOT NULL,
  summary text NOT NULL,
  review_payload jsonb NOT NULL,
  subject_hash text NOT NULL,
  applicable boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (role_id, role_version, kind),
  FOREIGN KEY (role_id, role_version) REFERENCES capx_intel.role_versions(role_id, version) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS capx_intel.gate_decisions (
  gate_id text NOT NULL REFERENCES capx_intel.gates(id) ON DELETE CASCADE,
  gate_version integer NOT NULL,
  actor_id text NOT NULL,
  decision text NOT NULL CHECK (decision IN ('approved', 'changes_requested', 'rejected')),
  comment text NOT NULL,
  subject_hash text NOT NULL,
  decided_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (gate_id, gate_version)
);

CREATE TABLE IF NOT EXISTS capx_intel.jobs (
  id text PRIMARY KEY,
  role_id text NOT NULL,
  role_version integer NOT NULL,
  stage text NOT NULL,
  status text NOT NULL CHECK (status IN ('queued','running','review','paused','failed','dead_letter','cancelled','published')),
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  attempts integer NOT NULL DEFAULT 0,
  available_at timestamptz NOT NULL DEFAULT now(),
  lease_until timestamptz,
  lease_token text,
  detail text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (role_id, role_version),
  FOREIGN KEY (role_id, role_version) REFERENCES capx_intel.role_versions(role_id, version) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS intel_job_ready ON capx_intel.jobs (status, available_at, lease_until);

CREATE TABLE IF NOT EXISTS capx_intel.runs (
  id text PRIMARY KEY,
  job_id text REFERENCES capx_intel.jobs(id) ON DELETE CASCADE,
  actor text NOT NULL,
  stage text NOT NULL,
  status text NOT NULL,
  prompt_version text NOT NULL,
  input_hash text NOT NULL,
  output_ref text,
  duration_ms integer CHECK (duration_ms >= 0),
  detail text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS capx_intel.resource_catalog (
  id text PRIMARY KEY,
  document jsonb NOT NULL,
  status text NOT NULL CHECK (status IN ('draft','published','unavailable')),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS capx_intel.resource_placements (
  course_id text NOT NULL,
  course_version integer NOT NULL,
  unit_id text NOT NULL,
  resource_id text NOT NULL REFERENCES capx_intel.resource_catalog(id),
  rank integer NOT NULL CHECK (rank > 0),
  approved_document jsonb NOT NULL,
  PRIMARY KEY (course_id, course_version, unit_id, resource_id),
  FOREIGN KEY (course_id, course_version) REFERENCES capx_intel.course_versions(course_id,version) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS capx_intel.source_opt_outs (
  url text PRIMARY KEY,
  reason text NOT NULL,
  actor_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS capx_intel.feature_flags (
  name text PRIMARY KEY,
  enabled boolean NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
