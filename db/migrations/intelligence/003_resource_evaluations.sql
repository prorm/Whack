CREATE TABLE IF NOT EXISTS capx_intel.resource_evaluations (
  course_id text NOT NULL,
  course_version integer NOT NULL,
  unit_id text NOT NULL,
  resource_id text NOT NULL REFERENCES capx_intel.resource_catalog(id) ON DELETE CASCADE,
  points integer NOT NULL CHECK (points >= 0 AND points <= 100),
  rationale jsonb NOT NULL CHECK (jsonb_typeof(rationale) = 'array'),
  evaluated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (course_id, course_version, unit_id, resource_id),
  FOREIGN KEY (course_id, course_version) REFERENCES capx_intel.course_versions(course_id, version) ON DELETE CASCADE
);
