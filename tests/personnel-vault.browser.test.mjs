import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { isolatedApp } from './helpers/isolated-app.mjs';
import { freePort, waitFor, workspaceBrowser } from './helpers/workspace-browser.mjs';

test(
  'personnel documents through the production Next client',
  {
    skip: !process.env.TEST_DATABASE_URL || process.env.TEAM_BROWSER !== '1',
    timeout: 120000
  },
  async (t) => {
    const webPort = await freePort();
    const app = await isolatedApp(t, {
      existingCompanyPolicy: true,
      origin: 'http://127.0.0.1:' + webPort
    });
    await app.applyMigrations(app.db);
    process.env.FILE_SCAN_URL = 'https://scanner.example.invalid/vault-browser';
    process.env.FILE_SCAN_KEY = 'isolated-browser-test';
    const savedFetch = globalThis.fetch;
    t.mock.method(globalThis, 'fetch', async (url, options) => {
      if (String(url) !== process.env.FILE_SCAN_URL) return savedFetch(url, options);
      return Response.json({
        clean: true,
        sha256: createHash('sha256').update(options.body).digest('hex')
      });
    });
    const api = await app.start();
    const owner = app.client(),
      employee = app.client();
    await owner.register('vault-browser-owner');
    const company = await owner.createCompany('vault-browser-co');
    await employee.register('vault-browser-employee');
    const membership = randomUUID(),
      name = 'Vault Browser Employee';
    await app.db.query(
      `INSERT INTO company_memberships(id,company_id,user_id,role_id,employee_scope,employee_name,employee_permissions)
    VALUES($1,$2,$3,'sales','tasks',$4,'{workspace.read,tasks.own}')`,
      [membership, company, employee.user.id, name]
    );
    await employee.request('/companies/select', 'POST', { companyId: company });
    await employee.session();
    const { as, go, click, type, press, wd, js, shot } = await workspaceBrowser(t, {
      api,
      webPort,
      artifactDirectory: '.verification/employee-team'
    });
    const temp = await mkdtemp(join(tmpdir(), 'mysolar-vault-browser-'));
    t.after(() => rm(temp, { recursive: true, force: true }));
    const filename = 'synthetic-contract.pdf',
      bytes = Buffer.from('%PDF-1.4 Synthetic browser fixture only.');
    // Select a locally generated PDF. Chrome downloads into a different directory.
    const inputDir = join(temp, 'fixture');
    await mkdir(inputDir);
    await writeFile(join(inputDir, filename), bytes);
    await wd('POST', '/goog/cdp/execute', {
      cmd: 'Browser.setDownloadBehavior',
      params: { behavior: 'allow', downloadPath: temp }
    });
    async function textAppears(text) {
      await waitFor(
        () => js('return document.querySelector("main")?.innerText.includes(arguments[0])', text),
        text
      );
    }
    async function employeeProfile() {
      await as(owner);
      await go('/distributor/team?view=employees');
      await click('button[aria-label="View profile for ' + name + '"]');
      await press('Personnel documents', 'nav[aria-label="Employee profile sections"] ');
    }
    async function selfService() {
      await as(employee);
      await go('/distributor/employment?view=documents');
    }
    await t.test('owner uploads from the employee directory and confirms sharing', async () => {
      await employeeProfile();
      await type('input[aria-label="Personnel file"]', join(inputDir, filename));
      await press('Upload document');
      await textAppears('Owner only');
      await press('Share');
      await press('Confirm', '[role="dialog"] ');
      await textAppears('Document shared with employee.');
      await textAppears(filename);
      await shot('personnel-vault-owner-desktop');
    });
    await t.test('employee downloads the shared bytes from My employment on mobile', async () => {
      await wd('POST', '/goog/cdp/execute', {
        cmd: 'Emulation.setDeviceMetricsOverride',
        params: { width: 390, height: 844, deviceScaleFactor: 1, mobile: true }
      });
      await selfService();
      await textAppears(filename);
      assert.equal(
        await js('return document.querySelectorAll(\'input[aria-label="Personnel file"]\').length'),
        0
      );
      assert.ok(await js('return document.documentElement.scrollWidth<=window.innerWidth'));
      await click('a[aria-label="Download ' + filename + '"]');
      await waitFor(
        async () => bytes.equals(await readFile(join(temp, filename))),
        'completed personnel download'
      );
      await shot('personnel-vault-employee-mobile');
    });
    await t.test(
      'revocation removes the attachment after refresh and deletion requires owner confirmation',
      async () => {
        await wd('POST', '/goog/cdp/execute', { cmd: 'Emulation.clearDeviceMetricsOverride', params: {} });
        await employeeProfile();
        await press('Revoke sharing');
        await press('Confirm', '[role="dialog"] ');
        await textAppears('Owner only');
        await selfService();
        await textAppears('No personnel documents shared with you.');
        await employeeProfile();
        await press('Delete');
        await press('Cancel', '[role="dialog"] ');
        await textAppears(filename);
        await press('Delete');
        await press('Confirm', '[role="dialog"] ');
        await textAppears('No personnel documents uploaded.');
        const stored = await app.db.query(
          'SELECT deleted_at,payload FROM managed_files WHERE personnel_member_id=$1',
          [membership]
        );
        assert.equal(stored.rows.length, 1);
        assert.ok(stored.rows[0].deleted_at);
        assert.equal(stored.rows[0].payload, null);
      }
    );
  }
);
