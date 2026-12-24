-- Runs inside the account provisioning transaction. No production rows are updated.
CREATE TEMP TABLE showcase ON COMMIT DROP AS
SELECT n,
  current_setting('demo.company')::uuid company,
  current_setting('demo.owner')::uuid owner_id,
  current_setting('demo.admin')::uuid admin_id,
  current_setting('demo.customer')::uuid customer,
  current_setting('demo.contact')::uuid customer_contact,
  gen_random_uuid() contact,
  gen_random_uuid() supplier,
  gen_random_uuid() inventory,
  gen_random_uuid() purchase,
  gen_random_uuid() referred,
  o.id AS order_id,
  p.id AS project,
  q.id AS enquiry,
  cv.id AS version_id,
  item.id AS product,
  item.name AS product_name,
  item.unit,
  item.demo_price_paise AS price
FROM generate_series(1, current_setting('demo.total')::int) n
  JOIN business_orders o ON o.company_id = current_setting('demo.company')::uuid
  AND o.reference = 'DEMO-ORD-' || lpad(n::text, 3, '0')
  JOIN installation_projects p ON p.order_id = o.id
  JOIN customer_enquiries q ON q.customer_id = current_setting('demo.customer')::uuid
  AND q.title LIKE '% · Demo rooftop ' || n || ', Kochi (demo)'
  JOIN enquiry_quotations thread ON thread.enquiry_id = q.id
  JOIN LATERAL (
    SELECT id
    FROM quotation_versions
    WHERE quotation_id = thread.id
    ORDER BY version DESC
    LIMIT 1
  ) cv ON true
  JOIN (
    SELECT *,
      row_number() OVER (
        ORDER BY id
      ) rn
    FROM catalogue_products
    WHERE public_visible
      AND status = 'published'
  ) item ON item.rn = n;
DO $$ BEGIN IF (
  SELECT count(*)
  FROM showcase
) <> current_setting('demo.total')::int THEN RAISE EXCEPTION 'Missing published products or linked order/quotation fixtures';
END IF;
END $$;
INSERT INTO workflow_notifications(id, user_id, enquiry_id, version_id, message)
SELECT gen_random_uuid(),
  customer,
  enquiry,
  version_id,
  'Your quotation for demo rooftop ' || n || ' is available.'
FROM showcase;
INSERT INTO workflow_notifications(id, user_id, company_id, enquiry_id, message)
SELECT gen_random_uuid(),
  owner_id,
  company,
  enquiry,
  'Quotation issued for demo rooftop ' || n
FROM showcase;
INSERT INTO service_contracts(
    id,
    company_id,
    order_id,
    contact_id,
    reference,
    terms,
    start_at,
    end_at,
    next_visit,
    created_by
  )
SELECT gen_random_uuid(),
  company,
  order_id,
  customer_contact,
  'DEMO-AMC-' || n,
  'Annual solar inspection and cleaning (demo)',
  current_date,
  current_date + 365,
  current_date + n,
  owner_id
FROM showcase;
INSERT INTO equipment_assets(
    id,
    company_id,
    order_id,
    category,
    brand,
    model,
    serial,
    warranty_terms,
    recorded_by
  )
SELECT gen_random_uuid(),
  company,
  order_id,
  'inverter',
  'Harbour Demo',
  'Hybrid 3kW',
  'HARBOUR-DEMO-' || n,
  'Demo equipment reserved for installation.',
  owner_id
FROM showcase;
INSERT INTO company_contacts(id, company_id, kind, name, service_address)
SELECT contact,
  company,
  'business',
  'Demo rooftop client ' || n,
  'Survey site ' || n || ', Kochi'
FROM showcase;
INSERT INTO crm_leads(
    id,
    company_id,
    contact_id,
    title,
    source,
    interest,
    location,
    assignee_id,
    priority,
    next_action,
    follow_up
  )
SELECT gen_random_uuid(),
  company,
  contact,
  'Rooftop assessment ' || n,
  'website',
  'Solar installation',
  'Kochi',
  owner_id,
  'normal',
  'Confirm survey date',
  current_date + n %14
