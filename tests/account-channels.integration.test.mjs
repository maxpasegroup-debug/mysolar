import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import nodemailer from "nodemailer";
import { isolatedApp } from "./helpers/isolated-app.mjs";

test(
  "customer and business identities use distinct recovery mail without sharing access or reset state",
  { skip: !process.env.TEST_DATABASE_URL, timeout: 120000 },
  async (t) => {
    const env = await isolatedApp(t),
      { db } = env;
    await env.applyMigrations(db);
    const messages = [];
    process.env.AUTH_PIN_PEPPER = randomBytes(32).toString("hex");
    process.env.SMTP_HOST = "127.0.0.1";
    process.env.SMTP_USER = "test";
    process.env.SMTP_PASSWORD = "fictional";
    process.env.MAIL_FROM = "test@example.invalid";
    t.mock.method(nodemailer, "createTransport", () => ({
      async sendMail(message) {
        messages.push(message);
        return { accepted: [message.to] };
      },
    }));
    await env.start();
    const { mailTick } = await import("../server/mail-queue.js"),
      ok = (r, s = 200) => {
        assert.equal(r.status, s, JSON.stringify(r.data));
        return r.data;
      };
    const businessAddress = "business-recovery@example.invalid",
      address = "customer-recovery@example.invalid",
      customer = env.client(),
      business = env.client();
    await customer.session();
    await business.session();
    const c = ok(
        await customer.request("/auth/register", "POST", {
          name: "[TEST] Buyer",
          email: address,
          password: "Buyer signup password 1!",
          accountType: "customer",
        }),
        202,
      ),
      b = ok(
        await business.request("/auth/register", "POST", {
          name: "[TEST] Owner",
          email: businessAddress,
          password: "Owner signup password 1!",
          companyName: "Example Co",
          accountType: "business",
        }),
        202,
      );
    async function code(challenge) {
      const job = (
        await db.query("SELECT id FROM mail_jobs WHERE reference_hash=$1", [
          challenge,
        ])
      ).rows[0];
      assert.ok(job);
      for (let n = 0; n < 20; n++) {
        await mailTick();
        const message = messages.find(
          (m) => m.messageId === "<" + job.id + "@mysolar.solutions>",
        );
        if (message) return message.text.match(/code is (\d{6})/)[1];
      }
      throw Error("Fictional OTP delivery not recorded");
    }
    let customerId, businessId;
    await t.test(
      "both email proofs coexist and create different purpose-bound accounts",
      async () => {
        const cc = await code(c.challenge),
          bc = await code(b.challenge);
        ok(
          await customer.request("/auth/register/confirm", "POST", {
            challenge: c.challenge,
            otp: cc,
          }),
          201,
        );
        ok(
          await business.request("/auth/register/confirm", "POST", {
            challenge: b.challenge,
            otp: bc,
          }),
          201,
        );
        await customer.session();
        await business.session();
        customerId = customer.user.id;
        businessId = business.user.id;
        assert.notEqual(customerId, businessId);
        assert.equal(customer.user.accountType, "customer");
        assert.equal(business.user.accountType, "business");
        assert.notEqual(customer.user.email, business.user.email);
        assert.equal(
          (
            await db.query(
              "SELECT count(*)::int AS n FROM users WHERE email=ANY($1::text[])",
              [[address, businessAddress]],
            )
          ).rows[0].n,
          2,
        );
        assert.deepEqual(
          (await business.session()).data.customerPermissions,
          [],
        );
      },
    );
    await t.test(
      "customer cannot create or join a company, and business cannot open customer data",
      async () => {
        assert.equal(
          ok(await business.request("/auth/setup-draft")).draft.fields.name,
          "Example Co",
        );
        const company = {
          name: "[TEST] Separate business",
          city: "[TEST] City",
          email: "company@example.invalid",
          phone: "",
        };
        assert.equal(
          (await customer.request("/companies", "POST", company)).status,
          403,
        );
        ok(await business.request("/companies", "POST", company), 201);
        await business.session();
        assert.equal(
          (await business.request("/customer/experience/overview")).status,
          404,
        );
        assert.equal(
          (
            await customer.request("/companies/select", "POST", {
              companyId: business.company.id,
            })
          ).status,
          403,
        );
        await assert.rejects(
          db.query(
            "INSERT INTO company_memberships(id,company_id,user_id,role_id) VALUES(gen_random_uuid(),$1,$2,'sales')",
            [business.company.id, customerId],
          ),
          { code: "23514" },
        );
        await assert.rejects(
          db.query("UPDATE users SET account_type='business' WHERE id=$1", [
            customerId,
          ]),
          { code: "23514" },
        );
      },
    );
    await t.test(
      "reset codes and session revocation are isolated with independent mailboxes",
      async () => {
        const one = env.client(),
          two = env.client();
        await one.session();
        await two.session();
        const r1 = ok(
            await one.request("/auth/password-reset/request", "POST", {
              email: address,
              accountType: "customer",
            }),
            202,
          ),
          r2 = ok(
            await two.request("/auth/password-reset/request", "POST", {
              email: businessAddress,
              accountType: "business",
            }),
            202,
          ),
          otp1 = await code(r1.challenge),
          otp2 = await code(r2.challenge);
        assert.equal(
          (
            await db.query(
              "SELECT count(*)::int AS n FROM password_reset_challenges WHERE id=ANY($1::uuid[]) AND used_at IS NULL",
              [[r1.challenge, r2.challenge]],
            )
          ).rows[0].n,
          2,
        );
        assert.equal(
          (
            await one.request("/auth/password-reset/confirm", "POST", {
              challenge: r2.challenge,
              otp: otp2,
              password: "New buyer password 1!",
            })
          ).status,
          400,
        );
        ok(
          await one.request("/auth/password-reset/confirm", "POST", {
            challenge: r1.challenge,
            otp: otp1,
            password: "New buyer password 1!",
          }),
        );
        assert.equal((await customer.session()).data.user, null);
        assert.equal((await business.session()).data.user.id, businessId);
        assert.equal(
          (
            await db.query(
              "SELECT used_at FROM password_reset_challenges WHERE id=$1",
              [r2.challenge],
            )
          ).rows[0].used_at,
          null,
        );
        ok(
          await two.request("/auth/password-reset/confirm", "POST", {
            challenge: r2.challenge,
            otp: otp2,
            password: "New owner password 1!",
          }),
        );
        const signIn = env.client();
        await signIn.session();
        ok(
          await signIn.request("/auth/login", "POST", {
            email: businessAddress,
            accountType: "business",
            password: "New owner password 1!",
          }),
        );
        assert.equal(
          (await signIn.session()).data.user.accountType,
          "business",
        );
      },
    );
    await t.test(
      "email/password fallback rejects wrong credentials and malformed account purposes",
      async () => {
        const guest = env.client();
        await guest.session();
        assert.equal(
          (
            await guest.request("/auth/login", "POST", {
              email: address,
              password: "Incorrect password 123!",
            })
          ).status,
          401,
        );
        assert.equal(
          (
            await guest.request("/auth/register", "POST", {
              name: "[TEST]",
              email: "new-role@example.invalid",
              password: "Example signup password 1!",
              accountType: "owner",
            })
          ).status,
          400,
        );
      },
    );
  },
);
