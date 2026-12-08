-- Personnel files use the same encrypted storage and company allowance as business files.
ALTER TABLE managed_files
 DROP CONSTRAINT managed_files_record_kind_check,
 ADD CONSTRAINT managed_files_record_kind_check CHECK(record_kind IN ('orders','projects','invoices','service','funding','personnel')),
 ADD COLUMN personnel_member_id uuid,
 ADD COLUMN personnel_upload_key uuid,
 ADD COLUMN employee_visible boolean NOT NULL DEFAULT false,
 ADD CONSTRAINT managed_files_personnel_membership FOREIGN KEY(personnel_member_id,company_id)
   REFERENCES company_memberships(id,company_id),
 ADD CONSTRAINT managed_files_personnel_context CHECK(
   (record_kind='personnel' AND personnel_member_id IS NOT NULL AND personnel_member_id=record_id
    AND personnel_upload_key IS NOT NULL AND NOT customer_visible)
   OR (record_kind<>'personnel' AND personnel_member_id IS NULL AND personnel_upload_key IS NULL AND NOT employee_visible)
 );
CREATE UNIQUE INDEX managed_files_personnel_upload_key ON managed_files(company_id,personnel_upload_key)
 WHERE personnel_upload_key IS NOT NULL;
