CREATE TABLE capx_core.course_certificates (
  id uuid PRIMARY KEY,
  learner_id uuid NOT NULL REFERENCES capx_core.users,
  course_id text NOT NULL,
  course_version integer NOT NULL CHECK (course_version > 0),
  rule_version integer NOT NULL CHECK (rule_version > 0),
  serial text UNIQUE NOT NULL,
  assignment_hash text NOT NULL,
  practice_attempt uuid NOT NULL,
  key_id text NOT NULL REFERENCES capx_core.issuer_keys,
  signature text NOT NULL,
  signed_record text NOT NULL,
  issued_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz
);

CREATE UNIQUE INDEX course_certificates_active ON capx_core.course_certificates
  (learner_id, course_id, course_version, rule_version) WHERE revoked_at IS NULL;

ALTER TABLE capx_core.evidence_shares
  ALTER COLUMN receipt_id DROP NOT NULL,
  ADD COLUMN certificate_id uuid REFERENCES capx_core.course_certificates,
  ADD CONSTRAINT evidence_share_single_target CHECK ((receipt_id IS NULL) <> (certificate_id IS NULL));

CREATE INDEX shares_certificate ON capx_core.evidence_shares (certificate_id);
