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
import { WebSocket, WebSocketServer } from "ws";

import { buildExtension } from "../src/chromeInstall.ts";
import { cmd, ensureDaemon, readRunFile, stopDaemon } from "../src/client.ts";
import type { BoardState, BoardWindow } from "../extension/src/boardWire.ts";
import type { JournalLine } from "../src/daemon/journalFile.ts";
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
const PORT = 7381;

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

/** Off and on again. The extension hangs up with its last window, so wait for that: a command in between meets a dead socket. */
async function lendAgain(windowId: number): Promise<void> {
  await hook("takeBack", windowId);
  const left = await eventually(
    async () => ok(await cmd<StatusResult>(CHROME_PROFILE, { cmd: "status" }), "status").chrome?.extensions.length,
    (n) => n === 0,
  );
  expect(left).toBe(0);
  await hook("lend", windowId);
}

/** A daemon's fixture app on 127.0.0.1; any live daemon serves it, so ask the one that's up. */
function fixtureOf(port: number): string {
  return `http://127.0.0.1:${readRunFile(CHROME_PROFILE)?.port ?? port}/fixture`;
}

function journal(): JournalLine[] {
  const dir = path.join(os.homedir(), ".bx", "journal");
  const newest = fs.readdirSync(dir).sort().at(-1);
  if (newest === undefined) return [];
  return fs
    .readFileSync(path.join(dir, newest), "utf8")
    .split("\n")
    .filter((line) => line !== "")
    .map((line) => JSON.parse(line) as JournalLine);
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
  process.env["BX_EXTENSION_DIR"] = extDir;
  await stopDaemon(CHROME_PROFILE);
  const run = await ensureDaemon(CHROME_PROFILE, { headless: false });
  fixture = `http://127.0.0.1:${run.port}/fixture`;

  browser = await chromium.launchPersistentContext(path.join(scratch, "profile"), {
    executablePath: exe,
    headless: true,
    args: [`--disable-extensions-except=${extDir}`, `--load-extension=${extDir}`],
  });
  worker = browser.serviceWorkers()[0] ?? (await browser.waitForEvent("serviceworker"));
  // As in Sal's Chrome: without Developer mode, Chrome turns an unpacked extension off when it reloads.
  const extensions = await browser.newPage();
  await extensions.goto("chrome://extensions");
  await extensions.evaluate(() => {
    const api: unknown = Reflect.get(Reflect.get(globalThis, "chrome"), "developerPrivate");
    const update: unknown = typeof api === "object" && api !== null ? Reflect.get(api, "updateProfileConfiguration") : undefined;
    if (typeof update !== "function") throw new Error("no developerPrivate");
    return update.call(api, { inDeveloperMode: true });
  });
  await extensions.close();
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
  "upload hands Chrome the paths: 60 MB in a hidden input and through a chooser, nothing over the relay",
  async () => {
    const big = path.join(scratch, "big.mp4");
    const bytes = 60 * 1024 * 1024;
    fs.writeFileSync(big, "");
    fs.truncateSync(big, bytes);
    for (const [which, text, via] of [["hidden", "filedata", "input"], ["button", "Select files", "chooser"]] as const) {
      ok(await cmd<OpenResult>(CHROME_PROFILE, { cmd: "open", url: `${fixture}/upload.html?case=${which}` }), `open ${which}`);
      const r = ok(await cmd<ActionResult>(CHROME_PROFILE, { cmd: "upload", target: { text }, files: [big] }), `upload ${which}`);
      expect(r.upload).toEqual({ via, files: [{ name: "big.mp4", bytes }] });
      expect(await salPage?.evaluate(() => Reflect.get(window, "__got"))).toEqual([{ name: "big.mp4", size: bytes }]);
    }
    ok(await cmd<OpenResult>(CHROME_PROFILE, { cmd: "open", url: `${fixture}/#/tasks` }), "back to the app");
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
  "with two windows on, a new tab opens in the one bx is working in",
  async () => {
    if (!browser || !worker) throw new Error("no browser");
    const first = await firstWindowId();
    await lendAgain(first);
    const opened = browser.waitForEvent("page");
    const second = await worker.evaluate(async (url) => {
      const api: unknown = Reflect.get(Reflect.get(globalThis, "chrome"), "windows");
      const create: unknown = typeof api === "object" && api !== null ? Reflect.get(api, "create") : undefined;
      if (typeof create !== "function") throw new Error("no chrome.windows");
      return (await create.call(api, { url, focused: false })).id as number;
    }, `${fixture}/#/settings`);
    const other = await opened;
    // The newest lent window, so the old rule would have put every new tab here.
    await hook("lend", second);
    const windowsOfNewTab = async (inWindow: number): Promise<number | undefined> => {
      const want = inWindow === first ? "#/login" : "#/settings";
      // A window just lent joins a beat later.
      const index = await eventually(
        async () => ok(await cmd<TabsResult>(CHROME_PROFILE, { cmd: "tabs" }), "tabs").pages.findIndex((p) => p.url.includes(want)),
        (i) => i >= 0,
      );
      ok(await cmd<TabsResult>(CHROME_PROFILE, { cmd: "tabSelect", index }), "tab select");
      const created = ok(await cmd<TabsResult>(CHROME_PROFILE, { cmd: "tabNew", url: "about:blank", background: true }), "tab new").created;
      const at = ok(await cmd<StatusResult>(CHROME_PROFILE, { cmd: "status" }), "status").chrome?.tabs.find((t) => t.byBx)?.windowId;
      if (created) ok(await cmd<TabsResult>(CHROME_PROFILE, { cmd: "tabClose", tab: created.id }), "tab close");
      return at;
    };
    await salPage?.goto(`${fixture}/#/login`);
    expect(await windowsOfNewTab(first)).toBe(first);
    expect(await windowsOfNewTab(second)).toBe(second);
    await other.close();
    await eventually(() => hook<Array<number | undefined>>("windows"), (ids) => ids.length === 1);
  },
  TIMEOUT,
);

test.skipIf(!live)(
  "taking the window back and stopping the daemon leave Chrome alone",
  async () => {
    const windowId = await firstWindowId();
    // Lending again brings the let-go tab back.
    await lendAgain(windowId);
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
  "a tab that never answers holds nothing up, shows as not answering, and joins once it does",
  async () => {
    if (!browser) throw new Error("no browser");
    process.env["BX_CHROME_PORT"] = String(PORT);
    const windowId = await firstWindowId();
    const run = await ensureDaemon(CHROME_PROFILE, { headless: false });
    // Another host, so another renderer process: an alert there blocks that tab alone.
    const stuck = await browser.newPage();
    await stuck.goto(`http://localhost:${run.port}/fixture/#/login`);
    const alerted = new Promise<Dialog>((resolve) => stuck.once("dialog", resolve));
    await stuck.evaluate(() => void setTimeout(() => alert("your session will expire soon"), 0));
    const dialog = await alerted;

    const timed = async (what: string, c: Parameters<typeof cmd>[1]): Promise<number> => {
      const started = Date.now();
      ok(await cmd(CHROME_PROFILE, c), what);
      return Date.now() - started;
    };
    // Lending it while bx is up, then a fresh daemon that finds the stuck tab already there.
    for (const round of ["lent while running", "there at connect"]) {
      if (round === "there at connect") {
        await stopDaemon(CHROME_PROFILE);
        await ensureDaemon(CHROME_PROFILE, { headless: false });
      } else {
        await hook("lend", windowId);
      }
      await timed(`${round}: first`, { cmd: "tabs" });
      expect(await timed(`${round}: js`, { cmd: "js", expression: "1 + 1" })).toBeLessThan(1500);
      expect(await timed(`${round}: tab select`, { cmd: "tabSelect", index: 0 })).toBeLessThan(1500);
      const opened = await cmd<TabsResult>(CHROME_PROFILE, { cmd: "tabNew", url: `${fixtureOf(run.port)}/#/login`, background: true });
      const created = ok(opened, `${round}: tab new`).created;
      if (!created) throw new Error("tab new reported no created tab");
      expect(await timed(`${round}: tab close`, { cmd: "tabClose", tab: created.id })).toBeLessThan(1500);
      const status = ok(await cmd<StatusResult>(CHROME_PROFILE, { cmd: "status" }), "status");
      expect(status.chrome?.tabs.filter((t) => t.state === "stuck").map((t) => new URL(t.url).hostname)).toEqual(["localhost"]);
      expect(status.pages.some((p) => p.url.includes("localhost"))).toBe(false);
    }

    await dialog.dismiss();
    const tabs = await eventually(
      async () => ok(await cmd<TabsResult>(CHROME_PROFILE, { cmd: "tabs" }), "tabs").pages,
      (pages) => pages.some((p) => p.url.includes("localhost")),
    );
    expect(tabs.some((p) => p.url.includes("localhost"))).toBe(true);
    await stuck.close();
    await hook("takeBack", windowId);
    await stopDaemon(CHROME_PROFILE);
  },
  90_000,
);

test.skipIf(!live)(
  "Sal Widgets' panel sees every window, and its switch lends and takes back",
  async () => {
    if (!browser || !salPage) throw new Error("no browser");
    process.env["BX_CHROME_PORT"] = String(PORT);
    const run = await ensureDaemon(CHROME_PROFILE, { headless: false });
    await salPage.goto(`${fixtureOf(run.port)}/#/login`);
    await salPage.bringToFront();
    const windowId = await firstWindowId();

    const panel = new WebSocketServer({ port: PORT + 1, host: "127.0.0.1" });
    let state: BoardState | null = null;
    let origin = "";
    let say: (msg: unknown) => void = () => undefined;
    panel.on("connection", (ws, req) => {
      origin = req.headers.origin ?? "";
      say = (msg) => ws.send(JSON.stringify(msg));
      ws.on("message", (data) => {
        const msg: { type: string } = JSON.parse(String(data));
        if (msg.type === "state") state = msg as BoardState;
      });
    });
    const win = async (check: (w: BoardWindow) => boolean): Promise<BoardWindow> => {
      const found = await eventually(
        () => state?.windows.find((w) => w.windowId === windowId),
        (w) => w !== undefined && check(w),
        8000,
      );
      if (!found) throw new Error("the panel never heard of the window");
      return found;
    };
    const button = (): Promise<{ text: string; title: string }> => hook("button", windowId);

    try {
      await hook("setBoardPort", PORT + 1);
      const off = await win((w) => w.state === "off");
      expect(off).toMatchObject({ on: false, state: "off", host: "127.0.0.1", stuck: [] });
      expect(origin).toBe(`chrome-extension://${EXTENSION_ID}`);
      expect(state).toMatchObject({ type: "state", v: 1, browser: { extension: "0.2.0" } });
      expect((await button()).text).toBe("");

      say({ type: "set", windowId, on: true });
      expect(await win((w) => w.state === "ready")).toMatchObject({ on: true, state: "ready" });
      expect(await button()).toMatchObject({ text: "on", title: expect.stringContaining("bx can drive this tab") });

      // A command shows while it runs and for a moment after, then as the window's last one.
      const slow = cmd<JsResult>(CHROME_PROFILE, { cmd: "js", expression: "new Promise((r) => setTimeout(r, 1500))" });
      await win((w) => w.state === "working");
      expect((await button()).text).toBe("run");
      ok(await slow, "slow js");
      const missed = await cmd(CHROME_PROFILE, { cmd: "click", target: { text: "no such button" }, timeoutMs: 100 });
      expect(missed.ok).toBe(false);
      const after = await win((w) => w.state === "ready" && w.last?.ok === false);
      expect(after.last).toMatchObject({ summary: 'click "no such button"', ok: false });

      // The tab in front decides: a page of Chrome's own can't be driven, so it doesn't say ready.
      const own = await browser.newPage();
      await own.goto("chrome://version");
      expect(await win((w) => w.state === "blocked")).toMatchObject({ on: true, why: "Chrome keeps extensions out of this page" });
      expect((await button()).text).toBe("!");
      await own.close();
      await win((w) => w.state === "ready");

      await stopDaemon(CHROME_PROFILE);
      expect(await win((w) => w.state === "waiting")).toMatchObject({ on: true });

      say({ type: "set", windowId, on: false });
      expect(await win((w) => w.state === "off")).toMatchObject({ on: false, onSince: 0 });
    } finally {
      for (const client of panel.clients) client.terminate();
      await new Promise<void>((resolve) => panel.close(() => resolve()));
    }
  },
  TIMEOUT,
);

test.skipIf(!live)(
  "every command is in the log, with its tab, and without typed values or URL queries",
  async () => {
    process.env["BX_CHROME_PORT"] = String(PORT);
    const started = Date.now();
    const run = await ensureDaemon(CHROME_PROFILE, { headless: false });
    const windowId = await firstWindowId();
    await hook("lend", windowId);
    ok(await cmd<OpenResult>(CHROME_PROFILE, { cmd: "open", url: `${fixtureOf(run.port)}/?token=s3cret#/login` }), "open");
    ok(await cmd<ActionResult>(CHROME_PROFILE, { cmd: "fill", target: { text: "password" }, value: "hunter2" }), "fill");
    const lines = await eventually(
      () => journal().filter((l) => l.at >= started && l.profile === CHROME_PROFILE),
      (all) => all.some((l) => l.cmd === "fill"),
    );
    const open = lines.find((l) => l.cmd === "open");
    const fill = lines.find((l) => l.cmd === "fill");
    expect(open).toMatchObject({ v: 1, ok: true, chrome: { windowId }, page: { title: "TaskBox" } });
    expect(open?.chrome?.browser).toMatch(/^[0-9a-f-]{36}$/);
    expect(fill).toMatchObject({ ok: true, summary: 'fill "password"', cwd: process.cwd() });
    expect(JSON.stringify(lines)).not.toContain("hunter2");
    expect(JSON.stringify(lines)).not.toContain("s3cret");
    await hook("takeBack", windowId);
    await stopDaemon(CHROME_PROFILE);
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
        // A header, not the `origin` option: Bun's ws ignores that one.
        const ws = new WebSocket(url, origin === undefined ? {} : { headers: { origin } });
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

// Last: it replaces the extension's worker.
test.skipIf(!live)(
  "after bx chrome install, a connected older extension reloads itself and keeps the lent window",
  async () => {
    if (!browser) throw new Error("no browser");
    process.env["BX_CHROME_PORT"] = String(PORT);
    await ensureDaemon(CHROME_PROFILE, { headless: false });
    const manifestPath = path.join(scratch, "extension", "manifest.json");
    const manifest: Record<string, unknown> = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    fs.writeFileSync(manifestPath, JSON.stringify({ ...manifest, version: "0.2.1" }));
    await hook("lend", await firstWindowId());
    const status = await eventually(
      async () => ok(await cmd<StatusResult>(CHROME_PROFILE, { cmd: "status" }), "status").chrome,
      (c) => c?.extensions[0]?.version === "0.2.1" && c.extensions[0].windows === 1,
      15_000,
    );
    expect(status?.extensions[0]).toMatchObject({ version: "0.2.1", windows: 1 });
    const js = ok(await cmd<JsResult>(CHROME_PROFILE, { cmd: "js", expression: "document.title" }), "js");
    expect(JSON.stringify(js)).toContain("TaskBox");
    await stopDaemon(CHROME_PROFILE);
  },
  TIMEOUT,
);

test.skipIf(!live)(
  "with the extension's file access off, upload says which switch to turn on",
  async () => {
    if (!browser) throw new Error("no browser");
    await ensureDaemon(CHROME_PROFILE, { headless: false });
    const extensions = await browser.newPage();
    await extensions.goto("chrome://extensions");
    // Chrome restarts the extension when this changes.
    await extensions.evaluate((extensionId) => {
      const api: unknown = Reflect.get(Reflect.get(globalThis, "chrome"), "developerPrivate");
      const update: unknown = typeof api === "object" && api !== null ? Reflect.get(api, "updateExtensionConfiguration") : undefined;
      if (typeof update !== "function") throw new Error("no developerPrivate");
      return update.call(api, { extensionId, fileAccess: false });
    }, EXTENSION_ID);
    await extensions.close();
    await Bun.sleep(1500);
    worker = browser.serviceWorkers().at(-1) ?? (await browser.waitForEvent("serviceworker"));
    await hook("setPort", PORT);
    await hook("lend", await firstWindowId());
    const page = `http://127.0.0.1:${readRunFile(CHROME_PROFILE)?.port}/fixture/upload.html`;
    ok(await cmd<OpenResult>(CHROME_PROFILE, { cmd: "open", url: page }), "open");
    const clip = path.join(scratch, "clip.txt");
    fs.writeFileSync(clip, "hello");
    const r = await cmd<ActionResult>(CHROME_PROFILE, { cmd: "upload", target: { text: "filedata" }, files: [clip] });
    expect(r.ok ? "" : `${r.error.code}: ${r.error.message}`).toMatch(/^no_chrome: .*Allow access to file URLs/);
    await stopDaemon(CHROME_PROFILE);
  },
  TIMEOUT,
);
