CREATE TEMP TABLE demo_staff ON COMMIT DROP AS
SELECT row_number() OVER (
        ORDER BY o.reference
    )::integer n,
    gen_random_uuid() employee,
    o.company_id company,
    o.owner_id owner_id,
    o.contact_id contact,
    o.id AS order_id,
    p.id AS project
FROM business_orders o
    JOIN installation_projects p ON p.order_id = o.id
WHERE o.company_id = current_setting('demo.company')::uuid
    AND o.reference LIKE 'DEMO-ORD-%';
INSERT INTO company_departments(company_id, template_code, code, name)
SELECT current_setting('demo.company')::uuid,
    code,
    code,
    name
FROM department_templates;
INSERT INTO company_designations(
        company_id,
        department_id,
        code,
        name,
        level,
        default_role,
        default_permissions
    )
SELECT d.company_id,
    d.id,
    t.code,
    t.name,
    t.level,
    t.default_role,
    t.default_permissions
FROM company_departments d
    JOIN designation_templates t ON t.department_code = d.template_code
WHERE d.company_id = current_setting('demo.company')::uuid;
INSERT INTO company_memberships(
        id,
        company_id,
        status,
        employee_name,
        employee_email,
        employment_type,
        joining_date,
        role_id,
        department_id,
        designation_id,
        employee_scope,
        employee_permissions
    )
SELECT s.employee,
    s.company,
    'pending',
    'Demo team member ' || s.n,
    'staff-' || s.n || '@harbour-demo.example.invalid',
    'full_time',
    current_date -180,
    t.default_role,
    t.department_id,
    t.id,
    'records',
    '{}'
FROM demo_staff s
    JOIN (
        SELECT *,
            row_number() OVER(
                ORDER BY department_id,
                    code
            ) seq,
            count(*) OVER() total
        FROM company_designations
        WHERE company_id = current_setting('demo.company')::uuid
    ) t ON t.seq = 1 + mod(s.n -1, t.total);
INSERT INTO employee_attendance_revisions(
        id,
        revision,
        company_id,
        employee_id,
        work_date,
        status,
        worked_minutes,
        note,
        recorded_by
    )
SELECT gen_random_uuid(),
    1,
    company,
    employee,
    current_date -1,
    'present',
    480,
    'Local demonstration timesheet',
    owner_id
FROM demo_staff;
INSERT INTO employee_payroll_revisions(
        id,
        revision,
        company_id,
        employee_id,
        period,
        status,
        items,
        earnings_paise,
        deductions_paise,
        note,
        recorded_by
    )
SELECT gen_random_uuid(),
    1,
    company,
    employee,
    date_trunc('month', current_date)::date,
    'draft',
    '[{"kind":"earning","label":"Demo monthly pay","amountPaise":"2500000"}]'::jsonb,
    2500000,
    0,
    'Fictional payroll preview',
    owner_id
FROM demo_staff;
INSERT INTO company_invitations(
        id,
        company_id,
        email,
        role_id,
        token_hash,
        delivery,
        invited_by,
        expires_at,
        membership_id
    )
SELECT gen_random_uuid(),
    s.company,
    m.employee_email,
    m.role_id,
    md5(gen_random_uuid()::text) || md5(gen_random_uuid()::text),
    'manual',
    s.owner_id,
    now() + interval '7 days',
    m.id
FROM demo_staff s
    JOIN company_memberships m ON m.id = s.employee;
INSERT INTO mail_jobs(
        id,
        kind,
        user_id,
        company_id,
        recipient,
        status,
        expires_at,
        finished_at
    )
SELECT gen_random_uuid(),
    'employee',
    owner_id,
    company,
    'staff-' || n || '@harbour-demo.example.invalid',
    'cancelled',
    now(),
    now()
FROM demo_staff;
INSERT INTO company_work_reports(
        id,
        company_id,
        user_id,
        operation_key,
        report_date,
        report_hour,
        work_summary,
        next_step
    )
SELECT gen_random_uuid(),
    company,
    owner_id,
    gen_random_uuid(),
    current_date - n,
    14,
    'Demo site survey report ' || n,
    'Confirm the panel layout.'
FROM demo_staff;
INSERT INTO funding_applications(
        company_id,
        contact_id,
        project_id,
        kind,
        reference,
        institution,
        requested_paise,
        assignee_id,
        created_by,
        customer_visible
    )
SELECT company,
    contact,
    project,
    kind,
    'DEMO-' || kind || '-' || n,
    'Fictional programme',
    25000000,
    owner_id,
    owner_id,
    true
FROM demo_staff
    CROSS JOIN (
        VALUES ('loan'),
('subsidy')
    ) f(kind);
INSERT INTO customer_collections(
        id,
        company_id,
        invoice_id,
        amount_paise,
        method,
        external_reference,
        collected_on,
        reason,
        actor_id
    )
SELECT gen_random_uuid(),
    s.company,
    i.id,
    10000,
    'other',
    'DEMO-RECEIPT-' || s.n,
    current_date,
    'Simulated receipt only',
    s.owner_id
FROM demo_staff s
    JOIN customer_invoices i ON i.order_id = s.order_id;
INSERT INTO supplier_bills(
        id,
        company_id,
        supplier_id,
        purchase_id,
        reference,
        amount_paise,
        tax_mode,
        due_date,
        evidence_reference
    )
SELECT gen_random_uuid(),
    p.company_id,
    p.supplier_id,
    p.id,
    'DEMO-BILL-' || s.n,
    120000,
    'unknown',
    current_date + 14,
    'Fictional supplier invoice'
FROM demo_staff s
    JOIN purchase_orders p ON p.company_id = s.company
    AND p.reference = 'DEMO-PO-' || s.n;
-- Review queues contain fictional applicants owned by the disabled local directory fixture.
-- No application is approved and none of these applicants appear in public search.
INSERT INTO companies(
        id,
        name,
        city,
        business_email,
        created_by,
        lifecycle,
        marketplace_status
    )
SELECT gen_random_uuid(),
    'Demo ' || q.label || ' applicant ' || s.n,
    'Kochi',
    q.label || '-' || s.n || '@review-demo.example.invalid',
    u.id,
    q.lifecycle,
    q.market
FROM demo_staff s
    JOIN users u ON u.email = 'directory-owner@seed.invalid'
    AND u.status = 'disabled'
    CROSS JOIN (
        VALUES ('onboarding', 'pending_review', 'not_requested'),
('listing', 'active', 'pending'),
('returned', 'active', 'withdrawn')
    ) q(label, lifecycle, market);
INSERT INTO company_memberships(id, company_id, user_id, role_id)
SELECT gen_random_uuid(),
    c.id,
    c.created_by,
    'owner'
FROM companies c
    JOIN users u ON u.id = c.created_by
WHERE c.business_email LIKE '%@review-demo.example.invalid'
    AND u.email = 'directory-owner@seed.invalid';