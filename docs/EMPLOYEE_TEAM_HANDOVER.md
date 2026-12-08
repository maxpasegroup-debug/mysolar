# MY SOLAR employee management

## Owner workflow

Open **Home → Team Management** with a Distributor Owner account. Activate the departments your company uses. You can change their names, create custom departments and designations, register branches, and assign department heads. Selecting a department in Add employee limits the designation choices to that department.

The five-step form collects personal and employment information, organization assignments, a reporting manager, and a reviewed access configuration. Create employee reserves a membership with a generated employee number. Create and share produces a private activation link, while configured email delivery queues the invitation. The invitation expires in 48 hours. Issuing a replacement rotates the link. The person signs up or signs in as a business user with the invited, verified email address and accepts the invitation. The same membership then becomes active.

Use All employees to find and edit an employee. The profile displays real assignments and activity. The organization tree follows saved reporting relationships. A missing reporting manager means the employee reports directly to the business owner. Ending a managed employee’s access revokes pending invitations, invalidates the relevant sessions and returns active direct reports to the owner. Historical work remains attributed to its original employee.

Returning business users with one authorized company open Home directly. The Home company menu switches between authorized memberships and offers **Register another company**. A person with multiple memberships and no selected company chooses one on Home.

## Existing system and schema

The implementation extends the existing company membership, business user, session, invitation, role profile, team, reporting manager, subscription and audit models. GraphQL workspace reads and REST writes use the existing account, selected-company and CSRF checks. Platform grants remain separate. Owner access is checked again on the server.

Migration `058_employee_directory.sql` adds department and designation master templates, company departments, company designations and organizational branches. It extends `company_memberships` with employee identity, profile, designation, branch, scope, explicit permission grants, additional roles and lifecycle metadata. An unclaimed membership has no user or credentials. The invitation can reference its reserved membership. Tenant-composite foreign keys and constraints guard assignments. Generated employee numbers, company email and normalized phone uniqueness, optimistic revisions and transactional commands prevent duplicate or partial writes. The migration also checks reporting relationships at the database level. There is no second employee login table.

## Catalogue

The original lists contained 73 titles. Operations Analyst, Marketing Manager and Loan Follow-up Executive bring the catalogue to the requested 76. The catalogue is shared. Activation, custom labels, reporting levels and defaults are company-specific.

| Department | Count | Designations |
|---|---:|---|
| Management | 4 | General Manager, Operations Manager, Branch Manager, Operations Analyst |
| Sales & Marketing | 9 | Sales Manager, Sales Supervisor, Sales Executive, Business Development Executive, Solar Consultant, Telecaller, Quotation Executive, Digital Marketing Executive, Marketing Manager |
| Technical & Engineering | 6 | Technical Manager, Site Survey Engineer, Solar Design Engineer, Electrical Engineer, Structural Engineer, Estimation Engineer |
| Installation & Projects | 12 | Project Manager, Project Coordinator, Site Engineer, Site Supervisor, Installation Team Leader, Solar Installation Technician, Electrician, Fabrication Technician, Installation Helper, Safety Officer, Quality Inspector, Commissioning Engineer |
| Service & Maintenance | 9 | Service Manager, Service Supervisor, Service Coordinator, Service Engineer, Service Technician, Inverter & Battery Technician, Panel Cleaning Technician, Remote Monitoring Executive, AMC Executive |
| Purchase & Inventory | 7 | Purchase Manager, Purchase Executive, Inventory Manager, Warehouse Manager, Storekeeper, Stock Assistant, Warranty Executive |
| Logistics & Distribution | 5 | Distribution Manager, Logistics Coordinator, Dispatch Executive, Delivery Driver, Delivery Assistant |
| Accounts & Finance | 4 | Finance Manager, Accountant, Billing Executive, Collection Executive |
| Administration & HR | 5 | Office Administrator, HR Manager, HR Executive, Office Assistant, Receptionist |
| Customer Support | 4 | Customer Support Manager, Customer Relationship Executive, Customer Support Executive, Complaint Handling Executive |
| Documentation & Approvals | 6 | Documentation Manager, Documentation Executive, KSEB / DISCOM Liaison Executive, Subsidy Processing Executive, Net Metering Coordinator, Compliance Executive |
| Loan & Customer Financing | 5 | Loan Department Manager, Loan Coordination Officer (LCO), Loan Processing Executive, Loan Documentation Executive, Loan Follow-up Executive |

