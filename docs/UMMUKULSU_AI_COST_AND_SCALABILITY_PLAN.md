# Operating cost, capacity and effectiveness

Use the existing [SIA per-user and per-company limits](../server/sia/config.js), [usage reservation and audit hooks](../server/controllers/sia/index.js) and [monitor worker](../server/monitor-worker.js). Add product-specific metering before offering independently billed skills. Customer prices remain a commercial decision.

## Unit economics

Monthly provider cost equals the sum per model and rate version of input_tokens × input_rate + output_tokens × output_rate, plus speech seconds, synthesis units and other configured provider charges. Normalize rate units and currency. Add worker and database capacity, storage and retention, mail/notification delivery and observability. Reconcile actual billed units and provider invoice with internal usage. Unknown billed usage after timeout remains reserved until reconciled. Never infer a bill from selection text.

A synthetic sizing case of 100 companies × 8 consented briefings per working day × 22 days yields 17,600 monthly requests. At 1,200 input and 200 output tokens each, this is 21.12M input and 3.52M output tokens before retries. Substitute approved vendor rates and measured percentiles to evaluate each plan. A workload of 50 operational events per company per day adds 5,000 events daily. Deterministic rules evaluate these locally; only policy-selected material changes may consume inference. Size peak concurrency from measured peak requests/second × service time, then verify with burst and slow-provider tests.

Reserve worst-case spend atomically by tenant and period before calling a provider. Release unused reservation after verified usage. Set per-turn, daily user, daily company and monthly money ceilings, per-provider concurrency and request size limits. Degrade to deterministic summaries, surface quota state, and retain core platform access on exhaustion. Require operator approval for rate or model changes. Never automatically fall back to a different vendor with company data.

## Growth and reliability

Begin with indexed Postgres projections, scoped summaries keyed by tenant, permission fingerprint, scope, period and source watermark. Invalidate on role or record changes. Use fair tenant queues, small bounded batches, worker leases and backpressure. Track connections per replica and reserve API pool headroom. Scale workers independently from Railway web replicas after measuring queue age, CPU and database lock waits. Partition large audit/usage histories by date when query plans justify it. Keep dead-letter records outside the main due-job scan.

Suggested pilot objectives for owner review are p95 local Pulse under two seconds, 99% of due internal tasks acknowledged within five minutes of the scheduled time, and zero duplicate business effects. Alert on queue age exceeding business deadline, unresolved receipt, missing heartbeat, high fallback rate, cost drift or stale projections. Distinguish provider latency from local latency. Use fixtures to test cold cache, simultaneous opening reviews, bursty multi-branch imports and provider outage. Record cost/tenant and p50/p95/p99 before increasing concurrency.

## Measuring the executive

| Indicator | Calculation and caveat |
|---|---|
| Work and human oversight | Count distinct verified completed effects, human approvals required, reviewed exceptions, interventions and resolved risk episodes. Count drafts separately. |
| Reliability | Completed / eligible runs, failures / attempted runs, deduplicated effect keys, pending reconciliation and reported incorrect recommendations. Report excluded cancellations. |
| Operational change | Compare lead response latency, follow-up completion, overdue tasks, quotation preparation, installation delays, collection follow-ups and service response before/after for comparable branches and cohorts. Publish sample sizes and concurrent changes. |
| Estimated time saved | Verified completed effects × sampled median manual minutes by task type minus review and handling time. Document sample period, observer and uncertainty. Label estimate and never present it as verified cash savings. |
| Cost and quality | Actual metered AI spend, speech and infrastructure per completed workflow, forecast error by horizon, grounded-response rate and human correction rate. Show unresolved usage separately. |

The owner activity report links each claimed outcome to an effect receipt, source, policy, initiating event and effective human authority. The finance operator reconciles cost while tenant viewers see only their authorized scope. Review the pilot monthly and retire workflows that increase overhead or unwanted notifications.
