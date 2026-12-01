CREATE TABLE IF NOT EXISTS capx_intel.release_provider_baseline (
  singleton boolean PRIMARY KEY CHECK (singleton),
  vertex_microdollars bigint NOT NULL CHECK (vertex_microdollars >= 9500000),
  voice_characters integer NOT NULL CHECK (voice_characters >= 404),
  basis text NOT NULL
);

INSERT INTO capx_intel.release_provider_baseline (singleton, vertex_microdollars, voice_characters, basis)
VALUES (true, 9500000, 404, 'Windows release audit: USD 5.50 Python historical envelope including Neon, plus USD 4.00 SQLite reservations; 404 SQLite narration characters.')
ON CONFLICT (singleton) DO NOTHING;

CREATE TABLE IF NOT EXISTS capx_intel.voice_synthesis (
  content_hash text PRIMARY KEY,
  model text NOT NULL,
  language text NOT NULL,
  characters integer NOT NULL CHECK (characters > 0),
  reserved_credits integer NOT NULL CHECK (reserved_credits >= characters),
  reported_credits integer CHECK (reported_credits >= 0),
  subscription_reset_at bigint NOT NULL,
  state text NOT NULL CHECK (state IN ('reserved', 'complete', 'uncertain')),
  audio bytea,
  timing jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((state = 'complete') = (audio IS NOT NULL AND timing IS NOT NULL))
);

CREATE INDEX IF NOT EXISTS capx_intel_voice_synthesis_period ON capx_intel.voice_synthesis (subscription_reset_at);
