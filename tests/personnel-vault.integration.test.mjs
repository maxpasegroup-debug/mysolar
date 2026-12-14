import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { connectedFixture } from './helpers/connected-fixture.mjs';

test(
  'personnel documents use protected membership, storage and sharing',
  {
    skip: !process.env.TEST_DATABASE_URL,
    timeout: 120000
  },
  async (t) => {
    const fixture = await connectedFixture(t, {
      beforeStart() {
        process.env.FILE_SCAN_URL = 'https://scanner.example.invalid/personnel';
        process.env.FILE_SCAN_KEY = 'isolated-test-key';
        process.env.FILE_QUOTA_BYTES = '2097152';
      }
    });
    const { db, a: owner, b: outsider, stranger: employee, customer, companyA: company } = fixture;
    const employeeEmail=employee.user.email;
    const coworker = fixture.client();
    await coworker.register('vault-peer');
    const memberId = randomUUID();
    for (const [id, person, scope] of [
      [memberId, employee, 'tasks'],
      [randomUUID(), coworker, 'company']
    ]) {
      await db.query(
        `INSERT INTO company_memberships(id,company_id,user_id,role_id,employee_scope,employee_permissions)
      VALUES($1,$2,$3,'supervisor',$4,'{workspace.read,employee.files.read,employee.files.manage}')`,
        [id, company, person.user.id, scope]
      );
      await person.request('/companies/select', 'POST', { companyId: company });
      await person.session();
    }
    const base = '/companies/current/team/personnel/',
      docs = base + memberId + '/documents',
      mine = base + 'me/documents';
    let clean = true,
      scans = 0,
      duringScan = async () => {};
    const actualFetch = globalThis.fetch;
    t.mock.method(globalThis, 'fetch', async (url, options) => {
      if (String(url) !== process.env.FILE_SCAN_URL) return actualFetch(url, options);
      scans++;
      await duringScan();
      return Response.json({ clean, sha256: createHash('sha256').update(options.body).digest('hex') });
    });
    const file = {
      operationKey: randomUUID(),
      filename: 'contract.pdf',
      mime: 'application/pdf',
      base64: Buffer.from('%PDF-1.4 test personnel file').toString('base64'),
      sharedWithEmployee: false
    };
    const read = async (client, path) =>
      client.request(
        '/graphql',
        'POST',
        {
          query: 'query EmployeeFiles($path:String!){read(path:$path)}',
          variables: { path }
        },
        { 'X-Company-ID': client.company.id }
      );
    let id;
    await t.test(
      'only the owner can upload, with a valid CSRF token and employee in the active company',
      async () => {
        assert.equal((await owner.request(docs, 'POST', file, { 'X-CSRF-Token': 'invalid' })).status, 403);
        assert.equal((await outsider.request(docs, 'POST', file)).status, 404);
        assert.equal((await coworker.request(docs, 'POST', file)).status, 403);
        assert.equal((await employee.request(mine, 'POST', file)).status, 403);
        assert.equal((await owner.request(docs, 'POST', { ...file, mime: 'image/png' })).status, 400);
        assert.equal(scans, 0);
        clean = false;
        assert.equal((await owner.request(docs, 'POST', file)).status, 422);
        assert.equal((await owner.request(docs)).data.total, 0);
        clean = true;
      }
    );
    await t.test('uploads are encrypted, scanned, idempotent and private by default', async () => {
      const results = await Promise.all([
        owner.request(docs, 'POST', file),
        owner.request(docs, 'POST', file)
      ]);
      assert.deepEqual(
        results.map((r) => r.status).sort(),
        [200, 201],
        JSON.stringify(results.map((r) => r.data))
      );
      id = results[0].data.id;
      assert.equal(id, results[1].data.id);
      const saved = (await db.query('SELECT * FROM managed_files WHERE id=$1', [id])).rows[0];
      assert.equal(saved.personnel_member_id, memberId);
      assert.equal(saved.customer_visible, false);
      assert.notEqual(saved.payload, file.base64);
      const added = (await read(owner, docs)).data.data.read;
      assert.equal(added.total, 1);
      assert.equal(added.items[0].filename, file.filename);
      assert.equal(added.items[0].payload, undefined);
      const self = await read(employee, mine);
      assert.equal(self.status, 200, JSON.stringify(self.data));
      assert.equal(self.data.data.read.total, 0);
      assert.equal((await employee.request(mine + '/' + id + '/download')).status, 404);
      assert.equal((await owner.request(docs, 'POST', { ...file, filename: 'other.pdf' })).status, 409);
    });
    await t.test(
      'only an active subject sees an explicitly shared file and encrypted attachments stay off operational and customer routes',
      async () => {
        assert.equal(
          (await owner.request(docs + '/' + id, 'PATCH', { sharedWithEmployee: true })).status,
          200
        );
        assert.equal((await read(employee, mine)).data.data.read.items[0].id, id);
        const download = await employee.request(mine + '/' + id + '/download');
        assert.equal(download.status, 200, JSON.stringify(download.data));
        assert.equal(download.data, Buffer.from(file.base64, 'base64').toString());
        assert.match(download.headers.get('cache-control'), /no-store/);
        assert.match(download.headers.get('content-disposition'), /^attachment;/);
        assert.equal((await coworker.request(mine + '/' + id + '/download')).status, 404);
        assert.equal((await coworker.request(docs + '/' + id + '/download')).status, 404);
        assert.equal((await outsider.request(docs + '/' + id + '/download')).status, 404);
        assert.equal((await customer.request('/customer/files/' + id)).status, 404);
        assert.equal((await owner.request('/companies/current/files/' + id)).status, 404);
        assert.equal(
          (await owner.request('/companies/current/files/' + id, 'DELETE', { confirm: true })).status,
          404
        );
        await db.query("UPDATE company_memberships SET status='suspended' WHERE id=$1", [memberId]);
        const revoked = await employee.request(mine + '/' + id + '/download');
        assert.ok([401, 403, 409].includes(revoked.status), String(revoked.status));
        await db.query("UPDATE company_memberships SET status='active' WHERE id=$1", [memberId]);
        await employee.session();
        assert.equal((await employee.request('/auth/login','POST',{email:employeeEmail,password:'Integration-only password 123!',accountType:'business'})).status,200);
        await employee.session();
        await employee.request('/companies/select', 'POST', { companyId: company });
        await employee.session();
        assert.equal(
          (await owner.request(docs + '/' + id, 'PATCH', { sharedWithEmployee: false })).status,
          200
        );
        assert.equal((await employee.request(mine + '/' + id + '/download')).status, 404);
      }
    );
    await t.test(
      'quota checks include personnel files and the upload parser accepts a full 2 MB file',
      async () => {
        const bytes = Buffer.alloc(2097152, 65);
        bytes.write('%PDF-1.4 ');
        const large = { ...file, operationKey: randomUUID(), base64: bytes.toString('base64') };
        const result = await owner.request(docs, 'POST', large);
        assert.equal(result.status, 409, JSON.stringify(result.data));
        assert.equal(result.data.error.code, 'STORAGE_LIMIT');
        assert.equal((await owner.request(docs + '/' + id, 'DELETE', { confirm: false })).status, 400);
        assert.equal((await owner.request(docs + '/' + id, 'DELETE', { confirm: true })).status, 200);
        const erased = (
          await db.query('SELECT deleted_at,payload,employee_visible FROM managed_files WHERE id=$1', [id])
        ).rows[0];
        assert.ok(erased.deleted_at);
        assert.equal(erased.payload, null);
        assert.equal(erased.employee_visible, false);
        assert.equal((await owner.request(docs, 'POST', file)).status, 409);
        assert.equal((await owner.request(docs, 'POST', large)).status, 201);
        const events = (
          await db.query(
            `SELECT action,metadata FROM audit_events
      WHERE company_id=$1 AND target_id=$2 AND metadata->>'documentId'=$3`,
            [company, memberId, id]
          )
        ).rows;
        assert.deepEqual(
          events.map((e) => e.action).sort(),
          ['accessed', 'uploaded', 'shared', 'unshared', 'deleted']
            .map((action) => 'team.personnel_document.' + action)
            .sort()
        );
        assert.ok(events.every((e) => Object.keys(e.metadata).length === 1));
      }
    );
    await t.test('tenant context and owner authorization are rechecked after scanning', async () => {
      duringScan = async () =>
        db.query(
          'DELETE FROM sessions WHERE user_id=$1',
          [owner.user.id]
        );
      const stopped = await owner.request(docs, 'POST', { ...file, operationKey: randomUUID() });
      assert.equal(stopped.status, 401, JSON.stringify(stopped.data));
      assert.equal(
        (
          await db.query(
            'SELECT count(*)::int AS n FROM managed_files WHERE personnel_member_id=$1 AND deleted_at IS NULL',
            [memberId]
          )
        ).rows[0].n,
        1
      );
    });
  }
);
