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

import { runFlow } from "../src/flows/runner.ts";
import { cmd, ensureDaemon, stopDaemon } from "../src/client.ts";
import { BUDGET } from "../src/protocol.ts";
import type {
  ActionResult,
  CmdResult,
  ConsoleEntry,
  EntriesResult,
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
    expect(els.rendered).toContain('combobox "Size" = "Medium"');
    expect(els.rendered).toContain('button "Edit" in "Beta"');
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
      expect(shot.width).toBeGreaterThan(1000); // sharp: 390 CSS pixels at up to 3x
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
