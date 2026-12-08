-- Preserve existing memberships and access. Unclaimed memberships have no authenticated identity.
CREATE TABLE department_templates (
 code text PRIMARY KEY, name text NOT NULL UNIQUE, position smallint NOT NULL UNIQUE
);
CREATE TABLE designation_templates (
 department_code text NOT NULL REFERENCES department_templates(code), code text NOT NULL,
 name text NOT NULL, level smallint NOT NULL CHECK(level BETWEEN 2 AND 5),
 default_role text NOT NULL REFERENCES roles(id), default_permissions text[] NOT NULL DEFAULT '{}',
 PRIMARY KEY(department_code,code)
);
INSERT INTO permissions(id,scope)
 SELECT unnest(ARRAY['employee.files.read','employee.files.manage','funding.assigned.create','funding.assigned.decision','finance.post']),'company'
 ON CONFLICT DO NOTHING;

CREATE TABLE company_branches (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), company_id uuid NOT NULL REFERENCES companies(id),
 name text NOT NULL, UNIQUE(id,company_id)
);
CREATE UNIQUE INDEX company_branches_name ON company_branches(company_id,lower(name));
CREATE TABLE company_departments (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), company_id uuid NOT NULL REFERENCES companies(id),
 template_code text REFERENCES department_templates(code), code text NOT NULL, name text NOT NULL,
 description text NOT NULL DEFAULT '', head_id uuid, status text NOT NULL DEFAULT 'active' CHECK(status IN ('active','archived')),
 UNIQUE(id,company_id), UNIQUE(company_id,code), UNIQUE(company_id,template_code),
 FOREIGN KEY(head_id,company_id) REFERENCES company_memberships(id,company_id)
);
CREATE UNIQUE INDEX company_departments_name ON company_departments(company_id,lower(name));
CREATE TABLE company_designations (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), company_id uuid NOT NULL, department_id uuid NOT NULL,
 code text NOT NULL, name text NOT NULL, level smallint NOT NULL CHECK(level BETWEEN 2 AND 5),
 default_role text NOT NULL REFERENCES roles(id) CHECK(default_role NOT IN ('owner','customer','platform_admin')),
 default_permissions text[] NOT NULL DEFAULT '{}', status text NOT NULL DEFAULT 'active' CHECK(status IN ('active','archived')),
 FOREIGN KEY(department_id,company_id) REFERENCES company_departments(id,company_id),
 UNIQUE(id,department_id,company_id), UNIQUE(department_id,code)
);
CREATE UNIQUE INDEX company_designations_name ON company_designations(department_id,lower(name));
ALTER TABLE company_memberships
 ALTER COLUMN user_id DROP NOT NULL,
 DROP CONSTRAINT company_memberships_status_check,
 ADD CHECK(status IN ('active','suspended','removed','pending')),
 ADD COLUMN employee_number bigint GENERATED ALWAYS AS IDENTITY,
 ADD COLUMN employee_name text, ADD COLUMN employee_email text, ADD COLUMN employee_phone text,
 ADD COLUMN employee_photo text, ADD COLUMN employee_address text, ADD COLUMN joining_date date,
 ADD COLUMN employment_type text CHECK(employment_type IN ('full_time','part_time','contract','freelancer','intern','temporary')),
 ADD COLUMN department_id uuid, ADD COLUMN designation_id uuid, ADD COLUMN branch_id uuid,
 ADD COLUMN employee_scope text CHECK(employee_scope IN ('company','branch','department','team','records','tasks','custom')),
 ADD COLUMN employee_roles text[] NOT NULL DEFAULT '{}', ADD COLUMN employee_permissions text[],
 ADD COLUMN archived_at timestamptz, ADD COLUMN employee_revoked_at timestamptz,
 ADD CHECK(user_id IS NOT NULL OR (role_id<>'owner' AND status<>'active' AND employee_email IS NOT NULL AND employee_scope IS NOT NULL)),
 ADD CHECK(status<>'pending' OR user_id IS NULL),
 ADD CHECK(archived_at IS NULL OR status='removed'),
 ADD CHECK(employee_scope IS NULL OR (role_id<>'owner' AND employee_permissions IS NOT NULL)),
 ADD CHECK(employee_scope IS DISTINCT FROM 'branch' OR branch_id IS NOT NULL),
 ADD CHECK(employee_scope IS DISTINCT FROM 'department' OR department_id IS NOT NULL),
 ADD CHECK(employee_scope IS DISTINCT FROM 'team' OR team_id IS NOT NULL),
 ADD CHECK(employee_email IS NULL OR employee_email=lower(employee_email)),
 ADD CHECK(designation_id IS NULL OR department_id IS NOT NULL),
 ADD FOREIGN KEY(branch_id,company_id) REFERENCES company_branches(id,company_id),
 ADD FOREIGN KEY(department_id,company_id) REFERENCES company_departments(id,company_id),
 ADD FOREIGN KEY(designation_id,department_id,company_id) REFERENCES company_designations(id,department_id,company_id),
 ADD UNIQUE(company_id,employee_number);
