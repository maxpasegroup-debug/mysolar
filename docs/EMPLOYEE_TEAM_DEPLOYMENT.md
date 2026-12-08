# Team Management deployment and rollback

## Release order

1. Use a staging copy and the same PostgreSQL major version and client/server artifacts intended for release. Run the disposable checks in the handover. Have the database operator verify a recoverable backup and a restore rehearsal before scheduling the change.
2. Review migrations `058_employee_directory.sql`, `059_attendance_payroll.sql` and `060_personnel_vault.sql` in `server/db/migrations`, and verify the ledger through 057. Preserve checksums for applied migrations. Adding an identity column to existing memberships, building indexes and validating constraints can lock or rewrite the membership table. Measure duration on staging with representative data.
3. Schedule a maintenance window for the API and workers. With the deployment environment explicitly pointed at the intended database, an authorized operator runs `npm run db:migrate` from the repository root. The runner uses an advisory lock and applies each new migration transactionally. Running the same release again verifies the applied checksum and skips it.
4. Deploy the matching server and client together. The API reads the new membership and file metadata on authenticated requests. Keep older API instances out of rotation. The client uses its existing server-only `SERVER_URL`, session cookie and CSRF bootstrap.
5. Use the existing invitation delivery configuration. Private-link invitations require a registered, verified business identity with the exact invited email. Automatic invitation and sign-up emails require the existing configured mail transport, encryption key and running mail worker. Set the existing SMTP credentials or `RESEND_API_KEY` and an approved `MAIL_FROM` on the API and mail worker. Verify inbox delivery with an approved staging recipient.
6. Smoke-test with authorized staging identities before opening access. Verify an owner can open Home and Team Management, the catalogue contains 12 departments and 76 designations, and no company departments or employees appeared just by applying the migration. Verify a staff member can open assigned work and receives an access denial for owner-only team administration. Configure `FILE_SCAN_URL` and `FILE_SCAN_KEY` with the existing encryption key on the API for vault uploads. Record attendance, finalize a test payroll statement and share a scanned test file. Confirm the employee sees only their own authorized records.

## Data and commercial behavior

Migration 058 adds organizational metadata to existing memberships. It creates global templates without allocating positions, enabling departments, changing ownership, publishing storefronts or modifying coverage. Existing commercial team limits, subscription features and invitation limits still apply. New managed employees receive only the permissions the owner reviews and grants. Existing employees retain their established access until explicitly reconfigured.

Migration 059 creates append-only attendance and payroll revisions. Migration 060 adds a tenant-bound personnel context to encrypted files. Reapplying the migration runner preserves existing records.

## Rollback

- If a migration statement fails, the migration transaction rolls back. Inspect the failure, check the migration ledger and correct staging before retrying.
- If the application release fails after migration, remove it from traffic or keep the site in maintenance while fixing forward. Preserve all employee, invitation, audit, attendance, payroll, operational and encrypted personnel records. Retain the encryption key and scanner configuration during a rollback. A compatible client rollback with the new server can temporarily hide the new interface.
- A pre-058 API uses older staff-role rules and does not understand reserved memberships or managed permission restrictions. Keep that binary out of service against a database that contains managed employees. To restore the older stack, rehearse the recovery on an isolated copy and obtain explicit approval for the point-in-time recovery and reconciliation of intervening transactions. There is no destructive down migration.
