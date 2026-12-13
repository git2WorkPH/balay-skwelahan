CREATE TABLE IF NOT EXISTS portfolio_entry (
  household_id uuid NOT NULL,
  learner_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  participation_id uuid,
  content jsonb NOT NULL,
  revision integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (household_id, learner_id, id),
  FOREIGN KEY (household_id, learner_id) REFERENCES learner(household_id,id),
  FOREIGN KEY (household_id, learner_id, participation_id) REFERENCES lesson_participation(household_id, learner_id, id)
);
