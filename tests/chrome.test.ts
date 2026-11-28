// bx --chrome end to end, no real Chrome needed: Playwright's Chromium with the
// bx extension loaded stands in for Sal's browser, a window is lent through the
// extension's test hook, and a real `chrome` daemon drives it through the relay.
//
//   bun test tests/chrome.test.ts
//
// Needs Playwright's Chromium (full, not headless-shell: extensions); skips
// without it. Uses its own relay port so a running bx --chrome isn't touched.

import { afterAll, beforeAll, expect, test } from "bun:test";
import * as fs from "node:fs";
import * as net from "node:net";
import * as os from "node:os";
import * as path from "node:path";
import { chromium, type BrowserContext, type Dialog, type Page, type Worker } from "playwright-core";
import { WebSocket } from "ws";

import { buildExtension } from "../src/chromeInstall.ts";
import { cmd, ensureDaemon, readRunFile, stopDaemon } from "../src/client.ts";
import { CHROME_PROFILE, EXTENSION_ID } from "../src/daemon/relayWire.ts";
import type {
  ActionResult,
  CmdResult,
  ElsResult,
  ExpectResult,
  JsResult,
  OpenResult,
  StatusResult,
  TabsResult,
} from "../src/protocol.ts";

const TIMEOUT = 45_000;
const PORT = 7391;

function chromiumPath(): string | null {
  const roots = [
    process.env["PLAYWRIGHT_BROWSERS_PATH"],
    path.join(os.homedir(), ".cache", "ms-playwright"),
    path.join(os.homedir(), "AppData", "Local", "ms-playwright"),
  ].filter((p): p is string => p !== undefined);
  for (const root of roots) {
    if (!fs.existsSync(root)) continue;
    const dirs = fs.readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort().reverse();
    for (const dir of dirs) {
      for (const rel of ["chrome-linux64/chrome", "chrome-linux/chrome", "chrome-win64/chrome.exe", "chrome-win/chrome.exe"]) {
        const exe = path.join(root, dir, rel);
        if (fs.existsSync(exe)) return exe;
      }
    }
  }
  return null;
}

const exe = chromiumPath();
const live = exe !== null;

let scratch = "";
let browser: BrowserContext | null = null;
let worker: Worker | null = null;
let salPage: Page | null = null;
let fixture = "";

function ok<T>(r: CmdResult<T>, what: string): T {
  if (!r.ok) throw new Error(`${what} failed: ${r.error.code} — ${r.error.message}`);
  return r.data;
}

async function hook<T>(fn: string, arg?: number): Promise<T> {
  if (!worker) throw new Error("no extension worker");
  return worker.evaluate(
    ([name, value]) => {
      const hooks: unknown = Reflect.get(globalThis, "bx");
      const call: unknown = typeof hooks === "object" && hooks !== null ? Reflect.get(hooks, name) : undefined;
      if (typeof call !== "function") throw new Error(`no bx.${name} hook`);
      return call(value);
    },
    [fn, arg] as const,
  ) as Promise<T>;
}

/** Polls until `check` holds (Chrome and Playwright report closes a beat later), or returns its last value. */
async function eventually<T>(read: () => T | Promise<T>, check: (v: T) => boolean, ms = 3000): Promise<T> {
  const until = Date.now() + ms;
  let value = await read();
  while (!check(value) && Date.now() < until) {
    await Bun.sleep(25);
    value = await read();
  }
  return value;
}

async function firstWindowId(): Promise<number> {
  const ids = await hook<Array<number | undefined>>("windows");
  const id = ids[0];
  if (id === undefined) throw new Error("no window");
  return id;
}

beforeAll(async () => {
  if (!live || exe === null) return;
  scratch = fs.mkdtempSync(path.join(os.tmpdir(), "bx-chrome-test-"));
  const extDir = path.join(scratch, "extension");
  await buildExtension(extDir);

  process.env["BX_CHROME_PORT"] = String(PORT);
  await stopDaemon(CHROME_PROFILE);
  const run = await ensureDaemon(CHROME_PROFILE, { headless: false });
  fixture = `http://127.0.0.1:${run.port}/fixture`;

  browser = await chromium.launchPersistentContext(path.join(scratch, "profile"), {
    executablePath: exe,
    headless: true,
    args: [`--disable-extensions-except=${extDir}`, `--load-extension=${extDir}`],
  });
  worker = browser.serviceWorkers()[0] ?? (await browser.waitForEvent("serviceworker"));
  expect(worker.url()).toContain(EXTENSION_ID);
  await hook("setPort", PORT);
  salPage = browser.pages()[0] ?? (await browser.newPage());
  await salPage.goto(`${fixture}/#/login`);
}, 60_000);

afterAll(async () => {
  if (!live) return;
  await stopDaemon(CHROME_PROFILE);
  await browser?.close().catch(() => undefined);
  if (scratch) fs.rmSync(scratch, { recursive: true, force: true });
}, TIMEOUT);

