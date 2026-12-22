import test from "node:test";
import assert from "node:assert/strict";
import nodemailer from "nodemailer";
import { mockSignupMail } from "./helpers/identity.mjs";
import { isolatedApp } from "./helpers/isolated-app.mjs";
import {
  freePort,
  waitFor,
  workspaceBrowser,
} from "./helpers/workspace-browser.mjs";

test(
  "account dialogs dismiss from direct links and every password reset step",
  {
    skip: !process.env.TEST_DATABASE_URL || process.env.SIGNUP_BROWSER !== "1",
    timeout: 90000,
  },
  async (t) => {
    const webPort = await freePort();
    const app = await isolatedApp(t, { origin: "http://127.0.0.1:" + webPort });
    await app.applyMigrations(app.db);
    mockSignupMail(t, nodemailer);
    const { go, click, js, wd, type, find } = await workspaceBrowser(t, {
      webPort,
      api: await app.start(),
      artifactDirectory: ".verification/signin-overlay",
    });
    const close = "#signin-dialog[open] [data-signin-close]";
    async function dismissed() {
      await waitFor(
        () =>
          js(`return location.pathname==='/' && !location.hash &&
      !document.querySelector('#signin-dialog') && !document.body.classList.contains('auth-modal-open')
      && !!document.querySelector('.lp-page')`),
        "return to home",
        4000,
      );
    }
    for (const path of [
      "/distributor/login",
      "/customer/login",
      "/workspace/recover",
      "/workspace/reset-password",
    ]) {
      await t.test("close " + path, async () => {
        await go(path);
        await click(close);
        await dismissed();
      });
    }
    await t.test(
      "close business sign-in opened from the public header",
      async () => {
        await go("/");
        await click("#ph-trigger-login");
        await click('.ph-login-dropdown [href="#/distributor/login"]');
        await click(close);
        await dismissed();
      },
    );
    await t.test(
      "dismiss the account type drawer and return to its opener",
      async () => {
        await go("/");
        await click("[data-ph-start]");
        await waitFor(
          () =>
            js(
              "return document.querySelector('#ph-journey[open]')?.getAnimations().length===0",
            ),
          "account type drawer open",
        );
        await click("#ph-journey[open] .ph-close");
        await waitFor(
          () =>
            js(`return !document.querySelector('#ph-journey[open]') &&
      !document.body.classList.contains('ph-journey-lock') && document.activeElement.matches('[data-ph-start]')`),
          "close account type drawer",
        );
      },
    );
    await t.test("keyboard activation closes customer sign-in", async () => {
      await go("/customer/login");
      await find(close);
      await js("document.querySelector(arguments[0]).focus()", close);
      await wd("POST", "/actions", {
        actions: [
          {
            type: "key",
            id: "keyboard",
            actions: [
              { type: "keyDown", value: "\uE007" },
              { type: "keyUp", value: "\uE007" },
            ],
          },
        ],
      });
      await dismissed();
    });
    const cdp = (cmd, params) =>
      wd("POST", "/goog/cdp/execute", { cmd, params });
    await cdp("Emulation.setDeviceMetricsOverride", {
      width: 390,
      height: 844,
      deviceScaleFactor: 1,
      mobile: true,
    });
    await cdp("Emulation.setTouchEmulationEnabled", { enabled: true });
    async function tapClose() {
      await find(close);
      const point = await js(
        `
      const b=document.querySelector(arguments[0]).getBoundingClientRect();
      return {x:b.left+b.width/2,y:b.top+b.height/2};
    `,
        close,
      );
      await cdp("Input.dispatchTouchEvent", {
        type: "touchStart",
        touchPoints: [point],
      });
      await cdp("Input.dispatchTouchEvent", {
        type: "touchEnd",
        touchPoints: [],
      });
      await dismissed();
    }
    await t.test("tap close on mobile sign-in", async () => {
      await go("/distributor/login");
      await tapClose();
    });
    await t.test(
      "close the reset code screen with the submit button disabled",
      async () => {
        await go("/distributor/login");
        await click('#signin-dialog a[href^="#/recover"]');
        await type(
          "#account-password-code-request [name=email]",
          "unregistered@example.invalid",
        );
        await click("#account-password-code-request button[type=submit]");
        await find(
          "#account-password-code-confirm button[type=submit]:disabled",
        );
        await tapClose();
        await js("window.Account.navigate('/recover')");
        await find("#account-password-code-request");
        assert.equal(
          await js(
            "return document.querySelector('#account-feedback').textContent.trim()",
          ),
          "",
        );
        await wd("POST", "/actions", {
          actions: [
            {
              type: "key",
              id: "keyboard",
              actions: [
                { type: "keyDown", value: "\uE00C" },
                { type: "keyUp", value: "\uE00C" },
              ],
            },
          ],
        });
        await dismissed();
      },
    );
  },
);
