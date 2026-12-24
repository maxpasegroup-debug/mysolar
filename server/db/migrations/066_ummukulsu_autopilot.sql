-- No enrolled companies or pre-authorized work on migration.
CREATE TABLE executive_policies (
 company_id uuid PRIMARY KEY REFERENCES companies(id),
 owner_id uuid NOT NULL REFERENCES users(id),
 membership_id uuid NOT NULL,
 revision integer NOT NULL CHECK(revision>0),
 mode text NOT NULL CHECK(mode IN ('paused','review','automatic')),
 goal text NOT NULL CHECK(goal IN ('balanced','leads','delivery','collections')),
 daily_limit integer NOT NULL CHECK(daily_limit BETWEEN 1 AND 20),
 load_limit integer NOT NULL CHECK(load_limit BETWEEN 1 AND 40),
 staff uuid[] NOT NULL CHECK(cardinality(staff)<=30),
 approved_at timestamptz NOT NULL DEFAULT now(),
 next_run timestamptz NOT NULL DEFAULT now(),
 lease uuid, lease_until timestamptz, last_check timestamptz, last_error text,
 FOREIGN KEY(membership_id,company_id) REFERENCES company_memberships(id,company_id)
);
CREATE INDEX executive_schedule ON executive_policies(next_run) WHERE mode<>'paused';

CREATE TABLE executive_runs (
 id uuid NOT NULL,
 company_id uuid NOT NULL REFERENCES executive_policies(company_id),
 owner_id uuid NOT NULL REFERENCES users(id),
 policy_revision integer NOT NULL,
 policy jsonb NOT NULL,
 trigger_kind text NOT NULL CHECK(trigger_kind IN ('owner','schedule')),
 state text NOT NULL CHECK(state IN ('planning','pending','completed','declined','superseded','expired','failed','deferred','idle')),
 fingerprint text NOT NULL, forecast jsonb NOT NULL, plan jsonb NOT NULL DEFAULT '[]',
 error_code text, decided_by uuid REFERENCES users(id),
 created_at timestamptz NOT NULL DEFAULT now(), expires_at timestamptz NOT NULL DEFAULT now()+interval '24 hours',
 finished_at timestamptz,
 PRIMARY KEY(id,company_id)
);
CREATE UNIQUE INDEX executive_one_active ON executive_runs(company_id) WHERE state IN ('pending','planning');
CREATE INDEX executive_recent ON executive_runs(company_id,created_at DESC);

CREATE TABLE executive_actions (
 company_id uuid NOT NULL, run_id uuid NOT NULL,
 kind text NOT NULL CHECK(kind IN ('allocate','followup','service','project','collection')),
 record_id uuid NOT NULL, revision integer NOT NULL, assignee_id uuid NOT NULL REFERENCES users(id),
 task_id uuid NOT NULL UNIQUE, created_at timestamptz NOT NULL DEFAULT now(),
 escalated_at timestamptz, resolved_at timestamptz,
 PRIMARY KEY(company_id,kind,record_id,revision),
 FOREIGN KEY(run_id,company_id) REFERENCES executive_runs(id,company_id),
 FOREIGN KEY(task_id,company_id) REFERENCES business_tasks(id,company_id)
);
CREATE INDEX executive_work ON executive_actions(company_id,created_at DESC);
CREATE UNIQUE INDEX executive_open_case ON executive_actions(company_id,record_id) WHERE resolved_at IS NULL;

-- No synthetic owner account. A non-human event must reference its tenant's actual run.
ALTER TABLE operations_events ALTER COLUMN actor_id DROP NOT NULL,
 ADD COLUMN executive_run_id uuid,
 ADD FOREIGN KEY(executive_run_id,company_id) REFERENCES executive_runs(id,company_id),
 ADD CHECK ((actor_id IS NOT NULL AND executive_run_id IS NULL) OR
            (actor_id IS NULL AND executive_run_id IS NOT NULL AND NOT customer_visible
             AND action IN ('autopilot_assigned','autopilot_followup','autopilot_task')));

CREATE TABLE executive_feedback (
 company_id uuid NOT NULL, run_id uuid NOT NULL, record_id uuid NOT NULL,
 owner_id uuid NOT NULL REFERENCES users(id), employee_id uuid NOT NULL REFERENCES users(id),
 kind text NOT NULL, helpful boolean NOT NULL, recorded_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(company_id,run_id,record_id,employee_id),
 FOREIGN KEY(run_id,company_id) REFERENCES executive_runs(id,company_id)
);
CREATE INDEX executive_feedback_recent ON executive_feedback(company_id,recorded_at DESC);
CREATE TABLE executive_memory (
 id uuid PRIMARY KEY, company_id uuid NOT NULL REFERENCES companies(id),
 owner_id uuid NOT NULL REFERENCES users(id), sealed text NOT NULL, revision integer NOT NULL DEFAULT 1,
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX executive_memory_owner ON executive_memory(company_id,owner_id,updated_at DESC);
