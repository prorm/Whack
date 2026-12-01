CREATE TABLE IF NOT EXISTS capx_intel.voice_transcription (
  id uuid PRIMARY KEY,
  actor_id text NOT NULL,
  subject_id text NOT NULL,
  purpose text NOT NULL CHECK (purpose IN ('work-profile', 'viva')),
  audio_digest text NOT NULL,
  consent_at timestamptz NOT NULL DEFAULT now(),
  duration_ms integer NOT NULL CHECK (duration_ms BETWEEN 100 AND 16000),
  reserved_credits integer NOT NULL CHECK (reserved_credits > 0),
  reported_credits integer CHECK (reported_credits >= 0),
  subscription_reset_at bigint NOT NULL,
  transcript_digest text,
  state text NOT NULL CHECK (state IN ('reserved','complete','uncertain')),
  CHECK ((state='complete') = (transcript_digest IS NOT NULL)),
  UNIQUE (actor_id,subject_id,purpose,audio_digest)
);

CREATE INDEX IF NOT EXISTS capx_intel_voice_transcription_period ON capx_intel.voice_transcription (subscription_reset_at);
