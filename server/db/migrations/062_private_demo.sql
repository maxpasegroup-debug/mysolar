-- Read-only snapshots, kept separate from companies, customers and platform reviews.
CREATE TABLE private_demo_sections (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  view_name text NOT NULL CHECK (view_name IN ('customer','owner','admin')),
  section text NOT NULL,
  records jsonb NOT NULL CHECK (jsonb_typeof(records) = 'array'),
  PRIMARY KEY (user_id, view_name, section)
);
