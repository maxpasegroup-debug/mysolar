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

Owners with access to the active company dashboard and assistant can search, reopen, continue and delete chats. **Assistant** uses the configured conversation service when available. **Company only** uses the authorized dashboard without forwarding the question. Both modes require saved history. Reopening a thread reads saved responses without requesting another answer.

The [chat migration](../server/db/migrations/064_vceo_chat_history.sql) extends existing `sia_requests`. Each saved question uses the existing prompt field. The server encrypts the displayed reply with the data encryption key. Retrieval checks the owner, current membership, assignment, company and permissions. The browser keeps only the active conversation ID in session storage. Each turn is visible for 30 days. The database cleanup job removes expired turns. Deleting a chat leaves approvals, business records and usage audits intact.

[Personal setup chat](../server/db/migrations/065_vceo_setup_chat.sql) uses the same storage with a separate personal scope. The optional `SIA_SETUP_CHAT_ENABLED` switch permits verified business users with no company membership to ask general questions before setup. The `/business/sia` routes require an authenticated session and have no access to company data, tools or proposals. Membership ends this access. Personal conversations stay separate from company history.

The same switch enables `/companies/current/setup/sia` for verified owners during draft, onboarding and pending review. Owners can check setup progress, prepare a team member form, translate replies and use configured voice services. Setup questions use local rules. The server marks these turns in company history so the same owner can continue them after activation. If a company returns to review, the setup routes can only read and delete those marked turns. Operational lookups and proposals require the active workspace.

### Conversation and voice

The [chat](../client/components/ui/vceo-chat.jsx) checks access before enabling send. An external request includes the question, bounded current evidence when relevant and up to twelve previous exchanges as chronological user and assistant messages. The server drops older pairs first to fit the request size limit. Company-only turns and exchanges addressed to other providers stay out of the request. The server checks `expectedProvider`, scope and budgets before forwarding. It validates the output, checks cited numbers against the selected records and refreshes source data and access before saving.

[Conversation handling](../server/sia/dialogue.js) can recall a structured employee draft from the last 24 completed turns of the same authorized chat. [Record checks](../server/sia/chat-records.js) use the current directory, latest daily attendance revisions, customer contacts, leads and unread enquiries. A matching name alone cannot establish identity. Attendance cannot establish live availability. These replies run locally. For an assistant-mode follow-up the server may include a fixed topic summary in place of a local exchange. That summary omits personal details and query results.

Chat cannot create employees or change company records. The assistant points the owner to Team Management to review and save a new employee. The server filters recognizable claims of completed actions and flags earlier unsupported confirmations when reopening a chat. Natural-language checks can miss a misleading answer. The source records remain authoritative.

[Voice input](../client/components/ui/vceo-voice.js) offers English recording when supported and live English or Malayalam dictation through the browser's speech service. The microphone button fills an editable draft and requires a separate send action. Confirming a recording sends its audio for transcription and counts as a separate request. The application does not store the audio. Cancelling before confirmation discards the recording.

The waveform button starts [Voice mode](../client/components/ui/vceo-voice-mode.jsx) and opens the microphone for a hands-free conversation. Voice mode automatically detects the language for each question and selects the matching reply language and voice. The browser sends a question after a short pause, reads the answer aloud and continues listening. The microphone stays on during replies so a distinct follow-up can take the floor. Echo filtering compares recognition results with recent spoken text. Closing the dialog, hiding the tab or leaving the page releases the microphone and stops playback.

While voice mode is listening, a [local music detector](../client/components/ui/vceo-music.js) looks for repeated beats and sustained notes in the microphone audio. Once it recognizes music, it drops the pending audio, suspends question capture and times [Ummukulsu’s dance](../client/components/ui/vceo-dance.js) to the beat. Reduced motion keeps the music indicator and skips the dance. After roughly 1.4 seconds of quiet, Ummukulsu offers to help in the last spoken language or the interface language before the first question. This prompt uses normal voice playback and creates no chat message.

Detection requires microphone samples from an AudioWorklet. Browser dictation can continue without this feature when the samples are unavailable. Very quiet music, irregular rhythms and audio filtered out by microphone echo cancellation may go undetected. The detector ignores the assistant’s playback and runs only in the voice dialog.

[Live input](../client/components/ui/vceo-live-input.js) prefers the local [Whisper worker](../server/sia/whisper.js). Install `faster-whisper==1.2.1` into a Python environment and point `SIA_WHISPER_PYTHON` at its interpreter. Point `SIA_WHISPER_MODEL_DIR` at a complete multilingual CTranslate2 model directory, such as `Systran/faster-whisper-small`. The default paths are `.voice-cache/whisper/venv/bin/python` and `.voice-cache/whisper/model`. Both are outside version control. The worker uses CPU inference, reads PCM over a pipe, downloads nothing and shuts down after one idle minute. Set `SIA_WHISPER_ENABLED=false` to disable it.

Without a local model, voice mode uses Cohere transcription if the assistant is configured for Cohere and the user is in assistant mode. Otherwise it uses browser recognition with the browser locale. Supported languages depend on the recognizer. Short or mixed utterances can be misidentified. A failed local recording is never forwarded to another service. A selected third-party chat provider still receives the question text in assistant mode. For speech playback, translation can correct a provider response in the wrong script. Local record lookups and review forms stay local and may retain their original wording.

For server transcription the browser detects speech in 40 ms audio frames, discards idle audio after a short lead-in and sends each detected utterance in clips of at most 44 seconds. The browser filters likely echoes before submitting a question. Audio from the speakers can still reach transcription. Browser recognition can use the browser vendor’s speech service.

Hands-free transcription, chat, translation and speech clips have no per-minute attempt quota. Manual actions keep their configured limits. Authentication, company access checks, request sizes, shared API protection and upstream service limits still apply. A busy speech model queues live playback until a slot is free.

The existing text draft is preserved. Saved chats retain the exchange under the same rules as typed messages. Voice requests ask the provider for a short conversational answer unless the user requests details. Actions that require review still need confirmation in chat.

### Configuration

Configure the server with the values described in [the environment template](../.env.example) and restart the API. Both native adapters support chat and the existing evidence selector. The custom gateway remains selection-only. The service discards reasoning blocks and rejects tool calls. Keep the encryption key stable for saved history. Review service retention terms, consent and usage limits before production.
