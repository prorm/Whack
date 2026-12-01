-- Reel generation benchmark: model-drafted candidate scripts on identical fact packs, advisory critic scores, and the
-- blinded human selection (gate H2). Additive only. Candidates are drafts: nothing here is served to learners.

CREATE TABLE capx_core.reel_benchmark_runs (
  id text PRIMARY KEY CHECK (id ~ '^[a-z0-9-]{6,80}$'),
  mode text NOT NULL CHECK (mode IN ('fixture', 'live')),
  writers jsonb NOT NULL,
  critics jsonb NOT NULL,
  notes text CHECK (length(notes) <= 2000),
  created_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz
);

CREATE TABLE capx_core.reel_benchmark_candidates (
  id uuid PRIMARY KEY,
  run_id text NOT NULL REFERENCES capx_core.reel_benchmark_runs,
  blind_label text NOT NULL CHECK (blind_label ~ '^[A-Z]{1,2}[0-9]{1,2}$'),
  concept_id text NOT NULL,
  misconception_id text NOT NULL,
  format text NOT NULL CHECK (format IN ('roast', 'pov', 'clean')),
  tone_level smallint NOT NULL CHECK (tone_level BETWEEN 0 AND 2),
  writer_stage text NOT NULL,
  model text,
  prompt_version text,
  status text NOT NULL CHECK (status IN ('valid', 'rejected', 'unavailable')),
  spec jsonb,
  errors jsonb NOT NULL DEFAULT '[]',
  critic jsonb,
  critic_stage text,
  critic_model text,
  repairs smallint NOT NULL DEFAULT 0,
  fallback text,
  usage jsonb NOT NULL DEFAULT '{}',
  invocation_ids jsonb NOT NULL DEFAULT '[]',
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (run_id, blind_label),
  UNIQUE (run_id, concept_id, format, writer_stage)
);

CREATE TABLE capx_core.reel_benchmark_votes (
  id uuid PRIMARY KEY,
  run_id text NOT NULL REFERENCES capx_core.reel_benchmark_runs,
  reviewer_id uuid NOT NULL REFERENCES capx_core.users,
  actor_kind text NOT NULL CHECK (actor_kind IN ('human', 'rehearsal')),
  selected jsonb NOT NULL,
  ratings jsonb NOT NULL DEFAULT '{}',
  note text CHECK (length(note) <= 2000),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (run_id, reviewer_id)
);
