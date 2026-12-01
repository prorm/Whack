-- Staged AI pipeline: validated output cache, per-invocation provenance and durable per-stage runs.
CREATE TABLE IF NOT EXISTS capx_intel.ai_cache (
  cache_key text PRIMARY KEY CHECK (cache_key ~ '^[a-f0-9]{64}$'),
  stage text NOT NULL,
  model text NOT NULL,
  prompt_version text NOT NULL,
  output jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS capx_intel.ai_invocations (
  id text PRIMARY KEY,
  stage text NOT NULL,
  prompt_id text NOT NULL,
  prompt_version text NOT NULL,
  prompt_hash text NOT NULL,
  model text,
  location text,
  mode text NOT NULL CHECK (mode IN ('live', 'cached', 'fixture', 'unavailable')),
  status text NOT NULL CHECK (status IN ('succeeded', 'rejected', 'unavailable', 'failed')),
  course_id text,
  job_id text,
  input_hash text NOT NULL,
  output_hash text,
  cache_key text,
  validation jsonb NOT NULL DEFAULT '{}'::jsonb,
  usage jsonb NOT NULL DEFAULT '{}'::jsonb,
  reservations jsonb NOT NULL DEFAULT '[]'::jsonb,
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  latency_ms integer CHECK (latency_ms >= 0),
  reason text,
  redaction_categories jsonb NOT NULL DEFAULT '[]'::jsonb,
  injection_flags jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS capx_intel_ai_invocations_created ON capx_intel.ai_invocations (created_at DESC);
CREATE INDEX IF NOT EXISTS capx_intel_ai_invocations_job ON capx_intel.ai_invocations (job_id);

CREATE TABLE IF NOT EXISTS capx_intel.stage_runs (
  job_id text NOT NULL REFERENCES capx_intel.jobs(id) ON DELETE CASCADE,
  stage text NOT NULL,
  role_version integer NOT NULL,
  status text NOT NULL CHECK (status IN ('pending', 'running', 'succeeded', 'rejected', 'unavailable', 'failed', 'stale')),
  mode text CHECK (mode IN ('live', 'cached', 'fixture', 'unavailable')),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  lease_token text,
  lease_until timestamptz,
  invocation_id text,
  output jsonb,
  detail text,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (job_id, stage)
);

INSERT INTO capx_intel.feature_flags (name, enabled) VALUES ('ai_stages', true) ON CONFLICT (name) DO NOTHING;