CREATE UNIQUE INDEX employee_directory_email ON company_memberships(company_id,employee_email);
CREATE UNIQUE INDEX employee_directory_phone ON company_memberships(company_id,regexp_replace(employee_phone,'[^0-9]','','g')) WHERE employee_phone IS NOT NULL AND employee_phone<>'';
CREATE INDEX employee_directory_department ON company_memberships(company_id,department_id,designation_id);
CREATE INDEX employee_directory_branch ON company_memberships(company_id,branch_id);
CREATE INDEX employee_directory_manager ON company_memberships(company_id,reporting_manager_id);
ALTER TABLE company_invitations ADD COLUMN membership_id uuid,
 ADD FOREIGN KEY(membership_id,company_id) REFERENCES company_memberships(id,company_id);
CREATE INDEX employee_invitations_latest ON company_invitations(company_id,membership_id,created_at DESC);

-- These organizational titles and suggestions are never assigned to a tenant or user by migration.
INSERT INTO department_templates(code,name,position) VALUES
 ('management','Management',1),
 ('sales','Sales & Marketing',2),
 ('engineering','Technical & Engineering',3),
 ('installation','Installation & Projects',4),
 ('service','Service & Maintenance',5),
 ('inventory','Purchase & Inventory',6),
 ('logistics','Logistics & Distribution',7),
 ('finance','Accounts & Finance',8),
 ('hr','Administration & HR',9),
 ('support','Customer Support',10),
 ('documentation','Documentation & Approvals',11),
 ('financing','Loan & Customer Financing',12)
