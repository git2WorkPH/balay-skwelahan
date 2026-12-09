CREATE TABLE IF NOT EXISTS lesson_occurrence (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id uuid NOT NULL REFERENCES household(id),
  title text NOT NULL,
  subject text NOT NULL,
  instructions text NOT NULL,
  planned_date date NOT NULL,
  start_time time,
  duration_minutes int NOT NULL CHECK (duration_minutes BETWEEN 1 AND 600),
  revision int NOT NULL DEFAULT 1,
  cancelled boolean NOT NULL DEFAULT false,
  program_revision_id uuid REFERENCES learning_program_revision(id),
  UNIQUE (household_id, id)
);
CREATE INDEX IF NOT EXISTS lesson_occurrence_schedule_idx ON lesson_occurrence (household_id, planned_date, start_time);
CREATE TABLE IF NOT EXISTS lesson_participation (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id uuid NOT NULL,
  occurrence_id uuid NOT NULL,
  learner_id uuid NOT NULL,
  state text NOT NULL DEFAULT 'planned' CHECK (state IN ('planned', 'in_progress', 'completed', 'skipped')),
  actual_date date,
  actual_minutes int CHECK (actual_minutes BETWEEN 1 AND 600),
  revision int NOT NULL DEFAULT 1,
  UNIQUE (occurrence_id, learner_id),
  UNIQUE (household_id, learner_id, id),
  FOREIGN KEY (household_id, occurrence_id) REFERENCES lesson_occurrence(household_id, id),
  FOREIGN KEY (household_id, learner_id) REFERENCES learner(household_id, id),
  CHECK ((state = 'completed') = (actual_date IS NOT NULL)),
  CHECK (state = 'completed' OR actual_minutes IS NULL)
);
CREATE TABLE IF NOT EXISTS lesson_schedule_history (
  household_id uuid NOT NULL,
  occurrence_id uuid NOT NULL,
  revision int NOT NULL,
  previous_date date NOT NULL,
  previous_time time,
  changed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (occurrence_id, revision),
  FOREIGN KEY (household_id, occurrence_id) REFERENCES lesson_occurrence(household_id, id)
);
CREATE TABLE IF NOT EXISTS learning_record (
  id uuid PRIMARY KEY,
  household_id uuid NOT NULL,
  learner_id uuid NOT NULL,
  participation_id uuid,
  record_date date NOT NULL,
  kind text NOT NULL CHECK (kind IN ('activity', 'observation')),
  title text NOT NULL,
  note text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (household_id, learner_id) REFERENCES learner(household_id, id),
  FOREIGN KEY (household_id, learner_id, participation_id) REFERENCES lesson_participation(household_id, learner_id, id)
);
CREATE INDEX IF NOT EXISTS learning_record_date_idx ON learning_record(household_id, record_date);
CREATE TABLE IF NOT EXISTS lesson_creation_receipt (
  household_id uuid NOT NULL REFERENCES household(id),
  request_id uuid NOT NULL,
  request_body jsonb NOT NULL,
  PRIMARY KEY (household_id, request_id)
);