FROM showcase;
INSERT INTO business_tasks(
    id,
    company_id,
    title,
    description,
    order_id,
    project_id,
    assignee_id,
    priority,
    due_date
  )
SELECT gen_random_uuid(),
  company,
  'Site survey follow-up ' || n,
  'Confirm access with the demo customer.',
  order_id,
  project,
  owner_id,
  'normal',
  current_date + n %14
FROM showcase;
INSERT INTO suppliers(id, company_id, name, email)
SELECT supplier,
  company,
  'Demo component supplier ' || n,
  'supply-' || n || '@harbour-demo.example.invalid'
FROM showcase;
INSERT INTO inventory_items(id, company_id, product_id, name, sku, unit, warehouse)
SELECT inventory,
  company,
  product,
  product_name,
  'DEMO-STOCK-' || n,
  unit,
  'Kochi demo depot'
FROM showcase;
INSERT INTO purchase_orders(
    id,
    company_id,
    supplier_id,
    reference,
    expected_date,
    tax_mode
  )
SELECT purchase,
  company,
  supplier,
  'DEMO-PO-' || n,
  current_date + n %14,
  'unknown'
FROM showcase;
INSERT INTO purchase_order_items(id, company_id, purchase_id, item_id, quantity_milli)
SELECT gen_random_uuid(),
  company,
  purchase,
  inventory,
  5000
FROM showcase;
INSERT INTO distributor_offers(
    id,
    company_id,
    product_id,
    distributor_sku,
    price_mode,
    price_unit,
    availability,
    status,
    created_by
  )
SELECT gen_random_uuid(),
  company,
  product,
  'DEMO-SKU-' || n,
  'request_quote',
  unit,
  'on_request',
  'pending',
  owner_id
FROM showcase;
INSERT INTO white_label_requests(
    id,
    company_id,
    user_id,
    operation_key,
    fingerprint,
    message,
    contact_preference
  )
SELECT gen_random_uuid(),
  company,
  owner_id,
  gen_random_uuid(),
  md5('demo-' || n),
  'Demo storefront request for location ' || n,
  'email'
FROM showcase;
INSERT INTO platform_cost_entries(
    id,
    period_start,
    period_end,
    category,
    amount_paise,
    currency,
    evidence_reference,
    recorded_by
  )
SELECT gen_random_uuid(),
  current_date - n,
  current_date - n,
  'hosting',
  10000 + n,
  'INR',
  'Fictional hosting estimate DEMO-' || n,
  admin_id
FROM showcase;
INSERT INTO company_partner_relationships(
    id,
    company_id,
    partner_name,
    email,
    token_hash,
    expires_at,
    invited_by
  )
SELECT gen_random_uuid(),
  company,
  'Demo energy partner ' || n,
  'partner-' || n || '@harbour-demo.example.invalid',
  md5(gen_random_uuid()::text) || md5(gen_random_uuid()::text),
  now() + interval '14 days',
  owner_id
FROM showcase;
-- Referral recipients are disabled synthetic identities with no usable credentials.
INSERT INTO users(
    id,
    email,
    display_name,
    password_hash,
    status,
    account_type
  )
SELECT referred,
  'referral-' || n || '@harbour-demo.example.invalid',
  'Demo referral ' || n,
  'disabled',
  'disabled',
  'customer'
FROM showcase;
INSERT INTO customer_referral_codes(user_id, code)
SELECT DISTINCT customer,
  upper(substr(md5(customer::text), 1, 10))
FROM showcase ON CONFLICT(user_id) DO NOTHING;
INSERT INTO customer_referrals(
    id,
    referrer_user_id,
    referred_user_id,
    code,
    rules_version
  )
SELECT gen_random_uuid(),
  s.customer,
  s.referred,
  c.code,
  r.rules_version
FROM showcase s
  JOIN customer_referral_codes c ON c.user_id = s.customer
  CROSS JOIN referral_program_control r;