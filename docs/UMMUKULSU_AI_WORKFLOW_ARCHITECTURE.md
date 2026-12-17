# Workflow execution and proactive monitoring

Reuse [task and idempotency helpers](../server/operations/core.js), [automation engine](../server/automation/engine.js), [webhook inbox](../server/commercial/webhook-inbox.js) and existing notification preferences. Proposed bounded workers consume durable business events and scheduled ticks. A model may explain evidence or draft a proposal after policy checks.

```mermaid
sequenceDiagram
  participant D as Domain transaction
  participant Q as Outbox and inbox
  participant W as Worker
  participant P as Policy and entitlement
  participant A as Approver
  D->>Q: Store event with business record
  Q->>W: Claim semantic key with lease generation
  W->>P: Resolve scoped principal and current policy
  opt Exact action requires approval
    W->>A: Persist parameters, source revision and expiry
    A->>W: Consume matching approval
  end
  W->>P: Recheck pause, consent, scope and entitlement
  W->>D: Execute typed effect with idempotency receipt
  D->>Q: Verify result and record next event
```

## Automatic enquiry example

Accept the original enquiry and event in one transaction. Check authoritative consent and service coverage. Link any existing customer through the scoped CRM match service. If ambiguous, route to sales review. Lock the lead and allocation cursor, verify current owner, select an eligible employee and record the reason. Write exactly one follow-up task keyed by company/lead/objective. Schedule an SLA check using business hours. On due time check the actual response and current assignee before sending an internal reminder. Escalate an unresolved case once per threshold to the reporting supervisor. A replay returns the same lead, assignee and task IDs.

## Execution lifecycle

A planned run can enter awaiting approval or scheduled, then executing, then completed, failed, cancelled or requires attention. Paused runs retain their checkpoint. Rejection, expiry and invalidation are durable approval outcomes. A run is completed only after source-service readback or a confirmed external receipt. Surface step history, who acted, result reference, retry deadline and effect status. A successful proposal creation is reported as a draft.

Claim a due step with a short transaction and lease generation. Fence writes with the generation and record revision. Limit concurrency per tenant and provider. A timeout before a local transaction commits can retry with the same key. For uncertain remote delivery reconcile using the provider's idempotency or receipt lookup. Where unavailable, stop for human review. Proposed starting retry policy is three transient attempts with jittered exponential backoff, capped at 15 minutes and bounded by the business deadline. Permanent validation or authority failures are terminal. Persist dead letters with sanitized reason, owning team and replay key. Replay resumes the original run after reauthorization. Cancellation prevents the next effect and records any completed effects. Compensation requires a new authorized action.

## Schedule and risk design

Support opening, morning briefing, midday, close, weekly, monthly and quarterly reviews per company timezone, working hours, holidays and configured review owner. Persist logical period to deduplicate catch-up after downtime or clock shifts. Trigger on new or overdue lead, expiring quote, confirmed order, shortage, missed project milestone, complaint, overdue payment/task, missing loan document or shift conflict. Aggregate by company and rule using watermarks. Skip inference when inputs have not materially changed.

Create one alert episode per rule and subject, assign severity and evidence, suppress repetitive notifications under a cooldown, reopen on new material evidence and escalate on deadline. Deliver to the permitted manager through a verified channel. Record acknowledgement separately from resolution. Inspect employee, supplier and customer dependencies before attributing a delay.

For a material shortage, compare dated project needs with unreserved stock and confirmed incoming receipts due before need date. Produce the shortage delta and purchase alternatives. An authorized buyer approves exact supplier, lines, units, costs and expiry. The normal procurement service records the order and notifies the permitted project team. A changed arrival date or quantity requires re-evaluation. For cash risks, use dated customer collection scenarios and supplier commitments with an authorized opening balance; missing balances produce a partial commitments report.
