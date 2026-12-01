ALTER TABLE capx_core.trials
  ADD COLUMN draft_answers jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN draft_revision integer NOT NULL DEFAULT 0 CHECK (draft_revision >= 0);
