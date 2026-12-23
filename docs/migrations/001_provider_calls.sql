-- Not applied. This workspace has no PostgreSQL instance and no eros_v2 schema.
-- The running ledger is outputs/<project>/provider_calls.json.
-- Apply this only when the shared Production API database exists.
--
-- cost_status is estimated, usage_calculated, invoice_confirmed, unknown, or not_metered.
-- usage_calculated is rate-card math. invoice_confirmed is a recorded provider invoice.
--
-- How the future implementation reserves money
--
-- 1. Transactions. BEGIN, then lock the project budget row, insert the provider_calls
--    row in state reserved, and COMMIT. The budget check and the insert commit together
--    or not at all. A second transaction moves the row to submitted, succeeded,
--    failed_unbilled, failed_billed, needs_reconcile, or needs_person.
-- 2. SELECT FOR UPDATE. Lock eros_v2.project_budgets for that project_id before summing
--    open reservations. That is the atomic reservation. Two application servers then
--    share one budget instead of two JSON files.
-- 3. Unique idempotency. The partial unique index below allows only one unresolved row
--    for a project, workflow step, and target. A duplicate insert fails instead of
--    starting another paid call. failed_unbilled rows stay out of the index so a
--    rejected attempt can be replaced.
-- 4. Durable transitions. Each state change is an UPDATE in its own committed
--    transaction, plus an append to the audit jsonb. A crash after COMMIT keeps that
--    state. Recovery reads reserved, submitting, and submitted rows and updates them
--    to needs_reconcile without inserting a new call.
-- 5. Shared budgets. project_budgets is the single remaining balance for every machine
--    that uses the database. The JSON file cannot do that.
-- 6. Invoice audit. Reconciliation inserts or updates final_cost_usd only with an
--    audit entry that stores the previous state and previous final. A billed row
--    cannot be updated to failed_unbilled or to a lower positive final. Repeating the
--    same reconciliation writes an audit entry and does not change the amount.
--
-- The Nano Banana HTTP request is not part of any of these transactions. The provider
-- call happens after the reservation COMMITs. A timeout cannot roll the reservation
-- back, and a database rollback cannot cancel an image the provider already accepted.
-- The unresolved row stays needs_reconcile until a person reconciles it.

CREATE TABLE IF NOT EXISTS eros_v2.provider_calls (
  id uuid PRIMARY KEY,
  project_id text NOT NULL,
  workflow_name text NOT NULL,
  workflow_step text NOT NULL,
  asset_id text,
  character_id text,
  scene_id text,
  provider text NOT NULL,
  model_id text NOT NULL,
  target_kind text NOT NULL,
  target_id text NOT NULL,
  attempt_no integer NOT NULL,
  request_id text,
  external_task_id text,
  prompt_hash text NOT NULL,
  state text NOT NULL,
  started_at timestamptz NOT NULL,
  submitted_at timestamptz,
  completed_at timestamptz,
  duration_ms integer,
  error_category text,
  error_message text,
  billing_confidence text NOT NULL,
  usage jsonb NOT NULL,
  estimated_cost_usd numeric(18, 8),
  final_cost_usd numeric(18, 8),
  reserved_cost_usd numeric(18, 8) NOT NULL,
  currency text NOT NULL DEFAULT 'USD',
  billing_unit text,
  billing_quantity integer,
  pricing_version text,
  account_discount numeric(12, 6),
  cost_status text NOT NULL,
  resolution text NOT NULL,
  audit jsonb NOT NULL DEFAULT '[]'::jsonb
);

CREATE TABLE IF NOT EXISTS eros_v2.model_prices (
  pricing_version text PRIMARY KEY,
  provider text NOT NULL,
  model_id text NOT NULL,
  effective_from date NOT NULL,
  effective_to date,
  verified boolean NOT NULL,
  rate_card jsonb NOT NULL
);

CREATE TABLE IF NOT EXISTS eros_v2.project_budgets (
  project_id text PRIMARY KEY,
  total_usd numeric(18, 8) NOT NULL,
  max_calls integer NOT NULL,
  max_per_call_usd numeric(18, 8)
);

-- One unresolved call per project, step, and target. Applied with the tables above.
CREATE UNIQUE INDEX IF NOT EXISTS provider_calls_one_unresolved
  ON eros_v2.provider_calls (project_id, workflow_step, target_id)
  WHERE state IN ('reserved', 'submitting', 'submitted', 'needs_reconcile', 'needs_person');
