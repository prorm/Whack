CREATE TABLE capx_core.issuer_keys (
  id text PRIMARY KEY,
  public_key text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE capx_core.trials (
  id uuid PRIMARY KEY,
  learner_id uuid NOT NULL REFERENCES capx_core.users,
  session_hash text NOT NULL REFERENCES capx_core.sessions(token_hash),
  blueprint_id text NOT NULL,
  blueprint_version integer NOT NULL CHECK (blueprint_version > 0),
  private_items jsonb NOT NULL,
  issued_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL CHECK (expires_at > issued_at),
  answers jsonb,
  submitted_at timestamptz,
  submit_key text,
  CHECK ((answers IS NULL) = (submitted_at IS NULL) AND (submit_key IS NULL) = (submitted_at IS NULL))
);
CREATE INDEX trials_learner_time ON capx_core.trials (learner_id, issued_at DESC);

CREATE TABLE capx_core.receipts (
  id uuid PRIMARY KEY REFERENCES capx_core.trials,
  key_id text NOT NULL REFERENCES capx_core.issuer_keys,
  signature text NOT NULL,
  signed_record text NOT NULL,
  issued_at timestamptz NOT NULL
);

CREATE TABLE capx_core.mentor_reviews (
  trial_id uuid PRIMARY KEY REFERENCES capx_core.receipts,
  digest text NOT NULL,
  reviewer_id uuid REFERENCES capx_core.users,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'changes_requested')),
  report text NOT NULL DEFAULT '',
  checklist jsonb,
  comment text,
  decided_at timestamptz,
  CHECK ((status = 'pending') = (reviewer_id IS NULL))
);

CREATE TABLE capx_core.evidence_consents (
  learner_id uuid NOT NULL REFERENCES capx_core.users,
  org_id text NOT NULL REFERENCES capx_core.organizations,
  role_id text NOT NULL,
  capability_ids text[] NOT NULL,
  version integer NOT NULL CHECK (version > 0),
  revoked_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (learner_id, org_id, role_id)
);
CREATE INDEX evidence_consent_audience ON capx_core.evidence_consents (org_id, role_id) WHERE revoked_at IS NULL;

CREATE TABLE capx_core.evidence_shares (
  id uuid PRIMARY KEY,
  receipt_id uuid NOT NULL REFERENCES capx_core.receipts,
  token_hash text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  CHECK (expires_at > created_at)
);
CREATE INDEX shares_receipt ON capx_core.evidence_shares (receipt_id);

CREATE TABLE capx_core.workplace_progress (
  learner_id uuid NOT NULL REFERENCES capx_core.users,
  role_id text NOT NULL,
  stage text NOT NULL CHECK (stage IN ('assigned', 'investigate', 'test', 'fix', 'review', 'done')),
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  activity jsonb NOT NULL DEFAULT '{}',
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (learner_id, role_id)
);
