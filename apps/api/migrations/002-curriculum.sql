CREATE UNIQUE INDEX IF NOT EXISTS learner_household_identity ON learner (household_id, id);

CREATE TABLE IF NOT EXISTS learning_program (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id uuid NOT NULL,
  learner_id uuid NOT NULL,
  academic_year int NOT NULL,
  latest_revision_id uuid,
  active_revision_id uuid,
  UNIQUE (household_id, learner_id, academic_year),
  FOREIGN KEY (household_id, learner_id) REFERENCES learner(household_id, id)
);

CREATE TABLE IF NOT EXISTS learning_program_revision (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  program_id uuid NOT NULL REFERENCES learning_program(id),
  body jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (program_id, id)
);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'program_latest_revision' AND conrelid = 'learning_program'::regclass) THEN
    ALTER TABLE learning_program
      ADD CONSTRAINT program_latest_revision FOREIGN KEY (id, latest_revision_id) REFERENCES learning_program_revision(program_id, id),
      ADD CONSTRAINT program_active_revision FOREIGN KEY (id, active_revision_id) REFERENCES learning_program_revision(program_id, id);
  END IF;
END
$$;
