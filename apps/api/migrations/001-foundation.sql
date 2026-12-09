CREATE TABLE IF NOT EXISTS household (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  singleton boolean NOT NULL UNIQUE DEFAULT true CHECK (singleton),
  name text NOT NULL
);
CREATE TABLE IF NOT EXISTS parent_account (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id uuid NOT NULL REFERENCES household(id),
  username text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  UNIQUE (household_id, id)
);
CREATE TABLE IF NOT EXISTS parent_invitation (
  digest text PRIMARY KEY,
  household_id uuid NOT NULL REFERENCES household(id),
  expires_at timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS parent_session (
  digest text PRIMARY KEY,
  household_id uuid NOT NULL,
  parent_id uuid NOT NULL,
  expires_at timestamptz NOT NULL,
  FOREIGN KEY (household_id, parent_id) REFERENCES parent_account(household_id, id)
);
CREATE TABLE IF NOT EXISTS learner (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id uuid NOT NULL REFERENCES household(id),
  display_name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