test.skipIf(!live)(
  "nothing lent: the command says how to lend a window",
  async () => {
    const r = await cmd<ElsResult>(CHROME_PROFILE, { cmd: "els" });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error.code).toBe("no_chrome");
    expect(r.error.message).toContain("bx button");
  },
  TIMEOUT,
);

test.skipIf(!live)(
  "a lent window is driven: els, fill, click, expect",
  async () => {
    await hook("lend", await firstWindowId());
    const els = ok(await cmd<ElsResult>(CHROME_PROFILE, { cmd: "els" }), "els");
    expect(els.rendered.toLowerCase()).toContain("sign");
    ok(await cmd<ActionResult>(CHROME_PROFILE, { cmd: "fill", target: { text: "email" }, value: "demo@taskbox.test" }), "fill email");
    ok(await cmd<ActionResult>(CHROME_PROFILE, { cmd: "fill", target: { text: "password" }, value: "hunter2" }), "fill password");
    ok(await cmd<ActionResult>(CHROME_PROFILE, { cmd: "click", target: { text: "sign-in" } }), "click sign-in");
    const at = ok(await cmd<ExpectResult>(CHROME_PROFILE, { cmd: "expect", kind: "url", value: "#/tasks" }), "expect");
    expect(at.pass).toBe(true);
    // Sal's own page moved: bx drove the real tab, not a copy.
    expect(salPage?.url()).toContain("#/tasks");
  },
  TIMEOUT,
);

test.skipIf(!live)(
  "js, snap and status work through the relay",
  async () => {
    const js = ok(await cmd<JsResult>(CHROME_PROFILE, { cmd: "js", expression: "document.title" }), "js");
    expect(JSON.stringify(js)).toContain("TaskBox");
    const shot = path.join(scratch, "shot.png");
    ok(await cmd(CHROME_PROFILE, { cmd: "snap", path: shot }), "snap");
    expect(fs.statSync(shot).size).toBeGreaterThan(1000);
    const status = ok(await cmd<StatusResult>(CHROME_PROFILE, { cmd: "status" }), "status");
    expect(status.chrome?.extensions.length).toBe(1);
    expect(status.chrome?.tabs.length).toBe(1);
  },
  TIMEOUT,
);

test.skipIf(!live)(
  "a popup from a driven tab is driven too, and bx's own tabs still open in the lent window",
  async () => {
    if (!browser) throw new Error("no browser");
    const before = ok(await cmd<TabsResult>(CHROME_PROFILE, { cmd: "tabs" }), "tabs").pages;
    const lentWindow = ok(await cmd<StatusResult>(CHROME_PROFILE, { cmd: "status" }), "status").chrome?.tabs[0]?.windowId;
    const popupOpened = browser.waitForEvent("page");
    ok(
      await cmd<JsResult>(CHROME_PROFILE, { cmd: "js", expression: `window.open(location.href, "_blank", "popup,width=480,height=480"); 1` }),
      "window.open",
    );
    const popup = await popupOpened;
    let after = before;
    for (let i = 0; i < 100 && after.length === before.length; i++) {
      await Bun.sleep(50);
      after = ok(await cmd<TabsResult>(CHROME_PROFILE, { cmd: "tabs" }), "tabs").pages;
    }
    expect(after.length).toBe(before.length + 1);

    const opened = ok(await cmd<TabsResult>(CHROME_PROFILE, { cmd: "tabNew", background: true }), "tab new");
    const status = ok(await cmd<StatusResult>(CHROME_PROFILE, { cmd: "status" }), "status");
    const windows = new Set(status.chrome?.tabs.map((t) => t.windowId));
    expect(windows.size).toBe(2);
    const bxTab = status.chrome?.tabs.find((t) => t.byBx);
    // Not the popup's window: bx never opens its own tabs there.
    expect(bxTab?.windowId).toBe(lentWindow);
    if (opened.created) ok(await cmd<TabsResult>(CHROME_PROFILE, { cmd: "tabClose", tab: opened.created.id }), "close bx tab");
    await popup.close();
    // Closing the popup hands the active slot back to Sal's tab.
    const left = await eventually(
      async () => ok(await cmd<TabsResult>(CHROME_PROFILE, { cmd: "tabs" }), "tabs").pages.length,
      (n) => n === before.length,
    );
    expect(left).toBe(before.length);
  },
  TIMEOUT,
);

test.skipIf(!live)(
  "a dialog on Sal's own tab is left for him",
  async () => {
    const page = salPage;
    if (!page) throw new Error("no page");
    // The harness's own Playwright would dismiss it too; a listener here keeps it out of the way.
    const seen = new Promise<Dialog>((resolve) => page.once("dialog", resolve));
    ok(await cmd<JsResult>(CHROME_PROFILE, { cmd: "js", expression: "setTimeout(() => alert('bx test'), 0); 1" }), "schedule alert");
    const dialog = await seen;
    await Bun.sleep(1000);
    // Throws "No dialog is showing" if bx had answered it.
    await dialog.dismiss();
  },
  TIMEOUT,
);

