import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { seedIdentity } from "./helpers/identity.mjs";
import { isolatedApp } from "./helpers/isolated-app.mjs";
import {
  freePort,
  waitFor,
  workspaceBrowser,
} from "./helpers/workspace-browser.mjs";

test(
  "admin sign-in and old recovery bookmarks show sign-in only",
  {
    skip:
      !process.env.TEST_DATABASE_URL || process.env.ADMIN_LOGIN_BROWSER !== "1",
    timeout: 60000,
  },
  async (t) => {
    const webPort = await freePort();
    const app = await isolatedApp(t, { origin: "http://127.0.0.1:" + webPort });
    await app.applyMigrations(app.db);
    const { go, js, wd, shot, type, click, press } = await workspaceBrowser(t, {
      webPort,
      api: await app.start(),
      artifactDirectory: ".verification/admin-entrance",
    });
    for (const [url, width] of [
      ["/admin/login", 1440],
      ["/admin/recover", 390],
    ]) {
      await wd("POST", "/goog/cdp/execute", {
        cmd: "Emulation.setDeviceMetricsOverride",
        params: {
          width,
          height: 870,
          deviceScaleFactor: 1,
          mobile: width < 768,
        },
      });
      await go(url);
      await waitFor(
        () =>
          js(
            'return location.pathname==="/admin/login" && !!document.querySelector(".admin-login #account-login[data-business-email-form]")',
          ),
        "admin login",
      );
      await wd("POST", "/refresh", {});
      await waitFor(
        () =>
          js(
            'return !!document.querySelector(".admin-login .business-signin-submit")',
          ),
        "reloaded admin login",
      );
      assert.equal(
        await js(
          'const main=document.querySelector("#main"); main.focus(); return getComputedStyle(main).outlineStyle;',
        ),
        "none",
      );
      assert.equal(
        await js(
          'return document.querySelector("#account-login [name=purpose]").value',
        ),
        "platform",
      );
      assert.equal(
        await js(
          'return !!document.querySelector("main a[href*=recover],main [id^=account-password-code]")',
        ),
        false,
      );
      assert.doesNotMatch(
        await js('return document.querySelector("main").innerText'),
        /forgot password|reset password|password recovery/i,
      );
      await shot("login-" + width);
    }
    await t.test(
      "admin can correct a suspected email typo or submit the original address",
      async () => {
        const form = "#account-login";
        const email = form + " [name=email]";
        const password = form + " [name=password]";
        const submit = form + " button[type=submit]";
        const localPart = "Test.Operator+review";
        const asEntered = localPart + "@gamail.com";
        const fixturePassword = "Browser fixture 46!";
        await js(`
      const originalFetch = window.fetch;
      window.loginAddresses = [];
      window.fetch = function(url, init) {
        if (new URL(url, location.href).pathname === '/api/auth/login' && init?.method === 'POST') {
          window.loginAddresses.push(JSON.parse(init.body).email);
        }
        return originalFetch.apply(this, arguments);
      };
    `);
        const hintShown = () =>
          js(
            'return [...document.querySelectorAll("#account-login button")].some(b => b.textContent.trim() === "Use gmail.com")',
          );
        await type(email, asEntered);
        await type(password, fixturePassword);
        await click(submit);
        assert.ok(await hintShown());
        assert.deepEqual(await js("return window.loginAddresses"), []);
        await press("Use gmail.com", form + " ");
        assert.equal(
          await js("return document.querySelector(arguments[0]).value", email),
          localPart + "@gmail.com",
        );
        assert.equal(
          await js(
            "return document.querySelector(arguments[0]).value === arguments[1]",
            password,
            fixturePassword,
          ),
          true,
        );
        assert.equal(await hintShown(), false);

        // Replace the email through keyboard events so React sees each edit.
        await type(email, "\uE009a\uE000" + asEntered);
        assert.ok(await hintShown());
        await type(email, ".test");
        assert.equal(await hintShown(), false);
        await type(email, "\uE009a\uE000" + asEntered);
        await press("Keep gamail.com", form + " ");
        assert.equal(await hintShown(), false);
        assert.deepEqual(await js("return window.loginAddresses"), []);
        await click(submit);
        await waitFor(
          () => js("return window.loginAddresses.length > 0"),
          "login using the entered domain",
        );
        assert.deepEqual(await js("return window.loginAddresses"), [asEntered]);
        await waitFor(
          () => js('return document.querySelector("#account-feedback").textContent.includes("platform administrator access")'),
          "generic administrator sign-in guidance",
        );
      },
    );
    for (const role of ["customer", "distributor"]) {
      await go("/" + role + "/login");
      await waitFor(
        () =>
          js('return !!document.querySelector(".auth-login a[href*=recover]")'),
        role + " password recovery",
      );
    }
    await t.test("an authorised operator can sign in through the admin form", async () => {
      const email = "browser-operator@example.invalid";
      const password = randomBytes(20).toString("hex") + "A1!";
      const id = await seedIdentity(app.db, { name: "Test operator", email, password });
      await app.db.query("UPDATE users SET email_verified_at=now() WHERE id=$1", [id]);
      await app.db.query(
        "INSERT INTO platform_admin_grants(user_id,reason) VALUES ($1,'[TEST] isolated admin form')",
        [id],
      );
      await go("/admin/login");
      await type("#account-login [name=email]", email);
      await type("#account-login [name=password]", password);
      await click("#account-login button[type=submit]");
      await waitFor(
        () => js('return location.pathname.startsWith("/platform") && !document.querySelector("#account-login")'),
        "administrator workspace",
      );
    });
  },
);
