// What bx says about a page has to be what happened on it: popups, HTTP errors,
// which page an error came from, text cut short, dialogs, field values, sizes.
// A real daemon and Chrome on fixtures/app/answers.html, in a profile of its own,
// so it runs beside smoke.test.ts.
//
//   bun test tests/answers.test.ts

import { afterAll, beforeAll, expect, test } from "bun:test";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { pathToFileURL } from "node:url";

import { flowFiles, runFlow, runSuite } from "../src/flows/runner.ts";
import { cmd, ensureDaemon, stopDaemon } from "../src/client.ts";
import { BUDGET } from "../src/protocol.ts";
import type {
  ActionResult,
  CheckResult,
  CmdResult,
  ConsoleEntry,
  EntriesResult,
  ExpectResult,
  JsResult,
  NetEntry,
  OpenResult,
  SnapResult,
  StatusResult,
  TabsResult,
  TextResult,
  ViewportResult,
} from "../src/protocol.ts";

const PROFILE = `${process.env.BX_TEST_PROFILE ?? "bxtest"}-answers`;
const TIMEOUT = 30_000;

let fixture = "";

function ok<T>(r: CmdResult<T>, what: string): T {
  if (!r.ok) throw new Error(`${what} failed: ${r.error.code} — ${r.error.message}`);
  return r.data;
}

beforeAll(async () => {
  await stopDaemon(PROFILE);
  const run = await ensureDaemon(PROFILE, { headless: true });
  fixture = `http://127.0.0.1:${run.port}/fixture`;
}, 60_000);

afterAll(async () => {
  await stopDaemon(PROFILE);
}, TIMEOUT);

const answersPage = (): string => `${fixture}/answers.html`;
const openAnswers = async (): Promise<OpenResult> =>
  ok(await cmd<OpenResult>(PROFILE, { cmd: "open", url: answersPage() }), "open answers.html");
const click = (text: string, more: { accept?: boolean; answer?: string; until?: string; timeoutMs?: number } = {}) =>
  cmd<ActionResult>(PROFILE, { cmd: "click", target: { text }, ...more });
const outText = async (): Promise<string> =>
  ok(await cmd<TextResult>(PROFILE, { cmd: "text", target: { selector: "#out" } }), "text #out").text;

test(
  "a popup is reported, and answered the way the command says",
  async () => {
    expect((await openAnswers()).status).toBe(200);
    expect(ok(await click("Remove"), "click").dialogs).toEqual([{ type: "confirm", message: "Delete Alpha?", did: "cancelled" }]);
    expect(await outText()).toBe("kept");
    expect(ok(await click("Remove", { accept: true }), "click --accept").dialogs?.[0]?.did).toBe("accepted");
    expect(await outText()).toBe("deleted");
    // The answer was for that one action.
    expect(ok(await click("Remove"), "click again").dialogs?.[0]?.did).toBe("cancelled");

    expect(ok(await click("Rename", { answer: "Sal" }), "click --answer").dialogs?.[0]?.answer).toBe("Sal");
    expect(await outText()).toBe("hello Sal");
    expect(ok(await click("Rename", { accept: true }), "prompt --accept").dialogs?.[0]?.answer).toBe("nobody");
    expect(ok(await click("Notify"), "alert").dialogs).toEqual([{ type: "alert", message: "Saved", did: "accepted" }]);

    const js = ok(await cmd<JsResult>(PROFILE, { cmd: "js", expression: "confirm('From js?')" }), "js");
    expect([js.value, js.dialogs?.[0]?.message]).toEqual(["false", "From js?"]);
  },
  TIMEOUT,
);

