-- Reel engine: variant catalogue, human review of exact artifacts, misconception events, impressions, outcomes,
-- server-held transfer items and learner media preferences. Additive only. Reel telemetry is analytics: nothing here is
-- evidence, and nothing here schedules. Only capx_core.review_events (the existing FSRS path) schedules.

CREATE TABLE capx_core.reel_variants (
  artifact_hash text PRIMARY KEY CHECK (artifact_hash ~ '^[a-f0-9]{64}$'),
  lesson_id text NOT NULL CHECK (lesson_id ~ '^[a-z0-9][a-z0-9-]{2,79}$'),
  family_id text NOT NULL,
  concept_id text NOT NULL,
  misconception_id text NOT NULL,
  format text NOT NULL CHECK (format IN ('roast', 'pov', 'clean')),
  tone_level smallint NOT NULL CHECK (tone_level BETWEEN 0 AND 2),
  characters jsonb NOT NULL DEFAULT '[]',
  fact_pack_hash text NOT NULL,
  prediction_hash text NOT NULL,
  transfer_pool_id text NOT NULL,
  editorial_prior double precision NOT NULL CHECK (editorial_prior BETWEEN 0 AND 1),
  course_id text NOT NULL,
  course_version integer,
  spec jsonb NOT NULL,
  origin text NOT NULL CHECK (origin IN ('authored', 'model-draft')),
  model text,
  prompt_version text,
  -- 'pending_review' until a human reviewer approves this exact hash. Retired variants stay for audit.
  status text NOT NULL DEFAULT 'pending_review' CHECK (status IN ('pending_review', 'approved', 'changes_requested', 'retired')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (lesson_id, artifact_hash)
);
CREATE INDEX reel_variants_concept ON capx_core.reel_variants (concept_id, status);

-- One row per human decision. Approval binds to the exact artifact hash; a changed spec has a new hash and no approval.
CREATE TABLE capx_core.reel_variant_reviews (
  id uuid PRIMARY KEY,
  artifact_hash text NOT NULL REFERENCES capx_core.reel_variants,
  reviewer_id uuid NOT NULL REFERENCES capx_core.users,
  decision text NOT NULL CHECK (decision IN ('approved', 'changes_requested', 'retired')),
  reason text NOT NULL CHECK (length(reason) BETWEEN 10 AND 1000),
  -- 'human' for a signed-in reviewer session; 'rehearsal' for scripted test runs, never shown as a human approval.
  actor_kind text NOT NULL CHECK (actor_kind IN ('human', 'rehearsal')),
  decided_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX reel_variant_reviews_hash ON capx_core.reel_variant_reviews (artifact_hash, decided_at DESC);

-- misconception_detected events. Idempotent per learner, source attempt and misconception.
CREATE TABLE capx_core.reel_misconception_events (
  id uuid PRIMARY KEY,
  learner_id uuid NOT NULL REFERENCES capx_core.users,
  concept_id text NOT NULL,
  misconception_id text,
  evidence_ref text NOT NULL CHECK (length(evidence_ref) <= 200),
  source_attempt_id text NOT NULL CHECK (length(source_attempt_id) BETWEEN 1 AND 200),
  producer text NOT NULL CHECK (producer IN ('checkpoint', 'practice', 'workplace', 'trial', 'mock')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (learner_id, source_attempt_id, concept_id)
);
CREATE INDEX reel_misconception_recent ON capx_core.reel_misconception_events (learner_id, concept_id, created_at DESC);

CREATE TABLE capx_core.reel_impressions (
  id uuid PRIMARY KEY,
  learner_id uuid NOT NULL REFERENCES capx_core.users,
  session_key text NOT NULL CHECK (length(session_key) BETWEEN 12 AND 100),
  position smallint NOT NULL CHECK (position BETWEEN 0 AND 30),
  concept_id text NOT NULL,
  card_id uuid REFERENCES capx_core.review_cards ON DELETE SET NULL,
  artifact_hash text REFERENCES capx_core.reel_variants,
  item_kind text NOT NULL CHECK (item_kind IN ('reel', 'text-card')),
  due boolean NOT NULL,
  extra boolean NOT NULL,
  reason text NOT NULL CHECK (length(reason) <= 600),
  variant_reason text CHECK (length(variant_reason) <= 600),
  concept_breakdown jsonb NOT NULL,
  variant_breakdown jsonb,
  filtered jsonb NOT NULL DEFAULT '[]',
  propensity double precision CHECK (propensity > 0 AND propensity <= 1),
  arm text CHECK (arm IN ('exploit', 'explore', 'no-consent')),
  policy_version text NOT NULL,
  shown_misconception_id text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (learner_id, session_key, position)
);
CREATE INDEX reel_impressions_recent ON capx_core.reel_impressions (learner_id, created_at DESC);

-- Outcomes per impression. Each field is written once (first write wins) so replays and offline retries are idempotent.
CREATE TABLE capx_core.reel_outcomes (
  impression_id uuid PRIMARY KEY REFERENCES capx_core.reel_impressions ON DELETE CASCADE,
  learner_id uuid NOT NULL REFERENCES capx_core.users,
  started_at timestamptz,
  completed_at timestamptz,
  watch_ms integer CHECK (watch_ms BETWEEN 0 AND 600000),
  prediction_choice smallint CHECK (prediction_choice BETWEEN 0 AND 3),
  prediction_branch text,
  prediction_correct boolean,
  predicted_at timestamptz,
  recall_event_id text,
  recall_rating smallint CHECK (recall_rating BETWEEN 1 AND 4),
  recall_linked_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Server-held fresh-parameter transfer items. The answer and parameters never leave the server before grading.
CREATE TABLE capx_core.reel_transfer_items (
  id uuid PRIMARY KEY,
  impression_id uuid NOT NULL REFERENCES capx_core.reel_impressions ON DELETE CASCADE,
  learner_id uuid NOT NULL REFERENCES capx_core.users,
  concept_id text NOT NULL,
  artifact_hash text,
  seed text NOT NULL,
  item jsonb NOT NULL,
  answer_index smallint NOT NULL,
  delayed boolean NOT NULL DEFAULT false,
  choice smallint,
  correct boolean,
  chosen_misconception_id text,
  created_at timestamptz NOT NULL DEFAULT now(),
  answered_at timestamptz,
  UNIQUE (impression_id, delayed)
);

CREATE TABLE capx_core.learner_media_prefs (
  learner_id uuid PRIMARY KEY REFERENCES capx_core.users,
  tone_max smallint NOT NULL DEFAULT 0 CHECK (tone_max BETWEEN 0 AND 2),
  preferred_format text NOT NULL DEFAULT 'any' CHECK (preferred_format IN ('any', 'clean', 'roast', 'pov')),
  profanity_opt_in_at timestamptz,
  experiment_consent boolean NOT NULL DEFAULT false,
  consent_changed_at timestamptz,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (tone_max < 2 OR profanity_opt_in_at IS NOT NULL)
);