ON CONFLICT DO NOTHING;
INSERT INTO designation_templates(department_code,code,name,level,default_role,default_permissions) VALUES
 ('management','general_manager','General Manager',2,'supervisor','{tasks.own}'),
 ('management','operations_manager','Operations Manager',2,'supervisor','{tasks.own}'),
 ('management','branch_manager','Branch Manager',2,'supervisor','{tasks.own}'),
 ('sales','sales_manager','Sales Manager',2,'sales','{crm.read,crm.manage,tasks.own}'),
 ('sales','sales_supervisor','Sales Supervisor',3,'sales','{crm.read,crm.manage,tasks.own}'),
 ('sales','sales_executive','Sales Executive',4,'sales','{crm.read,crm.manage,tasks.own}'),
 ('sales','business_development_executive','Business Development Executive',4,'sales','{crm.read,crm.manage,tasks.own}'),
 ('sales','solar_consultant','Solar Consultant',4,'sales','{crm.read,crm.manage,tasks.own}'),
 ('sales','telecaller','Telecaller',4,'sales','{crm.read,crm.manage,tasks.own}'),
 ('sales','quotation_executive','Quotation Executive',4,'sales','{crm.read,crm.manage,tasks.own}'),
 ('sales','digital_marketing_executive','Digital Marketing Executive',4,'sales','{crm.read,crm.manage,tasks.own}'),
 ('engineering','technical_manager','Technical Manager',2,'field_engineer','{projects.assigned.read,tasks.own}'),
 ('engineering','site_survey_engineer','Site Survey Engineer',4,'field_engineer','{projects.assigned.read,tasks.own}'),
 ('engineering','solar_design_engineer','Solar Design Engineer',4,'field_engineer','{projects.assigned.read,tasks.own}'),
 ('engineering','electrical_engineer','Electrical Engineer',4,'field_engineer','{projects.assigned.read,tasks.own}'),
 ('engineering','structural_engineer','Structural Engineer',4,'field_engineer','{projects.assigned.read,tasks.own}'),
 ('engineering','estimation_engineer','Estimation Engineer',4,'field_engineer','{projects.assigned.read,tasks.own}'),
 ('installation','project_manager','Project Manager',2,'field_engineer','{projects.assigned.read,tasks.own}'),
 ('installation','project_coordinator','Project Coordinator',4,'field_engineer','{projects.assigned.read,tasks.own}'),
 ('installation','site_engineer','Site Engineer',4,'field_engineer','{projects.assigned.read,tasks.own}'),
 ('installation','site_supervisor','Site Supervisor',3,'field_engineer','{projects.assigned.read,tasks.own}'),
 ('installation','installation_team_leader','Installation Team Leader',3,'field_engineer','{projects.assigned.read,tasks.own}'),
 ('installation','solar_installation_technician','Solar Installation Technician',5,'field_engineer','{projects.assigned.read,tasks.own}'),
 ('installation','electrician','Electrician',5,'field_engineer','{projects.assigned.read,tasks.own}'),
 ('installation','fabrication_technician','Fabrication Technician',5,'field_engineer','{projects.assigned.read,tasks.own}'),
 ('installation','installation_helper','Installation Helper',5,'field_engineer','{projects.assigned.read,tasks.own}'),
 ('installation','safety_officer','Safety Officer',4,'field_engineer','{projects.assigned.read,tasks.own}'),
 ('installation','quality_inspector','Quality Inspector',4,'field_engineer','{projects.assigned.read,tasks.own}'),
 ('installation','commissioning_engineer','Commissioning Engineer',4,'field_engineer','{projects.assigned.read,tasks.own}'),
 ('service','service_manager','Service Manager',2,'field_engineer','{service.assigned,tasks.own}'),
 ('service','service_supervisor','Service Supervisor',3,'field_engineer','{service.assigned,tasks.own}'),
 ('service','service_coordinator','Service Coordinator',4,'field_engineer','{service.assigned,tasks.own}'),
 ('service','service_engineer','Service Engineer',4,'field_engineer','{service.assigned,tasks.own}'),
 ('service','service_technician','Service Technician',5,'field_engineer','{service.assigned,tasks.own}'),
 ('service','inverter_battery_technician','Inverter & Battery Technician',5,'field_engineer','{service.assigned,tasks.own}'),
 ('service','panel_cleaning_technician','Panel Cleaning Technician',5,'field_engineer','{service.assigned,tasks.own}'),
 ('service','remote_monitoring_executive','Remote Monitoring Executive',4,'field_engineer','{service.assigned,tasks.own}'),
 ('service','amc_executive','AMC Executive',4,'field_engineer','{service.assigned,tasks.own}'),
 ('inventory','purchase_manager','Purchase Manager',2,'inventory_manager','{inventory.read}'),
 ('inventory','purchase_executive','Purchase Executive',4,'inventory_manager','{inventory.read}'),
 ('inventory','inventory_manager','Inventory Manager',2,'inventory_manager','{inventory.read}'),
 ('inventory','warehouse_manager','Warehouse Manager',2,'inventory_manager','{inventory.read}'),
 ('inventory','storekeeper','Storekeeper',4,'inventory_manager','{inventory.read}'),
 ('inventory','stock_assistant','Stock Assistant',5,'inventory_manager','{inventory.read}'),
 ('inventory','warranty_executive','Warranty Executive',4,'inventory_manager','{inventory.read}'),
 ('logistics','distribution_manager','Distribution Manager',2,'field_engineer','{tasks.own}'),
 ('logistics','logistics_coordinator','Logistics Coordinator',4,'field_engineer','{tasks.own}'),
 ('logistics','dispatch_executive','Dispatch Executive',4,'field_engineer','{tasks.own}'),
 ('logistics','delivery_driver','Delivery Driver',5,'field_engineer','{tasks.own}'),
 ('logistics','delivery_assistant','Delivery Assistant',5,'field_engineer','{tasks.own}'),
 ('finance','finance_manager','Finance Manager',2,'accounts','{finance.read}'),
 ('finance','accountant','Accountant',4,'accounts','{finance.read}'),
 ('finance','billing_executive','Billing Executive',4,'accounts','{finance.read}'),
 ('finance','collection_executive','Collection Executive',4,'accounts','{finance.read}'),
 ('hr','office_administrator','Office Administrator',4,'supervisor','{tasks.own}'),
 ('hr','hr_manager','HR Manager',2,'supervisor','{tasks.own}'),
 ('hr','hr_executive','HR Executive',4,'supervisor','{tasks.own}'),
 ('hr','office_assistant','Office Assistant',5,'supervisor','{tasks.own}'),
 ('hr','receptionist','Receptionist',4,'supervisor','{tasks.own}'),
 ('support','customer_support_manager','Customer Support Manager',2,'sales','{tasks.own}'),
 ('support','customer_relationship_executive','Customer Relationship Executive',4,'sales','{tasks.own}'),
 ('support','customer_support_executive','Customer Support Executive',4,'sales','{tasks.own}'),
 ('support','complaint_handling_executive','Complaint Handling Executive',4,'sales','{tasks.own}'),
 ('documentation','documentation_manager','Documentation Manager',2,'field_engineer','{tasks.own}'),
 ('documentation','documentation_executive','Documentation Executive',4,'field_engineer','{tasks.own}'),
 ('documentation','kseb_discom_liaison_executive','KSEB / DISCOM Liaison Executive',4,'field_engineer','{tasks.own}'),
 ('documentation','subsidy_processing_executive','Subsidy Processing Executive',4,'field_engineer','{tasks.own}'),
 ('documentation','net_metering_coordinator','Net Metering Coordinator',4,'field_engineer','{tasks.own}'),
 ('documentation','compliance_executive','Compliance Executive',4,'field_engineer','{tasks.own}'),
 ('financing','loan_department_manager','Loan Department Manager',2,'sales','{funding.assigned.read,funding.assigned.update,tasks.own}'),
 ('financing','loan_coordination_officer','Loan Coordination Officer (LCO)',4,'sales','{customers.read,funding.assigned.read,funding.assigned.update,funding.assigned.create,tasks.own}'),
 ('financing','loan_processing_executive','Loan Processing Executive',4,'sales','{funding.assigned.read,funding.assigned.update,tasks.own}'),
 ('financing','loan_documentation_executive','Loan Documentation Executive',4,'sales','{funding.assigned.read,funding.assigned.update,tasks.own}'),
 ('management','operations_analyst','Operations Analyst',4,'supervisor','{tasks.own}'),
 ('sales','marketing_manager','Marketing Manager',2,'sales','{crm.read,tasks.own}'),
 ('financing','loan_follow_up_executive','Loan Follow-up Executive',4,'sales','{funding.assigned.read,funding.assigned.update,tasks.own}')