test(
  "a cancelled popup explains the wait that failed after it; a late one reaches the next result",
  async () => {
    await openAnswers();
    const failed = await click("Remove", { until: "deleted for good", timeoutMs: 300 });
    if (failed.ok) throw new Error("the text never shows, so the click should have failed");
    expect(failed.error.code).toBe("timeout");
    expect(failed.error.message).toContain('confirm "Delete Alpha?" was cancelled (--accept presses OK)');

    ok(await click("Later"), "click Later");
    await Bun.sleep(1800);
    expect(ok(await cmd<ActionResult>(PROFILE, { cmd: "press", key: "Escape" }), "press").dialogs).toEqual([
      { type: "alert", message: "Too late", did: "accepted", late: true },
    ]);
  },
  TIMEOUT,
);

test(
  "a page that answers with an error says so, however bx got there",
  async () => {
    expect(ok(await cmd<OpenResult>(PROFILE, { cmd: "open", url: `${fixture}/no-such-page` }), "open").status).toBe(404);
    await openAnswers();
    expect(ok(await click("Broken link"), "click").status).toBe(404);
    expect(ok(await cmd<ActionResult>(PROFILE, { cmd: "back" }), "back").status).toBe(200);
    // Nothing loaded: nothing to say.
    expect(ok(await click("Notify"), "click").status).toBeUndefined();
  },
  TIMEOUT,
);

test(
  "console and net answer for the page on screen, and count what they leave out",
  async () => {
    const scoped = async <T>(c: "console" | "net", more: { all?: boolean } = {}): Promise<EntriesResult<T>> =>
      ok(await cmd<EntriesResult<T>>(PROFILE, { cmd: c, page: true, counted: true, ...more }), c);
    await openAnswers();
    ok(await cmd<JsResult>(PROFILE, { cmd: "js", expression: "console.error('from the first page')" }), "js");
    expect((await scoped<ConsoleEntry>("console")).entries.map((e) => e.text)).toEqual(["from the first page"]);

    ok(await cmd<OpenResult>(PROFILE, { cmd: "open", url: `${answersPage()}?second` }), "open second");
    const now = await scoped<ConsoleEntry>("console");
    expect(now.entries).toEqual([]);
    expect(now.elsewhere).toBeGreaterThan(0);
    // The page's own request belongs to it, and nothing older does.
    expect((await scoped<NetEntry>("net")).entries.map((e) => new URL(e.url).search)).toEqual(["?second"]);

    // A #hash is the same page.
    ok(await cmd<JsResult>(PROFILE, { cmd: "js", expression: "console.error('second'); location.hash = 'x'; 1" }), "js");
    await Bun.sleep(100);
    expect((await scoped<ConsoleEntry>("console")).entries.map((e) => e.text)).toEqual(["second"]);

    // Unscoped, as flows ask: a bare list that still holds the first page, marked.
    const everything = ok(await cmd<ConsoleEntry[]>(PROFILE, { cmd: "console" }), "console");
    expect(everything.find((e) => e.text === "from the first page")?.earlier).toBe(true);
    expect(everything.find((e) => e.text === "second")?.earlier).toBeUndefined();
  },
  TIMEOUT,
);

test(
  "text puts an open dialog first, and a long page can be read to its end",
  async () => {
    await openAnswers();
    for (const md of [false, true]) {
      ok(await click("Open sheet"), "open the sheet");
      const { text } = ok(await cmd<TextResult>(PROFILE, { cmd: "text", md }), "text");
      expect(text.startsWith("[open dialog]")).toBe(true);
      expect(text.indexOf("Only in the sheet")).toBeLessThan(text.indexOf("[page behind it]"));
      expect(text).toContain("nothing yet");
      ok(await click("Close"), "close the sheet");
    }
    expect(ok(await cmd<TextResult>(PROFILE, { cmd: "text" }), "text").text).not.toContain("[open dialog]");

    ok(await click("Fill"), "fill the page");
    const parts: string[] = [];
    let from = 0;
    for (let more = true; more; ) {
      const part = ok(await cmd<TextResult>(PROFILE, { cmd: "text", from }), `text from ${from}`);
      expect(part.text.length).toBeLessThanOrEqual(BUDGET.TEXT_MAX_CHARS);
      parts.push(part.text);
      from += part.text.length;
      expect(part.total).toBeGreaterThan(20_000);
      more = part.truncated;
    }
    expect(parts).toHaveLength(3);
    expect(parts.join("").endsWith("the end")).toBe(true);
  },
  TIMEOUT,
);