## API and pages

The owner page is `/distributor/team`. Its selectable views cover Overview, All employees, Add employee, Departments, Designations, Roles & permissions, Organization tree, Invitations and Activity logs. Profile and edit views carry the membership UUID. Existing company controls remain reachable for custom role profiles, teams and sales controls.

All paths below are relative to `/api/companies/current/team`. GET resources are also available through the existing GraphQL `read(path:)` query with the same authorization checks.

| Method and path | Purpose |
|---|---|
| GET /directory | Company hierarchy, master catalogue, organizational choices, role templates, totals, invitations and team activity |
| GET /employees | Server-filtered page with an exact total. Accepts name, normalized mobile or employee ID search and department, designation, branch, status and employment type filters |
| GET /employees/:id | Employment details, permissions, assigned records and activity |
| POST /employees, PATCH /employees/:id | Reserve or update an employee membership and its assignments |
| POST /employees/:id/status | Activate, deactivate, revoke or archive access |
| POST /employees/:id/invite, POST /invitations/:id/revoke | Issue or rotate an invitation and revoke a pending invitation |
| POST /departments, PATCH /departments/:id | Activate or customize company departments, assign their head or archive |
| POST /designations, PATCH /designations/:id | Create and configure company designations, defaults and reporting levels |
| POST /branches | Create a company branch |

The existing `/api/invitations/preview` and `/api/invitations/accept` endpoints validate the recipient and token. The owner receives a share link only when requesting private-link delivery. Users choose their credentials through the existing business identity flow.

See the [employee permission matrix and module dependencies](EMPLOYEE_ACCESS_MATRIX.md) and the [deployment and rollback instructions](EMPLOYEE_TEAM_DEPLOYMENT.md).

The broader browser run also identified two interactions outside Team Management. The liked-items dialog now retains keyboard focus after the last card is removed. The quotation recipient form safely handles a select change during remount and still requires a fresh eligibility check after a material edit.

## Acceptance coverage

The numbered ranges refer to the requested acceptance checklist. Synthetic records are created only in an isolated PostgreSQL cluster. Tests of mail delivery use the real queue and worker with a captured transport.

| Checks | Verification |
|---|---|
| 1–4 | Production Next browser opens owner Team Management and filters the designation combobox by selected department. The API test checks all 12 master departments, counts per department, 76 distinct titles, and absence of employees before creation. |
| 5–11 | API tests create Sales Executive, Telecaller, Site Engineer, Site Supervisor, Service Technician, Loan Coordination Officer and Accountant with generated employee numbers. |
| 12–15 | Custom departments, inline designations, reporting managers, additional auth roles and company role profiles are created through owner commands. Foreign department and role profile references are rejected. |
| 16–19 | Disposable signup, identity verification, activation, replay rejection, login, authorized dashboard and task navigation. The outbox test captures the intended activation email. |
| 20–22 | A non-owner cannot manage Team through its direct URL, GraphQL or the REST API. Tenant headers, records, protected files, restricted payments and attempts to expand grants are exercised in the API suites. |
| 23–27 | Browser refresh and new login retain the same membership. Transfer, designation changes, manager changes, profile changes and effective permission changes are checked against durable rows and live requests. |
| 28–31 | Deactivation invalidates access and moves direct reports back to the owner. Restoring, revoking and archiving accounts preserve history. Direct and cyclic reporting assignments are rejected. |
| 32–33 | Concurrent creates yield one membership. Invalid input, a foreign assignment and an injected outbox write failure roll back records, invitations and activity together. |
| 34–36 | The existing business/customer authentication, invitation, marketplace, quotation, enquiry, service coverage, onboarding and ownership regression suites run on isolated schemas. The new directory tests also compare company ownership and publication state before and after employee operations. |

## Source inventory

### Created