test.skipIf(!live)(
  "tab new opens in the lent window; closing it closes it; closing Sal's tab only lets go",
  async () => {
    if (!browser) throw new Error("no browser");
    const before = browser.pages().length;
    const opened = ok(await cmd<TabsResult>(CHROME_PROFILE, { cmd: "tabNew", url: `${fixture}/#/login`, background: true }), "tab new");
    const created = opened.created;
    if (!created) throw new Error("tab new reported no created tab");
    expect(opened.pages.length).toBe(2);
    expect(browser.pages().length).toBe(before + 1);
    const els = ok(await cmd<ElsResult>(CHROME_PROFILE, { cmd: "els", tab: created.id }), "els on the new tab");
    expect(els.rendered.toLowerCase()).toContain("sign");

    ok(await cmd<TabsResult>(CHROME_PROFILE, { cmd: "tabClose", tab: created.id }), "close bx's tab");
    const open = browser;
    expect(await eventually(() => open.pages().length, (n) => n === before)).toBe(before);

    const tabs = ok(await cmd<TabsResult>(CHROME_PROFILE, { cmd: "tabs" }), "tabs");
    const sal = tabs.pages[0];
    if (!sal) throw new Error("Sal's tab is gone from bx");
    ok(await cmd<TabsResult>(CHROME_PROFILE, { cmd: "tabClose", tab: sal.id }), "close Sal's tab");
    // Still open in Chrome, no longer driven.
    expect(browser.pages().length).toBe(before);
    expect(salPage?.isClosed()).toBe(false);
  },
  TIMEOUT,
);

test.skipIf(!live)(
  "taking the window back and stopping the daemon leave Chrome alone",
  async () => {
    const windowId = await firstWindowId();
    // Lending again brings the let-go tab back.
    await hook("takeBack", windowId);
    await hook("lend", windowId);
    const open = ok(await cmd<OpenResult>(CHROME_PROFILE, { cmd: "open", url: `${fixture}/#/settings` }), "open");
    expect(open.page.url).toContain("#/settings");
    await hook("takeBack", windowId);
    const gone = await cmd<ElsResult>(CHROME_PROFILE, { cmd: "els" });
    expect(gone.ok).toBe(false);
    await stopDaemon(CHROME_PROFILE);
    expect(readRunFile(CHROME_PROFILE)).toBeNull();
    expect(salPage?.isClosed()).toBe(false);
    const state = await hook<{ attached: number[] }>("state");
    expect(state.attached.length).toBe(0);
  },
  TIMEOUT,
);

test.skipIf(!live)(
  "the relay refuses web pages and unknown clients",
  async () => {
    process.env["BX_CHROME_PORT"] = String(PORT);
    await ensureDaemon(CHROME_PROFILE, { headless: false });
    const attempt = (url: string, origin?: string): Promise<string> =>
      new Promise((resolve) => {
        const ws = new WebSocket(url, origin === undefined ? {} : { origin });
        ws.on("open", () => {
          ws.close();
          resolve("open");
        });
        ws.on("unexpected-response", (_req, res) => resolve(String(res.statusCode)));
        ws.on("error", () => resolve("error"));
      });
    // The daemon's own prewarm may not have bound the port yet.
    await cmd(CHROME_PROFILE, { cmd: "status" });
    expect(await attempt(`ws://127.0.0.1:${PORT}/extension`, "https://evil.example")).toBe("403");
    expect(await attempt(`ws://127.0.0.1:${PORT}/extension`)).toBe("403");
    expect(await attempt(`ws://127.0.0.1:${PORT}/cdp/guess`)).toBe("404");
    // cmd() would quietly start a new daemon, so watch this one's pid instead.
    const pid = readRunFile(CHROME_PROFILE)?.pid;
    if (pid === undefined) throw new Error("no run file");
    // A peer that sends a bad frame (here unmasked, from a local process faking the
    // extension's Origin) must not take the daemon down: ws emits 'error' on it.
    await new Promise<void>((resolve) => {
      const sock = net.connect(PORT, "127.0.0.1", () => {
        sock.write(
          "GET /extension HTTP/1.1\r\nHost: x\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n" +
            "Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\nSec-WebSocket-Version: 13\r\n" +
            `Origin: chrome-extension://${EXTENSION_ID}\r\n\r\n`,
        );
      });
      sock.once("data", () => {
        sock.write(Buffer.from([0x81, 0x01, 0x41]));
        setTimeout(() => {
          sock.destroy();
          resolve();
        }, 200);
      });
      sock.on("error", () => resolve());
    });
    await Bun.sleep(300);
    expect(readRunFile(CHROME_PROFILE)?.pid).toBe(pid);
    expect(() => process.kill(pid, 0)).not.toThrow();
    await stopDaemon(CHROME_PROFILE);
  },
  TIMEOUT,
);