test(
  "els shows what a select holds and which row a repeated button is in; opening a sheet is a dialog",
  async () => {
    const { els } = await openAnswers();
    expect(els?.rendered).toContain('combobox "Size" = "Medium"');
    expect(els?.rendered).toContain('button "Edit" in "Beta"');
    expect(ok(await click("Open sheet"), "open the sheet").delta?.dialog).toBe("opened");
  },
  TIMEOUT,
);

test(
  "wait --js hands back the value, and a miss says what it last was",
  async () => {
    await openAnswers();
    ok(await click("Get ready"), "click");
    const wait = (js: string, timeoutMs: number) => cmd<ActionResult>(PROFILE, { cmd: "wait", js, timeoutMs, pollMs: 50 });
    expect(ok(await wait("window.ready && window.ready", 3000), "wait").value).toBe('{"score":7}');
    const missed = await wait("window.ready.score > 9 ? 'yes' : 0", 200);
    if (missed.ok) throw new Error("the score is 7");
    expect(missed.error.message).toContain("last value: 0");
  },
  TIMEOUT,
);

test(
  "viewport: a phone is a phone to the page, across navigations, new tabs and screenshots",
  async () => {
    const phone: ViewportResult = { width: 390, height: 844, dpr: 3, touch: true };
    const size = async (tab?: number): Promise<ViewportResult> =>
      ok(await cmd<ViewportResult>(PROFILE, { cmd: "viewport", tab }), "viewport");
    await openAnswers();
    const before = await size();
    try {
      expect(ok(await cmd<ViewportResult>(PROFILE, { cmd: "viewport", ...phone }), "viewport phone")).toEqual(phone);
      expect(ok(await cmd<TextResult>(PROFILE, { cmd: "text" }), "text").text).toContain("narrow layout");
      expect(ok(await cmd<StatusResult>(PROFILE, { cmd: "status" }), "status").viewport).toEqual(phone);

      // Another origin means another renderer process; the size has to survive it.
      ok(await cmd<OpenResult>(PROFILE, { cmd: "open", url: answersPage().replace("127.0.0.1", "localhost") }), "open localhost");
      expect(await size()).toEqual(phone);
      ok(await cmd<ActionResult>(PROFILE, { cmd: "reload" }), "reload");
      expect(await size()).toEqual(phone);
      expect(ok(await click("Remove", { accept: true }), "click on a phone").dialogs?.[0]?.did).toBe("accepted");

      const shot = ok(await cmd<SnapResult>(PROFILE, { cmd: "snap" }), "snap");
      expect(shot.width).toBeLessThanOrEqual(BUDGET.SNAP_MAX_WIDTH + 1);
      expect(shot.width).toBeGreaterThan(390); // sharper than the page's own pixels…
      expect(shot.width * shot.height).toBeLessThan(BUDGET.SNAP_MAX_PIXELS * 1.01); // …and no bigger than a desktop's
      fs.rmSync(shot.path, { force: true });

      const created = ok(await cmd<TabsResult>(PROFILE, { cmd: "tabNew", url: answersPage() }), "tabNew").created;
      if (!created) throw new Error("tabNew returned no page");
      expect(await size()).toEqual(phone);
      // A pinned size is that tab's own business.
      const small = { width: 500, height: 400, dpr: 1, touch: false };
      ok(await cmd<ViewportResult>(PROFILE, { cmd: "viewport", ...small, tab: created.id }), "pinned viewport");
      ok(await cmd<TabsResult>(PROFILE, { cmd: "tabClose", tab: created.id }), "tabClose");
      expect(await size()).toEqual(phone);
    } finally {
      ok(await cmd<ViewportResult>(PROFILE, { cmd: "viewport", width: 1280, height: 800 }), "viewport back");
    }
    expect(await size()).toEqual(before);
    const wide = ok(await cmd<SnapResult>(PROFILE, { cmd: "snap" }), "snap");
    expect([wide.width, wide.height]).toEqual([1024, 640]);
    const next = ok(await cmd<SnapResult>(PROFILE, { cmd: "snap" }), "snap right after");
    expect(next.path).not.toBe(wide.path);
    for (const file of [wide.path, next.path]) fs.rmSync(file, { force: true });
  },
  TIMEOUT,
);

