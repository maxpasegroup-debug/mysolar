# Independent Virtual CEO subscription

Keep company identity, checkout provider, receipts and verified webhook ingress. Reuse [billing contract logic](../server/commercial/os-billing.js), [webhook verification and inbox](../server/commercial/webhook-inbox.js) and [OS access logic](../server/commercial/os-access.js). The existing OS enrolment and trial state remain authoritative for the core product. Add a distinct product code, CEO plan versions and entitlements. Do not put a unique CEO plan in a table that assumes one base subscription per company until its constraints have been reviewed.

| Candidate plan | Proposed entitlements, subject to commercial approval |
|---|---|
| Advisor | On-demand scoped business intelligence and text briefings |
| Executive | Department analysis, human approvals and scheduled reviews |
| Autopilot | Approved routine workflows, proactive monitoring and higher usage budgets |
| Enterprise | Negotiated branch, integration, reporting, voice and capacity options |

Freeze the feature map with each plan version. Pricing, currency, renewals, overage treatment and grace length require owner approval. No plan activates a policy or permits autonomous execution by itself.

## State and endpoint contracts

Proposed owner endpoints under /companies/current/vceo/billing return current status, plan version, entitlements, usage and scoped payment history. Checkout creates a pending local intent with company, product, amount, currency and idempotency key. Verify provider subscription, signature and mapped plan server-side before granting access. The client return URL can request reconciliation. Only verified payment evidence changes entitlement.

Transitions are pending → active on verification, active → cancel-at-end → expired, active → grace on collection failure, grace → active on settlement or expired at deadline. A cancellation may be immediate under an approved policy. Upgrade and downgrade use dated effective versions and agreed proration. Deduplicate provider event IDs and payment IDs, serialize per contract, reject impossible transitions and reconcile out-of-order events against authoritative provider state. Record refunds, disputes and renewals as dated auditable events.

Enforce eligibility on every query, scheduled trigger, lease claim, approval and effect. Use server time and period end even if a webhook is late. During grace apply an explicit policy, defaulting to no new AI work. After expiry preserve business records, receipts and activity history under existing permissions. Pause pending workflows and scheduled triggers. Resume requires an active grant, a valid mandate and a new check of pending approvals. Never block base dashboard, CRM, billing history or account access through the CEO gate.

Track consumed requests, actual tokens, unknown consumption, speech seconds and reserved budget independently from the customer price. Customer invoice history and internal vendor cost have separate permissions. Offline test cases include duplicate payment, wrong company/product/amount, downgrade mid-run, overdue webhook, concurrency, renewal after expiry and unchanged core access. Live Razorpay provisioning and pricing decisions remain release dependencies.
