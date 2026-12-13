CREATE TABLE IF NOT EXISTS sync_receipt (
  household_id uuid NOT NULL,
  parent_id uuid NOT NULL,
  operation_id uuid NOT NULL,
  fingerprint text NOT NULL,
  PRIMARY KEY (household_id,parent_id,operation_id),
  FOREIGN KEY (household_id,parent_id) REFERENCES parent_account(household_id,id)
);