- `client/components/team/employee-directory.jsx`
- `client/components/team/employee-form.jsx`
- `client/components/team/team-fields.jsx`
- `client/components/team/team-management.css`
- `client/components/team/team-management.jsx`
- `client/components/team/team-structure.jsx`
- `client/components/ui/home-company-menu.jsx`
- `server/db/migrations/058_employee_directory.sql`
- `server/team/access.js`
- `server/team/directory.js`
- `server/team/employees.js`
- `server/team/invitations.js`
- `server/team/routes.js`
- `server/team/structure.js`
- `tests/employee-access.integration.test.mjs`
- `tests/employee-directory.browser.test.mjs`
- `tests/employee-directory.integration.test.mjs`
- `tests/team-management-integrity.integration.test.mjs`
- `docs/EMPLOYEE_ACCESS_MATRIX.md`
- `docs/EMPLOYEE_TEAM_DEPLOYMENT.md`
- `docs/EMPLOYEE_TEAM_HANDOVER.md`

### Modified

- `client/components/ui/liked-items.jsx`
- `client/components/ui/screens.css`
- `client/components/ui/screens.jsx`
- `client/features/account/account.js`
- `client/features/business/boss-dashboard.js`
- `client/features/customer/purchase.js`
- `client/features/public/welcome.js`
- `client/features/workspace/app.js`
- `client/features/workspace/operations.js`
- `client/features/workspace/organization.js`
- `client/features/workspace/workspace.js`
- `server/auth/routes.js`
- `server/auth/sessions.js`
- `server/automation/engine.js`
- `server/commercial/os-access.js`
- `server/commercial/policy.js`
- `server/controllers/business/documents.js`
- `server/controllers/business/people-sales.js`
- `server/controllers/operations/crm.js`
- `server/controllers/operations/funding.js`
- `server/controllers/operations/notifications.js`
- `server/controllers/operations/read.js`
- `server/controllers/purchase/notifications.js`
- `server/controllers/setup/invitations.js`
- `server/controllers/tenancy/index.js`
- `server/errors.js`
- `server/models/operations/read.js`
- `server/models/operations/reporting.js`
- `server/operations/core.js`
- `server/operations/customer-360.js`
- `server/operations/work-handoffs.js`
- `server/permissions.js`
- `server/purchase/notification-scope.js`
- `server/purchase/service.js`
- `server/routes/domain.js`
- `server/setup/invitation-delivery.js`
- `server/tenancy/context.js`
- `scripts/browser-check.mjs`
- `tests/enquiry-recipient-review.test.mjs`
- `tests/helpers/isolated-app.mjs`
- `tests/platform-admin.test.mjs`

## Verification commands

Run from the repository root with workspace dependencies installed. The PostgreSQL harness starts a fresh loopback-only cluster and uses synthetic identities. Set `POSTGRES_BIN` to a directory with compatible `initdb`, `postgres` and `pg_ctl`. The production browser test requires a matching Chromium and ChromeDriver.

```sh
npm test
npm run lint
npm run build
TEAM_BROWSER=1 POSTGRES_BIN=/usr/lib/postgresql/18/bin node scripts/verify-postgres.mjs
npm run test:browser
```

The ordinary unit command intentionally skips database-dependent suites without a disposable URL. The isolated full run includes them. The standalone legacy browser suite uses response fixtures, while the employee browser acceptance test uses a production Next.js build and real API/database writes.

Screenshots from the isolated employee run are in `.verification/employee-team/owner-overview-desktop.png`, `.verification/employee-team/employees-mobile.png` and `.verification/employee-team/organization-tree-mobile.png`.

## Prior employee-directory verification

| Run | Passed | Failed | Skipped | Blocked |
|---|---:|---:|---:|---:|
| Full isolated PostgreSQL run, including production Next browser acceptance | 767 | 0 | 0 | 0 |
| Employee production browser suite, included above | 8 | 0 | 0 | 0 |
| Standalone browser regression assertions | 1321 | 0 | 0 | 0 |
| Ordinary unit command without a database URL | 318 | 0 | 87 | 0 |
| Static checks following the Next production build | 2713 | 0 | 0 | 0 |
| Lint command, the same repository checker | 2713 | 0 | 0 | 0 |

The Next.js production build succeeded. The standalone browser run reported zero uncaught JavaScript exceptions. The runs overlap, so the counts are presented independently. Tests include protected API and GraphQL queries, staff escalation and cross-tenant denials, template seeding, customer and owner login, quotations, enquiries, coverage, handoffs and marketplace workflows.

These counts describe the initial employee directory through migration 058. The release extension below covers attendance, payroll, personnel documents and the email-only verification policy.
