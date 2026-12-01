CREATE TABLE capx_intel.tutorial_assets (
  id text PRIMARY KEY,
  sha256 text UNIQUE NOT NULL CHECK (sha256 ~ '^[a-f0-9]{64}$'),
  size_bytes integer NOT NULL CHECK (size_bytes BETWEEN 16 AND 268435456),
  duration_ms integer NOT NULL CHECK (duration_ms BETWEEN 1000 AND 2700000),
  title text NOT NULL,
  creator text NOT NULL,
  language text NOT NULL,
  origin_url text,
  rights jsonb NOT NULL,
  rights_expires_at timestamptz,
  cues jsonb NOT NULL,
  cue_hash text NOT NULL CHECK (cue_hash ~ '^[a-f0-9]{64}$'),
  registered_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  revoke_reason text
);

CREATE TABLE capx_intel.topic_clip_files (
  resource_id text PRIMARY KEY REFERENCES capx_intel.resource_catalog(id) ON DELETE CASCADE,
  tutorial_id text NOT NULL REFERENCES capx_intel.tutorial_assets(id),
  sha256 text NOT NULL CHECK (sha256 ~ '^[a-f0-9]{64}$'),
  size_bytes integer NOT NULL CHECK (size_bytes BETWEEN 16 AND 268435456),
  duration_ms integer NOT NULL CHECK (duration_ms BETWEEN 1000 AND 240250)
);
