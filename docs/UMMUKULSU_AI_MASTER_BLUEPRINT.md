# UMMUKULSU AI · Virtual CEO for solar business

**ഉമ്മുകുൽസു** serves owners of solar distributors, dealers, installers and service businesses, from one branch to multiple companies with independent memberships. The proposed premium product has its own subscription inside MySolar.solutions. Owner oversight covers strategy, investments, exceptions, sensitive approvals and legal, financial and employment responsibilities.

## Design and evidence index

| Question | Working document |
|---|---|
| What already runs? | [Current platform audit](UMMUKULSU_AI_CURRENT_PLATFORM_AUDIT.md) |
| What can the executive do? | [Twenty versioned skills](UMMUKULSU_AI_SKILL_REGISTRY.md) |
| Who may authorize it? | [Authority matrix](UMMUKULSU_AI_AUTHORITY_MATRIX.md) |
| How is access purchased and revoked? | [Subscription architecture](UMMUKULSU_AI_SUBSCRIPTION_ARCHITECTURE.md) |
| What do we store? | [Database design](UMMUKULSU_AI_DATABASE_DESIGN.md) |
| How does work survive retries? | [Workflow architecture](UMMUKULSU_AI_WORKFLOW_ARCHITECTURE.md) |
| What do owners and employees see? | [Interface blueprint](UMMUKULSU_AI_UI_UX_BLUEPRINT.md) |
| How is information protected? | [Security and privacy](UMMUKULSU_AI_SECURITY_AND_PRIVACY.md) |
| What ships in each phase? | [Implementation roadmap](UMMUKULSU_AI_IMPLEMENTATION_ROADMAP.md) |
| How do we prove it? | [Acceptance scenarios](UMMUKULSU_AI_ACCEPTANCE_TEST_PLAN.md) |
| How do we budget and scale? | [Cost and scalability](UMMUKULSU_AI_COST_AND_SCALABILITY_PLAN.md) |

## Target architecture

Extend the existing Next.js client, Express API, PostgreSQL database and separately runnable Node workers. Proposed components below are logical boundaries inside that stack. They do not require eighteen new services.

```mermaid
flowchart LR
 Owner --> UI[Owner command centre]
 Employee --> UI
 Voice[Authenticated speech session] --> UI
 UI --> API[Existing session and company context]
 API --> O[Executive orchestrator]
 E[Business event inbox] --> W[Workflow worker]
 S[Company scheduler] --> W
 W --> O
 O --> R[Skill registry]
 O --> C[Company context and versioned memory]
 O --> BI[Analytics and forecasts]
 BI --> Risk[Risk evidence]
 R --> G[Entitlements and action policies]
 G --> A[Approval service]
 A --> T[Typed business tools]
 T --> D[Existing scoped domain services]
 D --> E
 D --> N[Notification dispatcher]
 O --> P[Budgeted provider adapter]
 G --> L[Audit and usage ledger]
 D --> L
 P --> L
```

For an owner query, derive identity, company, branch and permissions on the server, read the relevant domain projections, label evidence with source and as-of time, optionally select evidence with the consented provider, refresh authorization and return source-linked results. For an event, load the AI principal and approved policy, run entitlement and action checks, classify risk, bind any approval, execute through a controlled service, verify the result, then audit and notify. A model receives bounded evidence. It never receives a database connection, payment credentials or authority to choose its own permissions.

## Reporting hierarchy

The owner delegates through a company-specific mandate to UMMUKULSU AI. Department managers retain human supervisory responsibility. Assign work through the responsible supervisor to executives, officers, engineers, technicians or field staff. Escalate to the next authorized manager when the usual manager is unavailable. Group existing departments and designations by function. Do not create a second employee directory.

| Department | Executive handoff |
|---|---|
| Management | Decisions, targets and exceptions to the owner |
| Sales & Marketing | Qualified leads, pipeline and campaign drafts to sales management |
| Technical & Engineering | Survey, sizing and engineering review to a qualified engineer |
| Installation & Projects | Milestones, crew and material readiness to project supervisors |
| Service & Maintenance | Service triage and safety incidents to service lead |
| Purchase & Inventory | Shortage evidence and purchasing proposals to buyer |
| Logistics & Distribution | Stock transfers, delivery and handover to dispatch |
| Accounts & Finance | Recorded balances, commitments and forecasts to finance |
| Administration & HR | Capacity and employee support proposals to human HR |
| Customer Support | Consented follow-up and unresolved complaints to support |
| Documentation & Approvals | Missing records and utility approvals to case manager |
| Loan & Customer Financing | Document follow-up to the assigned Loan Coordination Officer |

## Mandate onboarding and memory

