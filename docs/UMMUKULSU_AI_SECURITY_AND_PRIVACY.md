# Security, privacy and responsibility

Extend [session and CSRF checks](../server/auth/sessions.js), [company context](../server/tenancy/context.js), [tool validation](../server/sia/tools.js) and [post-provider source revalidation](../server/controllers/sia/index.js). Each tool manifest declares schema, tenant scope, permissions, data classification, exposure policy, side effects and rate limits.

| Trust boundary | Required control and verification |
|---|---|
| Browser → API | Authenticate session, require CSRF on writes, resolve company membership server-side, authorize module, record, branch and assignment. Bind voice sessions to the same authenticated identity and expiry. |
| Worker → domain service | Distinct per-company service principal with least-privilege grant and policy version. Record initiating event or user, acting principal and approving human separately. Check revocation before each effect. |
| Customer content → planner | Treat documents, email, website text and customer messages as untrusted data. Extract allowlisted fields and evidence only. Validate model output, reauthorize source references and forbid executable instructions or arbitrary queries. |
| API → provider | Explicit consent, data minimization, approved region/model, approved retention terms, TLS and redirect refusal. Keep secret in server environment. Exclude credentials, raw identity documents and unrestricted personnel records. Apply byte, token, timeout and budget caps. |
| Draft → action | Bind canonical parameters, company, source version, policy version, TTL and authorized approver. Atomically consume once and verify actual result. A changed record requires fresh review. |
| Reports → recipient | Recheck recipient role, purpose, consent, opt-outs, working hours and visibility at dispatch and drilldown. Summarize sensitive details within the authenticated workspace. |
| Logs, backups and memory | Field-level restrictions on HR/finance and documents, encryption at rest and in transit, scoped key access, redaction, approved retention schedule and tested deletion/restore. Audit operator access. |

## Human decision boundaries

No autonomous hiring, rejection, ranking, discipline, termination, payroll change or compensation decision. HR uses documented job-relevant observations, employee feedback, training and authorized review. No covert monitoring, private message analysis, personal tracking or emotion inference. Financing decisions belong to the lender. Technical certification, structural and electrical sign-off and safety closure require qualified people. Spending, payments and sensitive accounting decisions require authorized human controls. Managers can inspect evidence and employees can correct inaccuracies.

## Incident and retention procedure

On a suspected unauthorized disclosure, pause the affected company/skill and outbound delivery, revoke scoped credentials, quarantine uncertain work and preserve restricted evidence. Identify affected recipients and records from audit references. Route investigation and required notices to the appointed human privacy owner. Resume only after a scoped test passes and pending effects are reconciled. Record correction and owner decision.

Define retention by category before release: short-lived speech audio and raw prompts, limited operational observations, versioned policies, restricted employee files and longer-lived billing or mandatory audit records. Owner and privacy lead set lawful periods, location, deletion exceptions and holds for the deployment. Delete or redact derived memory when its underlying source is corrected or erased. Include backups in expiry procedures. Cross-tenant cached answers are prohibited. Audit denials with categories and correlation IDs, omitting the sensitive payload.
