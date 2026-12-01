CREATE TABLE capx_core.mentor_role_assignments (
  mentor_id uuid NOT NULL REFERENCES capx_core.users(id) ON DELETE CASCADE,
  role_id text NOT NULL CHECK (length(role_id) BETWEEN 1 AND 120),
  PRIMARY KEY (mentor_id, role_id)
);