test(
  "a flow waits with until, answers popups and has its own page size",
  async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bx-answers-"));
    const file = path.join(dir, "answers.flow.ts");
    const api = pathToFileURL(path.resolve(import.meta.dir, "../src/flows/api.ts")).href;
    fs.writeFileSync(
      file,
      `import { flow } from "${api}";
export default flow("answers", async (b) => {
  await b.viewport(390, 844, { touch: true });
  await b.open("${answersPage()}");
  await b.expectText("narrow layout");
  await b.click("Get ready");
  const ready = await b.until("window.ready", { timeoutMs: 3000, pollMs: 50 });
  if (JSON.stringify(ready) !== '{"score":7}') throw new Error("until gave back " + JSON.stringify(ready));
  await b.click("Remove", { accept: true });
  await b.expectText("deleted");
  let missed = "";
  await b.until("window.ready.score > 9", { timeoutMs: 200 }).catch((err) => { missed = err.message; });
  if (!missed.includes("last value: false")) throw new Error("the miss said: " + missed);
});
`,
    );
    try {
      expect(await runFlow(file, { profile: PROFILE, record: false })).toBe(true);
      // The size was the flow's own tab's.
      expect(ok(await cmd<ViewportResult>(PROFILE, { cmd: "viewport" }), "viewport").width).toBe(1280);
    } finally {
      fs.rmSync(file, { force: true });
      fs.rmdirSync(dir);
    }
  },
  TIMEOUT,
);

const show = async (html: string): Promise<OpenResult> =>
  ok(await cmd<OpenResult>(PROFILE, { cmd: "open", url: `data:text/html,${encodeURIComponent(html)}` }), "open");

test(
  "expect visible and not-visible look for what a click would find",
  async () => {
    const { els } = await show(`<div data-testid="spinner">Loading</div><button aria-label="Close">x</button><button>Row</button><button>Row</button>
      <p id="gone" data-testid="gone" hidden>Gone</p>`);
    const passes = async (kind: "visible" | "notVisible", value: string): Promise<boolean> =>
      ok(await cmd<ExpectResult>(PROFILE, { cmd: "expect", kind, value, timeoutMs: 150 }), value).pass;
    for (const there of ["testid:spinner", "Close", "role:button:Close", "Row", "Loading", "#gone ~ *, div", `@${els?.els[0]?.ref}`]) {
      expect([there, await passes("visible", there), await passes("notVisible", there)]).toEqual([there, true, false]);
    }
    for (const absent of ["testid:gone", "testid:nope", "Gone", "#gone", "role:dialog", "@99"]) {
      expect([absent, await passes("visible", absent), await passes("notVisible", absent)]).toEqual([absent, false, true]);
    }
  },
  TIMEOUT,
);

test(
  "js and open answer popups, and console --all keeps the errors",
  async () => {
    const asks = "data:text/html,<script>document.title = String(confirm('In?'))</script>";
    const opened = ok(await cmd<OpenResult>(PROFILE, { cmd: "open", url: asks, accept: true }), "open --accept");
    expect([opened.page.title, opened.dialogs?.[0]?.did]).toEqual(["true", "accepted"]);
    const js = ok(await cmd<JsResult>(PROFILE, { cmd: "js", expression: "prompt('Who?')", answer: "Sal" }), "js --answer");
    expect(js.value).toBe('"Sal"');

    await show(`<script>console.error("early"); for (let i = 0; i < 60; i++) console.log("noise " + i)</script>`);
    const seen = ok(await cmd<EntriesResult<ConsoleEntry>>(PROFILE, { cmd: "console", all: true, page: true, counted: true }), "console");
    expect(seen.entries.map((e) => e.text).filter((x) => /early|noise 59/.test(x))).toEqual(["early", "noise 59"]);
    expect([seen.entries.length, seen.older]).toEqual([BUDGET.CONSOLE_MAX_ENTRIES, 61 - BUDGET.CONSOLE_MAX_ENTRIES]);
  },
  TIMEOUT,
);

