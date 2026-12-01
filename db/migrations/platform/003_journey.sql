ALTER TABLE capx_core.mentor_reviews
  ADD COLUMN attestation text,
  ADD COLUMN attestation_key_id text REFERENCES capx_core.issuer_keys,
  ADD COLUMN attestation_signature text,
  ADD CONSTRAINT complete_attestation CHECK (
    (attestation IS NULL) = (attestation_key_id IS NULL)
    AND (attestation IS NULL) = (attestation_signature IS NULL)
  );

ALTER TABLE capx_core.trials ADD COLUMN viva_digest text;

CREATE TABLE capx_core.trial_vivas (
  trial_id uuid PRIMARY KEY REFERENCES capx_core.trials,
  transcript text NOT NULL CHECK (length(transcript) BETWEEN 1 AND 600),
  digest text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
