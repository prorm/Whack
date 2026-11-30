CREATE SCHEMA IF NOT EXISTS capx_intel;

CREATE TABLE IF NOT EXISTS capx_intel.provider_controls (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  worker_reservation_id text,
  worker_expires_at timestamptz,
  halted_reason text,
  CHECK ((worker_reservation_id IS NULL) = (worker_expires_at IS NULL))
);

INSERT INTO capx_intel.provider_controls (singleton) VALUES (true) ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS capx_intel.cost_ledger (
  reservation_id text PRIMARY KEY,
  course_id text NOT NULL,
  provider text NOT NULL,
  model text NOT NULL,
  prompt_version text NOT NULL,
  price_basis text NOT NULL,
  reserved_microdollars bigint NOT NULL CHECK (reserved_microdollars > 0),
  estimated_microdollars bigint CHECK (estimated_microdollars >= 0),
  input_tokens integer CHECK (input_tokens >= 0),
  output_tokens integer CHECK (output_tokens >= 0),
  duration_ms integer CHECK (duration_ms >= 0),
  state text NOT NULL CHECK (state IN ('reserved', 'estimated', 'uncertain')),
  created_at timestamptz NOT NULL DEFAULT now(),
  settled_at timestamptz,
  CHECK ((state = 'reserved') = (settled_at IS NULL)),
  CHECK ((state = 'estimated') = (estimated_microdollars IS NOT NULL))
);

CREATE INDEX IF NOT EXISTS capx_intel_cost_ledger_date ON capx_intel.cost_ledger (created_at);
CREATE INDEX IF NOT EXISTS capx_intel_cost_ledger_course ON capx_intel.cost_ledger (course_id);

CREATE TABLE IF NOT EXISTS capx_intel.proposal_cache (
  cache_id text PRIMARY KEY,
  proposals jsonb NOT NULL CHECK (jsonb_typeof(proposals) = 'array'),
  expires_at timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS capx_intel.scout_quota (
  source text NOT NULL,
  quota_key text NOT NULL,
  quota_day date NOT NULL,
  used integer NOT NULL CHECK (used > 0),
  PRIMARY KEY (source, quota_key, quota_day)
);

CREATE TABLE IF NOT EXISTS capx_intel.scout_cache (
  cache_id text PRIMARY KEY,
  source text NOT NULL,
  entries jsonb NOT NULL CHECK (jsonb_typeof(entries) = 'array'),
  etag text,
  last_modified text,
  fresh_until timestamptz NOT NULL,
  expires_at timestamptz NOT NULL
);
