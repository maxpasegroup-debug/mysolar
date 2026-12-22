import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";
import { mkdir, writeFile } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";

export async function freePort() {
  const server = createServer();
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const { port } = server.address();
  await new Promise((resolve) => server.close(resolve));
  return port;
}
export async function waitFor(fn, label, timeout = 15000) {
  const end = Date.now() + timeout;
  let reason;
  do {
    try {
      const result = await fn();
      if (result) return result;
    } catch (error) {
      reason = error;
    }
    await delay(100);
  } while (Date.now() < end);
  throw new Error(
    "Timed out waiting for " +
      label +
      (reason ? " (" + reason.message + ")" : ""),
  );
}

export async function workspaceBrowser(t, { api, webPort, artifactDirectory }) {
  const origin = "http://127.0.0.1:" + webPort;
  const children = [];
  let endSession;
  function start(cmd, args, options = {}) {
    const child = spawn(cmd, args, { stdio: "ignore", ...options });
    children.push(child);
    return child;
  }
  t.after(async () => {
    // Close the browser before its driver exits, including on a failed test.
    if (endSession) await endSession().catch(() => {});
    for (const child of children.reverse())
      if (child.exitCode === null && child.signalCode === null) {
        const closed = once(child, "exit");
        child.kill();
        await closed;
      }
  });
  start(
    process.execPath,
    [
      "../node_modules/next/dist/bin/next",
      "start",
      "-H",
      "127.0.0.1",
      "-p",
      String(webPort),
    ],
    {
      cwd: "client",
      env: {
        ...process.env,
        NODE_ENV: "production",
        SERVER_URL: api,
        NEXT_TELEMETRY_DISABLED: "1",
      },
    },
  );
  await waitFor(
    async () => (await fetch(origin + "/api/auth/session")).ok,
    "local Next server",
  );
  const driver = "http://127.0.0.1:" + (await freePort());
  start(process.env.CHROMEDRIVER || "chromedriver", [
    "--port=" + new URL(driver).port,
    "--allowed-ips=127.0.0.1",
  ]);
  await waitFor(async () => (await fetch(driver + "/status")).ok, "WebDriver");
  let prefix = "";
  async function wd(method, path, body) {
    const res = await fetch(driver + prefix + path, {
      method,
      headers: { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const { value } = await res.json();
    if (!res.ok) throw new Error(value.message.split("\n")[0]);
    return value;
  }
  const chrome = await wd("POST", "/session", {
    capabilities: {
      alwaysMatch: {
        browserName: "chrome",
        "goog:chromeOptions": {
          args: [
            "--headless=new",
            "--disable-gpu",
            "--disable-dev-shm-usage",
            "--window-size=1440,960",
          ],
          ...(process.env.BROWSER_EXECUTABLE
            ? { binary: process.env.BROWSER_EXECUTABLE }
            : {}),
        },
      },
    },
  });
  prefix = "/session/" + chrome.sessionId;
  endSession = () => wd("DELETE", "");
  const js = (script, ...args) => wd("POST", "/execute/sync", { script, args });
  const elemKey = "element-6066-11e4-a52e-4f735466cecf";
  async function find(selector) {
    return (
      await waitFor(
        () =>
          wd("POST", "/element", { using: "css selector", value: selector }),
        selector,
      )
    )[elemKey];
  }
  async function click(selector) {
    const id = await find(selector);
    // Match press() so WebDriver clicks after smooth dashboard scrolling has settled.
    await js(
      'arguments[0].scrollIntoView({block:"center",behavior:"instant"})',
      { [elemKey]: id },
    );
    await wd("POST", "/element/" + id + "/click", {});
  }
  const type = async (selector, text) =>
    wd("POST", "/element/" + (await find(selector)) + "/value", { text });
  async function press(label, scope = "") {
    const el = await waitFor(
      () =>
        js(
          'return [...document.querySelectorAll(arguments[0]+"button")].find(b=>b.textContent.trim().toLowerCase()===arguments[1].toLowerCase() && b.getClientRects().length)',
          scope,
          label,
        ),
      label,
    );
    await js(
      'arguments[0].scrollIntoView({block:"center",behavior:"instant"})',
      el,
    );
    await wd("POST", "/element/" + el[elemKey] + "/click", {});
  }
  async function option(label) {
    const el = await waitFor(
      () =>
        js(
          "return [...document.querySelectorAll('[role=\"option\"]')].find(b=>b.textContent.trim()===arguments[0])",
          label,
        ),
      label,
    );
    await js(
      'arguments[0].scrollIntoView({block:"center",behavior:"instant"})',
      el,
    );
    await wd("POST", "/element/" + el[elemKey] + "/click", {});
  }
  async function shot(name) {
    const dir = artifactDirectory;
    await mkdir(dir, { recursive: true });
    await writeFile(
      dir + "/" + name + ".png",
      Buffer.from(await wd("GET", "/screenshot"), "base64"),
    );
  }
  const go = (path) => wd("POST", "/url", { url: origin + path });
  async function as(client) {
    await go("/api/auth/session");
    await wd("DELETE", "/cookie");
    const separator = client.cookie.indexOf("=");
    if (separator < 1)
      throw new Error("An authenticated fixture session is required");
    await wd("POST", "/cookie", {
      cookie: {
        name: client.cookie.slice(0, separator),
        value: client.cookie.slice(separator + 1),
        path: "/",
        httpOnly: true,
      },
    });
  }
  return { as, go, wd, js, find, click, type, press, option, shot, elemKey };
}