1. After verified entitlement activation, resolve company and selected branches. Prefill name, business model, coverage, locations, products, services, target segments, departments, roster and capacity from authorized records. Show provenance, last update and conflicts. Editing a profile draft cannot alter master records.
2. Ask for missing monthly and annual revenue, installation, acquisition, margin, collection, expansion and satisfaction targets. Capture currency, units, time zone and period. Record unknown values explicitly.
3. Capture hours and schedules, lead response times, quotation and discount rules, marketing budget, procurement limits, quality gates, communication and escalation policies. Capture language, channels, briefing and review times, notification and approval preferences, permitted skills and emergency contacts.
4. Present a versioned diff for owner approval. Start with observe or recommend. Each later delegation identifies action, scope, ceiling, expiry and risk. New versions invalidate materially affected pending proposals.
5. Store approved facts, policies, department responsibilities, owner preferences, lessons, product knowledge, workflow choices and strategy outcomes with owner, evidence, validity interval and correction history. Inferences remain reviewable observations. Minimize raw conversation retention.

## Measurement and executive reporting

Calculate period and branch aggregates in scoped application queries. Show denominator, units, data freshness and source record links. Order value, invoices, recorded collections and recognized revenue are separate quantities. Mark missing opening balances, unapproved targets, unknown loss reasons and absent campaign attribution as unavailable. For an optional health score publish factors, weights, coverage and version. Withhold the aggregate below a calibrated minimum coverage. Forecasts need a horizon, uncertainty interval, assumptions, baseline and backtest error. Recommendations carry the evidence they used.

| Report | Source-backed sections |
|---|---|
| Daily executive | Orders and revenue where defined, leads and follow-ups, quotes, installation progress, service, collections, decisions, urgent risks and next-day priorities |
| Weekly business review | Targets and pipeline, marketing performance, workload, project delays, customer feedback, financial position and proposed improvements |
| Monthly CEO | Revenue and profitability, conversion, ROI and acquisition cost with attribution, operating capacity and inventory, staffing requirements, financial risks, growth scenarios and next-month plan |

For a proposed change from ₹30 lakh to ₹50 lakh, obtain the approved revenue definition, actual order value and conversion cohort. Required wins = incremental revenue / realized revenue per win. Divide by observed cohort conversion for required qualified leads, then check crew hours, material reservations and cash funding against capacity. Show conservative, expected and optimistic assumptions and limiting resource. Suppress calculations with missing or zero denominators. Assign proposal milestones, responsible departments, investment and review dates before asking for approval.

## Readiness decision

Ready to develop the foundation in a disposable environment. First deliver an owner-approved company profile, separate entitlement and explainable read-only Business Pulse behind server checks. Keep execution paused until the denial, expiry, concurrency and approval scenarios pass. Product decisions include pricing, retention, delegated limits, finance definitions and the voice contract. Only the scoped provider adapter and owner interface are immediate implementation work. The remaining executive architecture and A–J scenarios are proposed.

## Provider operation in this revision

### Saved owner conversations

Owners with access to the active company dashboard and assistant can search, reopen, continue and delete chats. **Company only** uses the authorized dashboard without sending a question to a model. Both company-only and provider turns save to the signed-in workspace when history is available. **On-device chat** starts a separate unsaved conversation. Reopening a thread reads saved responses without calling a provider or sharing earlier turns. Prior questions from the briefing tools remain in their original history.

The [chat migration](../server/db/migrations/064_vceo_chat_history.sql) extends existing `sia_requests`. Each saved question uses the existing prompt field. Only the displayed reply is encrypted with the server data encryption key. Retrieval checks the owner, current membership, assignment, company and permission set. The browser keeps only the active conversation ID in session storage. Each turn is visible for 30 days. The existing database cleanup job removes expired turns when it runs. A single-chat deletion leaves other chats, approvals, business records and usage audits intact.

### Provider selection

Virtual CEO checks `/companies/current/sia/status` for provider access. When available, the named provider is the primary action. The composer explains that Enter or the provider button shares the current question and authorized company evidence. Suggested questions and skill shortcuts only fill the composer. **On device** uses the dashboard snapshot without making a provider request.

The chat sends `expectedProvider` with each external question to `/companies/current/sia/messages`. A provider switch requires a fresh submission. The server checks company access and budgets, then validates the selected evidence IDs against the original snapshot and checks the source records again. The interface attributes the selection to the provider only when those checks succeed. A rules fallback is labelled separately. These requests never activate autonomous workflows.

Set SIA_PROVIDER to cohere or openai, set SIA_MODEL to an account-enabled model supporting JSON object output, and set COHERE_API_KEY or OPENAI_API_KEY respectively in the server environment. Restart the API when deliberately enabling a provider. The vendor URL is fixed for each native adapter. The existing json-selector-v1 gateway remains supported. The default disabled mode uses application rules. Native adapters return validated evidence IDs and bounded usage with the same contract. Unusable provider responses fall back to a rule-based answer. Validate model availability, retention terms and usage costs before moving to a live environment. [Cohere Chat v2](https://docs.cohere.com/v2/reference/chat) and [OpenAI Chat Completions](https://platform.openai.com/docs/api-reference/chat/create).