ON CONFLICT DO NOTHING;

-- Existing handoff tools also update reporting lines. Apply branch/cycle rules at that write boundary.
CREATE FUNCTION employee_reporting_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
 manager company_memberships%ROWTYPE;
BEGIN
 IF TG_OP='UPDATE' AND OLD.employee_scope IS NOT NULL AND OLD.status IS DISTINCT FROM NEW.status
    AND NEW.status IN ('suspended','removed') THEN NEW.employee_revoked_at=clock_timestamp(); END IF;
 IF NEW.status NOT IN ('active','pending') THEN RETURN NEW; END IF;
 IF NEW.reporting_manager_id IS NOT NULL THEN
  SELECT * INTO manager FROM company_memberships
  WHERE id=NEW.reporting_manager_id AND company_id=NEW.company_id;
  IF NEW.employee_scope IS NOT NULL OR manager.employee_scope IS NOT NULL THEN
   IF manager.id IS NULL OR manager.status NOT IN ('active','pending') THEN
    RAISE EXCEPTION 'Reporting manager unavailable' USING ERRCODE='P7001';
   END IF;
   IF manager.role_id<>'owner' AND (manager.employee_scope='branch' OR (NEW.employee_scope='branch' AND manager.branch_id IS NOT NULL))
     AND manager.branch_id IS DISTINCT FROM NEW.branch_id THEN
    RAISE EXCEPTION 'Reporting manager branch mismatch' USING ERRCODE='P7001';
   END IF;
   IF EXISTS(WITH RECURSIVE chain AS (
    SELECT id,reporting_manager_id FROM company_memberships WHERE id=NEW.reporting_manager_id AND company_id=NEW.company_id
    UNION SELECT m.id,m.reporting_manager_id FROM company_memberships m JOIN chain x ON x.reporting_manager_id=m.id WHERE m.company_id=NEW.company_id)
    SELECT 1 FROM chain WHERE id=NEW.id)
   THEN RAISE EXCEPTION 'Reporting cycle' USING ERRCODE='P7001'; END IF;
  END IF;
 END IF;
 IF EXISTS(SELECT 1 FROM company_memberships report WHERE report.company_id=NEW.company_id AND report.reporting_manager_id=NEW.id
  AND report.status IN ('active','pending') AND report.branch_id IS DISTINCT FROM NEW.branch_id
  AND (NEW.employee_scope='branch' OR (report.employee_scope='branch' AND NEW.branch_id IS NOT NULL AND NEW.role_id<>'owner')))
 THEN RAISE EXCEPTION 'Existing report branch mismatch' USING ERRCODE='P7001'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER employee_reporting_guard BEFORE INSERT OR UPDATE OF reporting_manager_id,branch_id,employee_scope,status
 ON company_memberships FOR EACH ROW EXECUTE FUNCTION employee_reporting_guard();
