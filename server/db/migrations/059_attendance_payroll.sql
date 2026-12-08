INSERT INTO permissions(id,scope) VALUES
 ('hr.attendance.manage','company'), ('hr.payroll.prepare','company');
INSERT INTO role_permissions(role_id,permission_id) VALUES
 ('owner','hr.attendance.manage'), ('owner','hr.payroll.prepare');

CREATE TABLE employee_attendance_revisions (
 id uuid NOT NULL,
 revision integer NOT NULL CHECK(revision > 0),
 company_id uuid NOT NULL,
 employee_id uuid NOT NULL,
 work_date date NOT NULL,
 status text NOT NULL CHECK(status IN ('present','half_day','absent','leave')),
 worked_minutes integer NOT NULL CHECK(worked_minutes BETWEEN 0 AND 1440),
 note text NOT NULL DEFAULT '' CHECK(length(note)<=500),
 recorded_by uuid NOT NULL REFERENCES users(id),
 recorded_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(id,revision),
 UNIQUE(company_id,employee_id,work_date,revision),
 FOREIGN KEY(employee_id,company_id) REFERENCES company_memberships(id,company_id),
 CHECK(status IN ('present','half_day') OR worked_minutes=0)
);

CREATE TABLE employee_payroll_revisions (
 id uuid NOT NULL,
 revision integer NOT NULL CHECK(revision > 0),
 company_id uuid NOT NULL,
 employee_id uuid NOT NULL,
 period date NOT NULL CHECK(extract(day FROM period)=1),
 status text NOT NULL CHECK(status IN ('draft','final')),
 items jsonb NOT NULL CHECK(jsonb_typeof(items)='array' AND jsonb_array_length(items) BETWEEN 1 AND 40),
 earnings_paise bigint NOT NULL CHECK(earnings_paise>0),
 deductions_paise bigint NOT NULL CHECK(deductions_paise BETWEEN 0 AND earnings_paise),
 note text NOT NULL DEFAULT '' CHECK(length(note)<=500),
 recorded_by uuid NOT NULL REFERENCES users(id),
 recorded_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(id,revision),
 UNIQUE(company_id,employee_id,period,revision),
 FOREIGN KEY(employee_id,company_id) REFERENCES company_memberships(id,company_id)
);
CREATE UNIQUE INDEX employee_payroll_final ON employee_payroll_revisions(company_id,employee_id,period)
 WHERE status='final';

CREATE FUNCTION protect_workforce_revision() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 RAISE EXCEPTION 'Recorded workforce revisions are immutable';
END; $$;
CREATE TRIGGER attendance_revision_immutable BEFORE UPDATE OR DELETE ON employee_attendance_revisions
 FOR EACH ROW EXECUTE FUNCTION protect_workforce_revision();
CREATE TRIGGER payroll_revision_immutable BEFORE UPDATE OR DELETE ON employee_payroll_revisions
 FOR EACH ROW EXECUTE FUNCTION protect_workforce_revision();