test(
  "a flow's tab draws at full speed behind another, clicks or not",
  async () => {
    const tab = ok(await cmd<TabsResult>(PROFILE, { cmd: "tabNew", background: true }), "a background tab").created?.id;
    ok(await cmd<OpenResult>(PROFILE, { cmd: "open", url: "data:text/html,<button>Go</button>", tab }), "open");
    ok(await cmd<ActionResult>(PROFILE, { cmd: "click", target: { text: "Go" }, tab }), "click");
    const began = performance.now();
    for (let i = 0; i < 3; i++) ok(await cmd<ActionResult>(PROFILE, { cmd: "mouse", action: "click", x: 20 + i, y: 20, tab }), "mouse");
    expect(performance.now() - began).toBeLessThan(2500); // a second each at one frame a second
    const frames = `new Promise((done) => { let n = 0; const end = performance.now() + 1000;
      const next = () => (performance.now() > end ? done(n) : (n++, requestAnimationFrame(next))); next(); })`;
    expect(Number(ok(await cmd<JsResult>(PROFILE, { cmd: "js", expression: frames, tab }), "frames").value)).toBeGreaterThan(15);
    expect(ok(await cmd<TabsResult>(PROFILE, { cmd: "tabs" }), "tabs").pages.find((x) => x.active)?.id).not.toBe(tab);
    ok(await cmd<TabsResult>(PROFILE, { cmd: "tabClose", tab }), "close");
  },
  TIMEOUT,
);

test(
  "open waits for what it was asked for, and says what the page is when that never comes",
  async () => {
    const url = `${fixture}/layout-fine.html`;
    const until = ok(await cmd<OpenResult>(PROFILE, { cmd: "open", url, until: "Orders", js: "window.orders.ready", then: "text" }), "open --until");
    expect(until.then?.text?.text).toContain("Orders");
    expect(until.els).toBeUndefined();
    expect(ok(await cmd<OpenResult>(PROFILE, { cmd: "open", url, idle: true, then: "none" }), "open --idle").page.title).toBe("Fine layout");

    const missed = await cmd<OpenResult>(PROFILE, { cmd: "open", url: `${fixture}/no-such-page`, until: "Orders", timeoutMs: 200 });
    if (missed.ok) throw new Error("the text never shows, so open should have failed");
    expect(missed.error.code).toBe("timeout");
    expect(missed.error.message).toContain('opened, but "Orders" never showed within 200 ms');
    expect(missed.error.message).toContain("(⚠ HTTP 404)");
  },
  TIMEOUT,
);

test(
  "check names what is broken at each size, and leaves alone what is meant to be hidden",
  async () => {
    const at = [{ name: "desktop", width: 1280, height: 800 }, { name: "phone", width: 390, height: 844, dpr: 3, touch: true }];
    const check = async (page: string): Promise<CheckResult> => {
      ok(await cmd<OpenResult>(PROFILE, { cmd: "open", url: `${fixture}/${page}`, idle: true, then: "none" }), `open ${page}`);
      return ok(await cmd<CheckResult>(PROFILE, { cmd: "check", at }), `check ${page}`);
    };
    const before = ok(await cmd<ViewportResult>(PROFILE, { cmd: "viewport" }), "viewport");
    const broken = await check("layout-broken.html");
    expect(broken.ok).toBe(false);
    expect(broken.sizes.map((s) => s.problems.map((p) => `${p.kind} ${p.where}`))).toEqual([
      ["cut div.total", "cut div.story", "spill div.pay", "image img"],
      ["wide table.invoices", "cut div.total", "cut div.story", "spill div.pay", "image img"],
    ]);
    expect(broken.problems.map((p) => p.kind).sort()).toEqual(["error", "request"]);
    expect(broken.problems.find((p) => p.kind === "error")?.text).toBe("cart is undefined");
    expect(broken.notes.join()).toContain("no-such-api"); // a 404 to a script may be expected
    expect(ok(await cmd<ViewportResult>(PROFILE, { cmd: "viewport" }), "viewport after")).toEqual(before);

    const fine = await check("layout-fine.html");
    expect([fine.ok, fine.sizes.flatMap((s) => s.problems)]).toEqual([true, []]);
  },
  TIMEOUT,
);

