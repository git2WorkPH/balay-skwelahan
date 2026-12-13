CREATE TABLE IF NOT EXISTS private_resource (
  household_id uuid NOT NULL REFERENCES household(id),
  id uuid NOT NULL,
  body jsonb NOT NULL,
  PRIMARY KEY (household_id, id)
);
CREATE TABLE IF NOT EXISTS resource_bookmark (
  household_id uuid NOT NULL REFERENCES household(id),
  resource_id uuid NOT NULL,
  favourite boolean NOT NULL,
  notes text NOT NULL,
  rating int CHECK (rating BETWEEN 1 AND 5),
  revision int NOT NULL DEFAULT 1,
  PRIMARY KEY (household_id, resource_id)
);
CREATE TABLE IF NOT EXISTS resource_link_report (
  household_id uuid NOT NULL REFERENCES household(id),
  resource_id uuid NOT NULL,
  reported_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (household_id, resource_id)
);
CREATE TABLE IF NOT EXISTS lesson_resource (
  household_id uuid NOT NULL,
  occurrence_id uuid NOT NULL,
  resource_id uuid NOT NULL,
  PRIMARY KEY (household_id, occurrence_id, resource_id),
  FOREIGN KEY (household_id, occurrence_id) REFERENCES lesson_occurrence(household_id, id)
);
CREATE TABLE IF NOT EXISTS program_resource (
  household_id uuid NOT NULL REFERENCES household(id),
  revision_id uuid NOT NULL REFERENCES learning_program_revision(id),
  resource_id uuid NOT NULL,
  PRIMARY KEY (household_id, revision_id, resource_id)
);
