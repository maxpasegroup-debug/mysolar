import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { spawnSync } from "node:child_process";
import { isolatedApp } from "./helpers/isolated-app.mjs";
import { seedIdentity } from "./helpers/identity.mjs";

test(
  "operator admin:setup uses the verified Business identity",
  { skip: !process.env.TEST_DATABASE_URL },
  async (t) => {
    const app = await isolatedApp(t);
    const { db } = app;
    await app.applyMigrations(db);
    await app.start();
    const email = "setup-operator@example.invalid";
    const password = randomBytes(24).toString("hex") + "A1!";
    const run = (overrides = {}, expected = 1) => {
      const env = {
        ...process.env,
        ADMIN_EMAIL: email,
        ADMIN_PASSWORD: password,
        PRIVATE_DEMO_EMAIL: "",
        ...overrides,
      };
      const result = spawnSync(process.execPath, ["server/admin.js", "setup"], {
        env,
        encoding: "utf8",
        timeout: 15000,
      });
      const output = result.stdout + result.stderr;
      assert.ok(!output.includes(email) && !output.includes(password));
      assert.equal(result.status, expected, output);
      return output;
    };
    const grantCount = async () =>
      (await db.query("SELECT count(*)::int AS n FROM platform_admin_grants"))
        .rows[0].n;

    await t.test(
      "requires both settings, validates password and never creates an identity",
      async () => {
        assert.match(run({ ADMIN_PASSWORD: "" }), /Set ADMIN_EMAIL/);
        assert.match(run({ ADMIN_EMAIL: "" }), /Set ADMIN_EMAIL/);
        assert.match(run({ ADMIN_PASSWORD: "lower1!" }), /uppercase/);
        assert.match(run(), /Register and verify/);
        assert.equal(
          (await db.query("SELECT id FROM users WHERE email=$1", [email]))
            .rowCount,
          0,
        );
      },
    );
    const id = await seedIdentity(db, {
      name: "Setup operator",
      email,
      password,
    });
    const customer = "setup-customer@example.invalid";
    await seedIdentity(db, {
      name: "Setup customer",
      email: customer,
      password,
      accountType: "customer",
    });

    await t.test(
      "rejects unverified, disabled, customer, demo and mismatched accounts",
      async () => {
        assert.match(run(), /Register and verify/);
        await db.query(
          "UPDATE users SET email_verified_at=now() WHERE email IN ($1,$2)",
          [email, customer],
        );
        await db.query("UPDATE users SET status='disabled' WHERE id=$1", [id]);
        assert.match(run(), /Register and verify/);
        await db.query("UPDATE users SET status='active' WHERE id=$1", [id]);
        assert.match(run({ ADMIN_EMAIL: customer }), /Register and verify/);
        assert.match(run({ PRIVATE_DEMO_EMAIL: email }), /Private demo/);
        assert.match(run({ ADMIN_PASSWORD: password + "x" }), /must match/);
        assert.equal(await grantCount(), 0);
      },
    );

    const client = app.client();
    await t.test(
      "grants once, revokes previous sessions and preserves the password",
      async () => {
        const login = await client.request("/auth/login", "POST", {
          email,
          password,
          accountType: "business",
        });
        assert.equal(login.status, 200);
        assert.equal((await client.session()).data.user.id, id);
        const hash = async () =>
          (await db.query("SELECT password_hash FROM users WHERE id=$1", [id]))
            .rows[0].password_hash;
        const before = await hash();
        assert.match(run({ ADMIN_EMAIL: email.toUpperCase() }, 0), /updated/);
        assert.ok(before === (await hash()));
        assert.equal(await grantCount(), 1);
        assert.equal((await client.session()).data.user, null);
      },
    );
    await t.test(
      "normal admin sign-in works and repeat setup keeps sessions and audit history",
      async () => {
        const login = await client.request("/auth/login", "POST", {
          email,
          password,
          purpose: "platform",
        });
        assert.equal(login.status, 200);
        assert.match(run({}, 0), /already exists/);
        assert.ok(
          (await client.session()).data.platformPermissions.includes(
            "platform.companies.read",
          ),
        );
        const audit = await db.query(
          "SELECT metadata FROM audit_events WHERE action='platform.admin_grant' AND target_id=$1",
          [id],
        );
        assert.equal(audit.rowCount, 1);
        assert.ok(audit.rows[0].metadata.operatorEvent);
        assert.ok(!JSON.stringify(audit.rows).includes(password));
      },
    );
  },
);
