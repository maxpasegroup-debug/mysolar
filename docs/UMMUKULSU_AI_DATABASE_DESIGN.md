# Proposed PostgreSQL design

This document describes future additive migrations. Reuse users, companies, memberships, branches, employee directory, operations and commercial records. Keep foreign keys to original records where possible. Inspect current uniqueness, idempotency, retention and tenant indexes before adding new tables. Existing foundations include [business data](../server/db/migrations/006_operations.sql), [proposal history](../server/db/migrations/007_sia.sql) and [reminder jobs](../server/db/migrations/012_automation.sql).

| Proposed relation | Important columns, constraints and access pattern |
|---|---|
| ceo_contracts / ceo_entitlements | Company, product code, plan version, verified provider contract ref, effective interval, state. Unique external contract and at most one effective contract for the product and company. Entitlement grants name capability, effective period and contract revision. |
| ceo_principals / ceo_policies | One service principal per company, skill/action/version, permitted branch, limits, pause, approval class, validity and approved_by user. Mandates are append-only versions. Global pause generation increments on change. |
| ceo_profiles / ceo_memory | Company, revision, draft/approved/superseded, source refs, author and approver. Typed entries distinguish verified fact, owner policy, preference, estimate and observation. Effective interval, correction link, retention deadline. |
| ceo_skill_versions | Stable ID/version, input and output schema digest, required capability and tool allowlist. Publish immutable definitions from reviewed code. No runtime JavaScript or SQL in configuration. |
| ceo_outbox / ceo_inbox | Event ID, company, source type/ID/version, minimal payload, emitted_at, delivered_at. Unique company, consumer and event ID. Index pending outbox by creation and company. |
| ceo_runs / ceo_steps | Company, run ID, initiating identity, originating event, policy and skill version, idempotency key, state, deadline, lease owner/expiry/generation, attempts, output ref. Unique company, skill, semantic key. Steps unique by run and logical step. |
| ceo_approvals / ceo_decisions | Immutable action revision and digest, required role, owner/delegate, expiry, preconditions, risk, effect and evidence. Single consuming decision per revision. CAS on pending revision. Composite FK to same-company run. |
| ceo_risks / ceo_evidence | Rule version, metric definition, scoped source refs, time horizon, uncertainty, severity, affected department, owner, deadline, remediation and resolution. Unique open episode per company/rule/subject. |
| ceo_reports / ceo_metrics | Period, timezone, scope, definition version, observed_at, source watermark, coverage, authorized drilldown, forecast assumptions. Unique report revision per company/type/period/branch. |
| ceo_usage_entries / ceo_audit | Reservation ID, run, caller, provider/model, units, price version, outcome, correlation ID. Immutable execution audit holds policy, approving user, result record and status. Separate restricted access from report reads. |
| ceo_schedules / ceo_channel_grants | Local schedule, timezone, next due instant, last logical period, business calendar. Contact purpose, channel, consent provenance and revocation reference existing preferences. Unique dispatch per purpose, recipient and period. |
| ceo_support_cases | Restricted HR draft, role-specific evidence refs, employee response, manager, support milestones, deadlines and corrections. No aggregate employment score. Reference existing staff record. |

## Integrity boundaries

All tenant-owned records carry company_id. Add unique (company_id,id) on referenced tenant records where necessary and reference both columns. Dynamic evidence references resolve via a per-kind scoped reader before serialization. Branch filters may narrow but never broaden a membership. Store dates in UTC and retain company timezone for recurrence. Use minor-unit monetary amounts, explicit currency and fixed-precision quantities. Enforce allowed states, positive retry limits and a unique result per effect key in the database.

Create domain effect, idempotency receipt, run-step result and outbox event in one transaction where the domain uses the same database. External delivery uses a separately committed intent and reconciliation receipt. Keep locks short. Never hold a transaction over provider latency. Index ready jobs by status/next_attempt_at and tenant; bound event and history pages. Audit access to financial and HR evidence. Raw identity documents stay in the existing document store.

## Migration and retention sequence

Start with contract, policy and profile relations in staging. Backfill only known mappings, mark missing policies unapproved, ship dormant readers and check query plans. Add outbox on a single authorized event, shadow counts, compare against scoped source records and inspect duplicates before enabling a worker. Roll back by disabling readers and workers, preserving receipts and business records. Add retention and redaction jobs with legal hold, deletion audit and restore tests. Verify installation history through the existing migrator and Railway pre-deploy procedure. No live migration is part of this design.
