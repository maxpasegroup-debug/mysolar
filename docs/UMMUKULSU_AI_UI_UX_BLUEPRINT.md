# Owner command centre and employee interaction

The existing owner route /distributor/vceo renders [VceoPanel](../client/components/ui/vceo-panel.jsx) and [domain views](../client/components/ui/vceo-views.jsx). A dedicated navigation rail and Bot icon identify the workspace. Keep company context visible and preserve the return to the business workspace. Use HeroUI v2 controls, Lucide icons and [shared dashboard tokens](../client/components/ui/dashboard-theme.css). Forest green identifies primary actions, lime highlights selection, and frosted white panels sit on cool gray. Retain a single visible focus ring, responsive navigation, sensible heading focus, live loading/error statuses and reduced-motion behaviour.

| Screen | Current entry point and proposed next increment |
|---|---|
| Talk to Ummukulsu | [Owner chat](../client/components/ui/vceo-chat.jsx) has a fixed composer, source links, searchable saved chats and an unsaved on-device mode. History opens in a drawer on smaller screens. Add an authenticated Malayalam voice turn in phase 10. |
| Business Pulse | Show current company snapshot, exceptions, team and daily review. Add dated health factors, important opportunities, recent verified AI activity and human decisions as those services ship. |
| Today’s Priorities | Surface flagged records and due dates. Add owner, evidence, urgency and explanation of ordering. |
| Boss Approvals | Existing reminder rules and assistant proposal workflow. Add revision-bound approval cards with change diff, evidence, impact, alternatives and expiry. |
| People & Performance | Scoped employee and overdue-work counts. Add manager-owned support cases, employee corrections and review milestones. |
| Sales & Growth | Visible sales records and playbooks. Add conversion cohorts, unknown loss reasons and evidenced scenarios. |
| Operations | Projects, materials, tasks and service records. Add dependency, material and qualified-review flags. |
| Finance | Outstanding balances and recorded collections. Show period, source, currency, unavailable balances and forecast assumptions. |
| Future Risks | Current warning records. Add labelled horizon, uncertainty, rule version, review date and assigned owner. |
| Automation Centre | Show existing reminder status and delivery records. Add scoped pause, run timeline, failed effects and reconciliation. |
| Skills | Workflow playbooks and permitted links. Add individual capability, authority ceiling, owner and pause state. |
| Executive Reports | Available management reports and period summaries. Add daily, weekly and monthly executive documents with drilldowns. |
| Settings | Browser opening screen and account/company settings. Add mandate versions, briefing schedule, locale, budget, plan history and retention controls. |

## Interaction details

Greet the owner by their available display name. Lead with a meaningful action or business exception. Distinguish missing access, loading, failed reads, empty scoped data and recorded zero. Deep links must reauthorize on the server. On company change discard the previous transcript, drafts and cached metrics. Present totals as accessible text. Allow keyboard-only navigation and preserve access to all thirteen destinations on narrow screens.

For approved voice, identify UMMUKULSU as AI. Offer Malayalam, English and mixed-language input, transcript correction, interrupt and replay where supported. A sample owner question is “ഉമ്മുകുൽസു, ഇന്നത്തെ പ്രധാനപ്പെട്ട കാര്യങ്ങൾ എന്തൊക്കെയാണ്?” Use the approved female persona with emphasis on Ummu, and validate pronunciation with native speakers. Show microphone state, explicit permission and an equivalent text path. Confirm approvals through authenticated UI with exact parameters. Avoid speaking sensitive details on a shared device without confirmation.

In the existing employee workspace add assigned daily work, priority and deadlines, originating AI skill, manager, blockers, training suggestions and completion evidence. Provide request assistance, correction and human escalation. Limit feedback and personnel records to authorized viewers. Owner onboarding shows prefilled source information, remaining decisions and policy version diff. Show pause and read-only states with an explanation and the authorized remedy.
