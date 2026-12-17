# Delegated authority and approvals

Proposed default for new companies is A after independent entitlement and owner onboarding. A observes scoped evidence. B prepares recommendations. C requires a matching human approval at execution. D permits named low-risk actions inside a versioned mandate. E coordinates such actions across departments and escalates exceptions. Store a ceiling per skill and action. The effective grant is the intersection of entitlement, department, branch, principal permissions, owner policy and action ceiling.

| Action | Requester and required scope | Maximum AI authority | Decision owner and evidence |
|---|---|---|---|
| Read pulse or source record | Owner or authorized manager, module and record read | A | Recheck tenant, assignment and freshness |
| Draft forecast, quote or marketing plan | Relevant department read and draft permission | B | Document sources, assumptions and responsible reviewer |
| Create follow-up or internal reminder | Approved AI principal with task create and scoped assignee | E within D rules | Manager reviews exceptions, hours and duplicate key |
| Allocate or reassign lead | Sales assignment capability and same branch | D or E | Verify eligibility, continuity, inactivity threshold, explain selection |
| Send customer update | Approved template, channel consent and sender capability | D only for expressly approved routine messages | Route new text, prices and exceptional promises through C |
| Discount, ad spend or purchase order | Scoped sales, marketing or purchasing initiator | C for approved application action | Authorized approver with ceiling, amount, currency and record version |
| Recruitment, PIP, discipline or offboarding | Authorized HR manager | B for decision drafts, C for approved admin tasks | Human selection, employment outcome and effective date. Employee feedback attached |
| Permission or service coverage change | Owner or authorized administrator | B | Execute via existing human-managed workflow and record source decision |
| Funds, payroll, credit, engineering safety | Finance, lender or qualified professional | B for evidence and coordination | Appropriate human or institution executes and signs |
| Policy, subscription, delegation or emergency stop | Authorized owner; scoped delegate where expressly permitted | Human administration | Reauthenticate for sensitive changes. Audit reason and effective scope |

## Boss Approval Centre

A proposal includes requested tool, canonical argument schema, subject and version, tenant, branch, reason, supporting source references, effect and estimated impact, risks, alternatives, required authority, expiry and policy version. Bind digest to all execution-relevant fields and immutable proposal revision. Store only hashed confirmation tokens where used. Extend the patterns in [sia_proposals](../server/db/migrations/007_sia.sql) and [decision handler](../server/controllers/sia/index.js).

Approve consumes one pending revision transactionally. Reject closes it. Modify produces a successor requiring fresh approval. Request information pauses the proposal. Discuss opens a scoped conversation. Delegate records an authorized named reviewer, ceiling and expiry and rechecks separation of duties. Silence, timed-out requests and a successful payment confer no authority. A requester cannot silently approve their own exceptional commitment.

Pause controls apply globally per company, per skill and per workflow. Check at admission, before every effect and on resume. Pause preserves approved records and blocks additional effects. Resume rechecks expiry, current entitlement, source versions and permissions. A material change invalidates prior approval. Audit actual AI service identity, initiating user or event, policy, distinct approver and resulting record.

## Mapping to existing permissions

Bind typed manifests to the catalogue in [team access](../server/team/access.js). For example, scope CRM writes with crm.manage, quotation delivery with quotations.send, procurement receipts with procurement.receive and stock adjustments with inventory.adjust. Financial posting has its own finance.post check. Assigned funding reads and updates require funding.assigned.read and funding.assigned.update respectively. An employee's funding.assigned.decision access to record a lender outcome cannot delegate lending authority to AI. For assigned projects use projects.assigned.read and projects.progress; cross-company project summaries require separate scope. Always apply [withCompany](../server/tenancy/context.js) and domain record filters before exposing IDs. A future worker requires its own equivalent service context and cannot fabricate a user's session.