test(
  "many flows: a folder or names, side by side, one bad file doesn't stop the rest, --strict fails on what passed by",
  async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bx-suite-"));
    const url = answersPage();
    const write = (name: string, ...body: string[]): void =>
      fs.writeFileSync(
        path.join(dir, "flows", `${name}.flow.ts`),
        [`import { flow } from "bx/flow";`, `export default flow("${name}", async (b) => {`, ...body, `});`].join("\n"),
      );
    fs.mkdirSync(path.join(dir, "flows"));
    write("asks", `await b.open("${url}");`, `await b.click("Remove");`);
    write("gone", `await b.open("${url}x");`);
    write("gone-meant", `await b.open("${url}x", { status: 404 });`);
    write(
      "late",
      `await b.open("${url}");`,
      `const none = await b.until("window.nope", { timeoutMs: 150, orElse: "none" });`,
      `if (none !== "none") throw new Error("orElse gave back " + none);`,
      `await b.until("new Promise(() => {})", { timeoutMs: 400, label: "the promise" }).catch(async (cause) => {`,
      `  await b.js("location.href");`,
      `  throw new Error("wrapped: " + cause.message, { cause });`,
      `});`,
    );
    write("waits", `await b.open("${fixture}/layout-fine.html", { until: "Orders" });`, `await b.check("phone");`);
    fs.writeFileSync(path.join(dir, "flows", "syntax.flow.ts"), "export default (");

    const lines: string[] = [];
    const write0 = process.stdout.write.bind(process.stdout);
    const suite = async (args: string[], more: { strict?: boolean; parallel?: number }) => {
      lines.length = 0;
      process.stdout.write = (chunk: string | Uint8Array) => lines.push(String(chunk)) > 0;
      try {
        await runSuite(await flowFiles(args, dir), { profile: PROFILE, json: true, ...more });
      } finally {
        process.stdout.write = write0;
      }
      const out: { passed: number; failed: number; flows: { name: string; ok: boolean; at?: string; error?: string }[] } = JSON.parse(lines.join(""));
      return { ...out, ok: (name: string) => out.flows.find((f) => f.name === name)?.ok };
    };
    try {
      const loose = await suite(["flows"], { parallel: 3 });
      expect([loose.passed, loose.failed, loose.ok("syntax")]).toEqual([4, 2, false]);
      // A promise that never settles keeps to the wait's own limit, and the wait is what failed, not the step after it.
      const late = loose.flows.find((f) => f.name === "late");
      expect(late?.at).toBe("until the promise");
      expect(late?.error).toMatch(/^wrapped: .* never became truthy \(last error: it never settled.*\) within 400 ms$/);
      expect(loose.flows.find((f) => f.name === "syntax")?.at).toBe("load");

      const strict = await suite(["asks", "gone", "gone-meant"], { strict: true });
      expect([strict.ok("asks"), strict.ok("gone"), strict.ok("gone-meant")]).toEqual([false, false, true]);
      expect(strict.flows.find((f) => f.name === "asks")?.error).toContain("{ accept: false }");
      await expect(flowFiles(["nope"], dir)).rejects.toThrow("no flow at");
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  },
  TIMEOUT,
);
