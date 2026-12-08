# Employee access in Team Management

The owner selects a primary authentication role, optional additional staff roles, a record scope, and the exact permissions to grant. A designation supplies suggestions for review. The server derives the active company from the signed-in session and checks active membership for every protected company request, including GraphQL reads. An existing company role profile can further restrict the result. Disabling that profile removes its operational permissions immediately.

## Record scopes

| Owner selection | Records available to the employee |
| --- | --- |
| Company-wide | Records in the active company covered by the selected permissions. Existing assigned-only grants continue to require assignment. |
| Assigned branch | Records assigned to an active member of the selected company branch, including projects through project team membership. |
| Assigned department | The corresponding records assigned to active members of the employee’s department. |
| Assigned team | The corresponding records assigned to active members of the selected company team. |
| Assigned records only | Leads, tasks, service tickets and financing records assigned to the signed-in employee, and projects that include that employee on the team. |
| Assigned tasks only | The employee’s own assigned tasks, plus basic workspace access and personal work reports if granted. |
| Custom permissions | Explicitly selected permissions over the employee’s own record assignments. |

A scoped customer portfolio follows the permitted leads, financing applications, tasks, tickets and projects linked to the customer. An enquiry or quotation follows its linked CRM lead. The owner can assign the initial customer-related work to establish the employee’s portfolio. Group-level record access continues to respect individual workflow checks such as the named employee responsible for recording financing progress. Inventory, procurement and financial ledgers have company-level ownership in the current data model. Their permissions are available under company-wide access.

## Department permission suggestions

| Department | Suggested authentication role | Initial operational scope and permissions |
| --- | --- | --- |
| Management | Supervisor | Department tasks and personal work reports. Additional management actions require explicit grants. |
| Sales & Marketing | Sales | Assigned CRM leads, follow-ups and tasks. Authorize enquiry correspondence and quotation drafting/sending separately. Telecallers can log responses against assigned leads. |
| Technical & Engineering | Field Engineer | Assigned projects, site survey observations, permitted project progress, and tasks. |
| Installation & Projects | Field Engineer | Assigned projects and tasks, field-editable milestones and installation checklists. |
| Service & Maintenance | Field Engineer | Assigned service tickets and tasks. Existing service status and evidence rules apply. |
| Purchase & Inventory | Inventory Manager | Company stock and procurement reads, plus tasks. Stock adjustment, receipt and other mutations require explicit grants. |
| Logistics & Distribution | Field Engineer | Assigned tasks. The existing Orders module additionally supports fulfilment and delivery records when authorized. |
| Accounts & Finance | Accounts | Company financial reads and tasks. Managed staff need both financial mutation authority and a separate posting grant for money postings. |
| Administration & HR | Supervisor | Assigned tasks. The owner may explicitly grant attendance management and payroll preparation to an eligible staff role. |
| Customer Support | Field Engineer | Assigned service tickets and tasks. |
| Documentation & Approvals | Field Engineer | Assigned projects and tasks. Operational documents use separate file permissions. |
| Loan & Customer Financing | Sales | Assigned financing trackers, progress and follow-up, plus tasks. The Loan Coordination Officer suggestion also includes assigned customers and creation of a private tracker for their own portfolio. |

Each company chooses its departments and may customize designation suggestions. Existing role grants, employee-selected grants, scope, enabled role profile, record assignment, company plan, account status and workflow rules determine actual access. Ownership, company access administration, global platform powers, financial reversals and operating-company approval are outside the employee grant catalogue.

## Financing and protected files

The financing module records the institution, actual submission reference/date, follow-ups, documented lender decisions and disbursement history. A Loan Coordination Officer can create a tracker assigned to themselves for a customer in their portfolio. Recording a lender decision requires an explicit permission, a prior submission, an actual decision date/document reference, a reason, and confirmation. The application records the supplied decision. Only the established privileged workflow can correct a previous decision. No action submits a loan to a lender, decides eligibility, transfers funds or settles an invoice.

Managed employees need explicit file-read or file-management permission plus access to the underlying operational record. Uploads use the existing content scanner and encrypted private storage. Files attached to financing applications remain private to the company. Grant both file permissions when employees need to upload and then read the files.

## Attendance, payroll and personnel files

| Action | Employee | Explicitly authorized delegate | Business owner |
| --- | --- | --- | --- |
| Read attendance | Own entries | Own and employees in scope | Company employees |
| Record or correct attendance | Requires delegation | In-scope employees other than self | Company employees |
| Read payroll | Own finalized statements | Own final statements and in-scope payroll | Company drafts and finalized statements |
| Prepare a payroll draft | Requires delegation | In-scope employees other than self | Company employees |
| Finalize payroll | Owner required | Owner required | Yes |
| Read personnel documents | Files the owner shared with this employee | Same personal access | Files for company employees |
| Upload, share, unshare or remove personnel documents | Owner required | Owner required | Yes |

The owner grants `hr.attendance.manage` or `hr.payroll.prepare` explicitly. Department, designation and reporting level confer no HR grants. Attendance corrections and payroll revisions retain their history. Payroll uses monthly INR earnings and deductions supplied by the authorized user. Only a finalized statement is visible to its employee. Bank transfers, statutory calculations and tax filing require separate systems.

Personnel uploads use the configured scanner, encrypted storage and the existing company quota. Sharing is off by default. The owner can withdraw sharing. An employee's operational file permissions do not expose colleagues’ HR files.

## Operational dependencies

Available modules include CRM, enquiries and quotations, projects and site tracking, work reports, service tickets, purchasing, stock movements, invoices, recorded receipts, financing trackers, attendance, monthly payroll statements and the personnel vault. Leave approval, recruitment, fleet tracking, direct lender APIs, automated utility or subsidy submissions and CAD design require separate integrations or modules. A specific lender and its sandbox API are prerequisites for submitting loan applications directly from MY SOLAR.
