// End-to-end smoke tests: a real daemon, real Chrome, and the bundled fixture
// app. These are ordered — the login test establishes the session every later
// test relies on — and share one daemon for the whole file.
//
//   bun test

import { afterAll, beforeAll, expect, test } from "bun:test";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { pathToFileURL } from "node:url";

import { cmd, ensureDaemon, stopDaemon } from "../src/client.ts";
import { runFlow } from "../src/flows/runner.ts";
import { BUDGET } from "../src/protocol.ts";
import type {
  ActionLogResult,
  ActionResult,
  CmdResult,
  ConsoleEntry,
  DriveResult,
  El,
  ElsResult,
  ExpectResult,
  JsResult,
  NetEntry,
  OpenResult,
  TabsResult,
  TextResult,
} from "../src/protocol.ts";

const PROFILE = process.env.BX_TEST_PROFILE ?? "bxtest";
const TIMEOUT = 30_000;

let fixture = "";

function ok<T>(r: CmdResult<T>, what: string): T {
  if (!r.ok) throw new Error(`${what} failed: ${r.error.code} — ${r.error.message}`);
  return r.data;
}

function mentions(el: El, needle: string): boolean {
  const n = needle.toLowerCase();
  return el.name.toLowerCase().includes(n) || (el.testid ?? "").toLowerCase().includes(n);
}

async function goto(view: "Tasks" | "Settings"): Promise<void> {
  ok(await cmd<ActionResult>(PROFILE, { cmd: "click", target: { text: view } }), `nav to ${view}`);
}

beforeAll(async () => {
  await stopDaemon(PROFILE);
  const run = await ensureDaemon(PROFILE, { headless: true });
  fixture = `http://127.0.0.1:${run.port}/fixture`;
}, 60_000);

afterAll(async () => {
  await stopDaemon(PROFILE);
}, TIMEOUT);

test(
  "daemon boots and serves fixture",
  async () => {
    const r = await cmd<OpenResult>(PROFILE, { cmd: "open", url: fixture });
    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error(r.error.message);

    expect(r.data.page.title).toContain("TaskBox");
    const rendered = r.data.els?.rendered ?? "";
    expect(rendered.includes("sign-in") || rendered.includes("Sign in")).toBe(true);
  },
  TIMEOUT,
);

test(
  "login flow",
  async () => {
    ok(
      await cmd<ActionResult>(PROFILE, {
        cmd: "fill",
        target: { text: "email" },
        value: "demo@taskbox.test",
      }),
      "fill email",
    );
    ok(
      await cmd<ActionResult>(PROFILE, {
        cmd: "fill",
        target: { text: "password" },
        value: "hunter2",
      }),
      "fill password",
    );
    ok(await cmd<ActionResult>(PROFILE, { cmd: "click", target: { text: "sign-in" } }), "click sign-in");

    const r = await cmd<ExpectResult>(PROFILE, { cmd: "expect", kind: "url", value: "#/tasks" });
    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error(r.error.message);
    expect(r.data.pass).toBe(true);
  },
  TIMEOUT,
);

test(
  "els refs are clickable",
  async () => {
    const els = ok(await cmd<ElsResult>(PROFILE, { cmd: "els" }), "els");
    const settings = els.els.find((el) => mentions(el, "settings"));
    if (!settings) throw new Error(`no Settings element in els output:\n${els.rendered}`);

    const clicked = await cmd<ActionResult>(PROFILE, { cmd: "click", target: { ref: settings.ref } });
    expect(clicked.ok).toBe(true);
    if (!clicked.ok) throw new Error(clicked.error.message);
    expect(clicked.data.navigated).toBe(true);

    const atSettings = ok(
      await cmd<ExpectResult>(PROFILE, { cmd: "expect", kind: "url", value: "#/settings" }),
      "expect url #/settings",
    );
    expect(atSettings.pass).toBe(true);
  },
  TIMEOUT,
);

test(
  "expect fail is not an error",
  async () => {
    const r = await cmd<ExpectResult>(PROFILE, {
      cmd: "expect",
      kind: "text",
      value: "This Text Does Not Exist",
      timeoutMs: 1000,
    });
    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error(r.error.message);
    expect(r.data.pass).toBe(false);
  },
  TIMEOUT,
);

test(
  "add and delete a task",
  async () => {
    await goto("Tasks");

    ok(
      await cmd<ActionResult>(PROFILE, {
        cmd: "fill",
        target: { text: "new-task" },
        value: "smoke task",
      }),
      "fill new-task",
    );
    ok(await cmd<ActionResult>(PROFILE, { cmd: "click", target: { text: "add-task" } }), "click add-task");

    const added = await cmd<ExpectResult>(PROFILE, { cmd: "expect", kind: "text", value: "smoke task" });
    expect(added.ok).toBe(true);
    if (!added.ok) throw new Error(added.error.message);
    expect(added.data.pass).toBe(true);

    ok(
      await cmd<ActionResult>(PROFILE, { cmd: "click", target: { text: "Delete smoke task" } }),
      "click delete",
    );

    const gone = await cmd<ExpectResult>(PROFILE, {
      cmd: "expect",
      kind: "notVisible",
      value: "smoke task",
    });
    expect(gone.ok).toBe(true);
    if (!gone.ok) throw new Error(gone.error.message);
    expect(gone.data.pass).toBe(true);
  },
  TIMEOUT,
);

test(
  "console capture",
  async () => {
    // The trigger lives on whichever view the fixture puts it on; try the
    // current one, then Settings.
    let clicked = await cmd<ActionResult>(PROFILE, { cmd: "click", target: { text: "trigger-error" } });
    if (!clicked.ok && clicked.error.code === "target_not_found") {
      await goto("Settings");
      clicked = await cmd<ActionResult>(PROFILE, { cmd: "click", target: { text: "trigger-error" } });
    }
    ok(clicked, "click trigger-error");

    ok(await cmd<ActionResult>(PROFILE, { cmd: "wait", ms: 300 }), "wait 300ms");

    const entries = ok(await cmd<ConsoleEntry[]>(PROFILE, { cmd: "console", all: true }), "console");
    const hit = entries.some((e) => e.text.includes("simulated failure"));
    if (!hit) {
      throw new Error(`no console entry mentioning "simulated failure" in:\n${entries.map((e) => `${e.level}: ${e.text}`).join("\n")}`);
    }
    expect(hit).toBe(true);
  },
  TIMEOUT,
);

test(
  "network capture",
  async () => {
    const entries = ok(await cmd<NetEntry[]>(PROFILE, { cmd: "net", failed: true }), "net");
    const hit = entries.some((e) => e.url.includes("missing.json"));
    if (!hit) {
      throw new Error(`no failed request for missing.json in:\n${entries.map((e) => `${e.status} ${e.url}`).join("\n")}`);
    }
    expect(hit).toBe(true);
  },
  TIMEOUT,
);

test(
  "stale ref rejected",
  async () => {
    await goto("Settings");
    const els = ok(await cmd<ElsResult>(PROFILE, { cmd: "els" }), "els");
    const target = els.els.find((el) => mentions(el, "dark-mode")) ?? els.els[0];
    if (!target) throw new Error("els returned no elements on the Settings view");
    const staleRef = target.ref;

    await goto("Tasks");

    const r = await cmd<ActionResult>(PROFILE, { cmd: "click", target: { ref: staleRef } });
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error(`ref ${staleRef} was still accepted after navigating away`);

    // Either code is acceptable; log which one the daemon actually produces.
    const acceptable = ["stale_ref", "target_not_found"];
    if (!acceptable.includes(r.error.code)) {
      throw new Error(`stale ref produced ${r.error.code} (${r.error.message}); expected stale_ref or target_not_found`);
    }
    console.log(`stale ref → error code "${r.error.code}"`);
    expect(acceptable).toContain(r.error.code);
  },
  TIMEOUT,
);

test(
  "text budget respected",
  async () => {
    const r = await cmd<TextResult>(PROFILE, { cmd: "text" });
    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error(r.error.message);
    expect(r.data.text.length).toBeLessThanOrEqual(BUDGET.TEXT_MAX_CHARS);
  },
  TIMEOUT,
);

test(
  "runner executes a flow file",
  async () => {
    const dir = path.join(os.tmpdir(), `bx-smoke-${Math.random().toString(36).slice(2, 10)}`);
    const file = path.join(dir, "login.flow.ts");
    const apiUrl = pathToFileURL(path.resolve(import.meta.dir, "../src/flows/api.ts")).href;

    fs.mkdirSync(dir, { recursive: true });
    try {
      await Bun.write(
        file,
        `import { flow } from "${apiUrl}";

export const smokeNav = flow("smoke-nav", async (c) => {
  await c.open("${fixture}");
  await c.click("Tasks");
  await c.expectUrl("#/tasks");
});

export default smokeNav;
`,
      );

      const passed = await runFlow(file, { profile: PROFILE, record: false });
      expect(passed).toBe(true);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  },
  TIMEOUT,
);

test(
  "tab pinning isolates concurrent streams",
  async () => {
    const newTab = async (what: string): Promise<number> => {
      const created = ok(await cmd<TabsResult>(PROFILE, { cmd: "tabNew" }), what).created;
      if (!created) throw new Error(`${what} returned no created page`);
      return created.id;
    };

    const a = await newTab("tabNew A");
    const b = await newTab("tabNew B");

    ok(await cmd<OpenResult>(PROFILE, { cmd: "open", url: `${fixture}#/tasks`, tab: a }), "open A");
    ok(
      await cmd<OpenResult>(PROFILE, { cmd: "open", url: `${fixture}#/settings`, tab: b }),
      "open B",
    );

    // A scans, then B scans twice — a shared registry would leave A's refs
    // pointing at B's page (or stale) by the time A acts on them.
    const scanA = ok(await cmd<ElsResult>(PROFILE, { cmd: "els", tab: a }), "els A");
    const addTask = scanA.els.find((el) => mentions(el, "add-task"));
    if (!addTask) throw new Error(`no add-task element in tab A:\n${scanA.rendered}`);

    ok(await cmd<ElsResult>(PROFILE, { cmd: "els", tab: b }), "els B");
    ok(await cmd<ElsResult>(PROFILE, { cmd: "els", tab: b }), "els B again");

    const clicked = await cmd<ActionResult>(PROFILE, {
      cmd: "click",
      target: { ref: addTask.ref },
      tab: a,
    });
    if (!clicked.ok) {
      throw new Error(`A's ref ${addTask.ref} did not survive B's scans: ${clicked.error.code} — ${clicked.error.message}`);
    }
    expect(clicked.ok).toBe(true);

    const textA = ok(await cmd<TextResult>(PROFILE, { cmd: "text", tab: a }), "text A");
    const textB = ok(await cmd<TextResult>(PROFILE, { cmd: "text", tab: b }), "text B");
    expect(textA.text).toContain("Load slow widget");
    expect(textA.text).not.toContain("Dark mode");
    expect(textB.text).toContain("Dark mode");
    expect(textB.text).not.toContain("Load slow widget");

    ok(await cmd<TabsResult>(PROFILE, { cmd: "tabClose", tab: a }), "close A");
    ok(await cmd<TabsResult>(PROFILE, { cmd: "tabClose", tab: b }), "close B");
  },
  TIMEOUT,
);

test(
  "pinned command on closed tab → no_page",
  async () => {
    const created = ok(await cmd<TabsResult>(PROFILE, { cmd: "tabNew" }), "tabNew").created;
    if (!created) throw new Error("tabNew returned no created page");

    ok(await cmd<TabsResult>(PROFILE, { cmd: "tabClose", tab: created.id }), "tabClose");

    const r = await cmd<ElsResult>(PROFILE, { cmd: "els", tab: created.id });
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error(`els on closed tab ${created.id} succeeded`);
    expect(r.error.code).toBe("no_page");
  },
  TIMEOUT,
);

// ---------------------------------------------------------------------------
// Coordinate verbs against the fixture's canvas mini-game. The game view holds
// no addressable DOM, so these are the only way to drive it.
// ---------------------------------------------------------------------------

const CANVAS = { text: "game-canvas" };

/** Re-enters the game view so every test starts from a fresh game state. */
async function gotoGame(): Promise<void> {
  ok(await cmd<ActionResult>(PROFILE, { cmd: "click", target: { text: "Tasks" } }), "nav to Tasks");
  ok(await cmd<ActionResult>(PROFILE, { cmd: "click", target: { text: "Game" } }), "nav to Game");
}

async function gameValue(expression: string): Promise<number> {
  const r = ok(await cmd<JsResult>(PROFILE, { cmd: "js", expression }), expression);
  const value = JSON.parse(r.value);
  if (typeof value !== "number") throw new Error(`${expression} → ${r.value}, expected a number`);
  return value;
}

test(
  "mouse click lands at canvas-relative coordinates",
  async () => {
    await gotoGame();

    ok(
      await cmd<ActionResult>(PROFILE, {
        cmd: "mouse",
        action: "click",
        x: 200,
        y: 150,
        in: CANVAS,
      }),
      "mouse click in canvas",
    );

    const count = await gameValue("window.__game.targets.length");
    if (count === 0) throw new Error("the canvas received no click event");
    expect(Math.abs((await gameValue("window.__game.targets[0].x")) - 200)).toBeLessThanOrEqual(2);
    expect(Math.abs((await gameValue("window.__game.targets[0].y")) - 150)).toBeLessThanOrEqual(2);
  },
  TIMEOUT,
);

test(
  "held key moves the player",
  async () => {
    await gotoGame();
    const startY = await gameValue("window.__game.player.y");

    ok(await cmd<ActionResult>(PROFILE, { cmd: "key", action: "down", key: "w" }), "key down w");
    ok(await cmd<ActionResult>(PROFILE, { cmd: "wait", ms: 300 }), "hold w");
    ok(await cmd<ActionResult>(PROFILE, { cmd: "key", action: "up", key: "w" }), "key up w");

    const endY = await gameValue("window.__game.player.y");
    if (endY >= startY) throw new Error(`holding w did not move the player up: ${startY} → ${endY}`);
    expect(endY).toBeLessThan(startY - 10);

    // The key must actually be released — a stuck key would keep it moving.
    const settled = await gameValue("window.__game.player.y");
    ok(await cmd<ActionResult>(PROFILE, { cmd: "wait", ms: 200 }), "settle");
    expect(await gameValue("window.__game.player.y")).toBe(settled);
  },
  TIMEOUT,
);

test(
  "drag moves the player square",
  async () => {
    await gotoGame();

    ok(
      await cmd<ActionResult>(PROFILE, {
        cmd: "drag",
        fromX: 50,
        fromY: 50,
        toX: 300,
        toY: 200,
        in: CANVAS,
      }),
      "drag in canvas",
    );

    expect(Math.abs((await gameValue("window.__game.player.x")) - 300)).toBeLessThanOrEqual(5);
    expect(Math.abs((await gameValue("window.__game.player.y")) - 200)).toBeLessThanOrEqual(5);
  },
  TIMEOUT,
);

// ---------------------------------------------------------------------------
// The shelf chip is the pointer-intent case: touch-action:none, pointer
// listeners only, and it arms a drag only on a deliberate mostly-vertical pull.
// ---------------------------------------------------------------------------

interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

function isRect(value: unknown): value is Rect {
  return (
    typeof value === "object" &&
    value !== null &&
    "x" in value &&
    typeof value.x === "number" &&
    "y" in value &&
    typeof value.y === "number" &&
    "width" in value &&
    typeof value.width === "number" &&
    "height" in value &&
    typeof value.height === "number"
  );
}

/** Viewport box of a testid, so a drag can span two elements. */
async function rectOf(testid: string): Promise<Rect> {
  const expression = `(() => { const b = document.querySelector('[data-testid="${testid}"]').getBoundingClientRect(); return { x: b.x, y: b.y, width: b.width, height: b.height }; })()`;
  const r = ok(await cmd<JsResult>(PROFILE, { cmd: "js", expression }), `rect of ${testid}`);
  const parsed: unknown = JSON.parse(r.value);
  if (!isRect(parsed)) throw new Error(`no box for "${testid}": ${r.value}`);
  return parsed;
}

/** Chip centre → a canvas point the shelf's pull heuristic will accept. */
const DROP = { x: 360, y: 265 };

interface Point {
  x: number;
  y: number;
}

async function shelfPath(): Promise<{ from: Point; to: Point }> {
  const chip = await rectOf("shelf-chip");
  const canvas = await rectOf("game-canvas");
  const from = { x: chip.x + chip.width / 2, y: chip.y + chip.height / 2 };
  const to = { x: canvas.x + DROP.x, y: canvas.y + DROP.y };
  // The chip only arms when the pull is mostly vertical, and the drag
  // interpolates in a straight line — so the whole path has to qualify.
  if (Math.abs(to.y - from.y) <= Math.abs(to.x - from.x)) {
    throw new Error(`shelf → canvas path is not mostly vertical: ${JSON.stringify({ from, to })}`);
  }
  return { from, to };
}

test(
  "pointer-mode drag satisfies a pointer-intent shelf",
  async () => {
    await gotoGame();
    const { from, to } = await shelfPath();

    ok(
      await cmd<ActionResult>(PROFILE, {
        cmd: "drag",
        fromX: from.x,
        fromY: from.y,
        toX: to.x,
        toY: to.y,
        mode: "pointer",
      }),
      "pointer drag chip → canvas",
    );

    const drops = await gameValue("window.__game.shelfDrops.length");
    if (drops === 0) throw new Error("the pointer drag never armed the shelf chip");
    expect(drops).toBe(1);
    expect(Math.abs((await gameValue("window.__game.shelfDrops[0].x")) - DROP.x)).toBeLessThanOrEqual(8);
    expect(Math.abs((await gameValue("window.__game.shelfDrops[0].y")) - DROP.y)).toBeLessThanOrEqual(8);
  },
  TIMEOUT,
);

test(
  "mouse-mode drag does not arm the pointer-intent shelf",
  async () => {
    await gotoGame();
    const { from, to } = await shelfPath();

    ok(
      await cmd<ActionResult>(PROFILE, {
        cmd: "drag",
        fromX: from.x,
        fromY: from.y,
        toX: to.x,
        toY: to.y,
      }),
      "mouse drag chip → canvas",
    );

    // This is why pointer mode exists: the identical gesture over Playwright's
    // mouse arrives as one instant burst, so the shelf reads it as a flick and
    // never hands the chip off.
    const held = await gameValue(
      "window.__game.shelfGesture ? window.__game.shelfGesture.heldMs : -1",
    );
    console.log(
      `mouse-mode drag hit the shelf threshold ${held.toFixed(1)}ms after pointerdown (arms at 100ms)`,
    );
    expect(await gameValue("window.__game.shelfDrops.length")).toBe(0);
  },
  TIMEOUT,
);

test(
  "a background tab does not steal the active tab",
  async () => {
    const activeId = async (what: string): Promise<number> => {
      const tabs = ok(await cmd<TabsResult>(PROFILE, { cmd: "tabs" }), what);
      const active = tabs.pages.find((p) => p.active);
      if (!active) throw new Error(`${what}: no page is active`);
      return active.id;
    };

    const before = await activeId("tabs before");

    const created = ok(
      await cmd<TabsResult>(PROFILE, { cmd: "tabNew", background: true }),
      "tabNew background",
    ).created;
    if (!created) throw new Error("tabNew returned no created page");
    expect(created.id).not.toBe(before);
    expect(created.active).toBe(false);

    // Identity, not index: a new tab shifts nothing, but a closed one does.
    expect(await activeId("tabs after tabNew")).toBe(before);

    ok(await cmd<TabsResult>(PROFILE, { cmd: "tabClose", tab: created.id }), "close background tab");
    expect(await activeId("tabs after tabClose")).toBe(before);
  },
  TIMEOUT,
);

// ---------------------------------------------------------------------------
// drive: the daemon-side install-then-poll loop, and the tab id every action
// log entry carries so concurrent drivers can tell their own actions apart.
// ---------------------------------------------------------------------------

test(
  "drive installs a controller and satisfies the predicate",
  async () => {
    ok(await cmd<OpenResult>(PROFILE, { cmd: "open", url: `${fixture}#/game` }), "open game");

    const r = await cmd<DriveResult>(PROFILE, {
      cmd: "drive",
      install: "window.__driveN = 0; window.__driveT = setInterval(() => { window.__driveN += 1 }, 50)",
      until: "window.__driveN >= 3",
      pollMs: 100,
      timeoutMs: 5000,
    });
    const drive = ok(r, "drive until __driveN >= 3");

    expect(drive.satisfied).toBe(true);
    expect(drive.polls).toBeGreaterThanOrEqual(1);
    expect(drive.elapsedMs).toBeLessThan(5000);

    ok(
      await cmd<JsResult>(PROFILE, { cmd: "js", expression: "clearInterval(window.__driveT)" }),
      "clear the drive interval",
    );
  },
  TIMEOUT,
);

test(
  "drive timeout returns satisfied false with the last value",
  async () => {
    const r = await cmd<DriveResult>(PROFILE, {
      cmd: "drive",
      install: "void 0",
      until: "false",
      timeoutMs: 600,
      pollMs: 200,
    });
    // A predicate that never comes true is a result, not a command failure.
    expect(r.ok).toBe(true);
    const drive = ok(r, "drive until false");

    expect(drive.satisfied).toBe(false);
    expect(drive.elapsedMs).toBeGreaterThanOrEqual(600);
    expect(drive.finalValue).toBe("false");
  },
  TIMEOUT,
);

test(
  "action log entries carry the acting tab id",
  async () => {
    const created = ok(
      await cmd<TabsResult>(PROFILE, { cmd: "tabNew", background: true }),
      "tabNew background",
    ).created;
    if (!created) throw new Error("tabNew returned no created page");

    ok(
      await cmd<OpenResult>(PROFILE, { cmd: "open", url: `${fixture}#/tasks`, tab: created.id }),
      "open in the pinned tab",
    );

    const log = ok(await cmd<ActionLogResult>(PROFILE, { cmd: "actionLog" }), "actionLog");
    const opens = log.entries.filter((e) => e.cmd === "open");
    const last = opens[opens.length - 1];
    if (!last) throw new Error("the action log holds no open entry");
    expect(last.tab).toBe(created.id);

    ok(await cmd<TabsResult>(PROFILE, { cmd: "tabClose", tab: created.id }), "close the pinned tab");
  },
  TIMEOUT,
);

// ---------------------------------------------------------------------------
// upload: fixtures/app/upload.html empties its input on change, as real upload
// dialogs do, so the report has to come from the change event.
// ---------------------------------------------------------------------------

const uploads = fs.mkdtempSync(path.join(os.tmpdir(), "bx-upload-"));
const clip = path.join(uploads, "clip.txt");
const big = path.join(uploads, "big.mp4");
const BIG_BYTES = 60 * 1024 * 1024; // past the 50 MB where Playwright refuses to send bytes
fs.writeFileSync(clip, "hello upload");
fs.writeFileSync(big, "");
fs.truncateSync(big, BIG_BYTES);
afterAll(() => fs.rmSync(uploads, { recursive: true, force: true }));

async function uploadPage(which: string): Promise<void> {
  ok(await cmd<OpenResult>(PROFILE, { cmd: "open", url: `${fixture}/upload.html?case=${which}` }), `open ${which}`);
}

async function received(): Promise<unknown> {
  return JSON.parse(ok(await cmd<JsResult>(PROFILE, { cmd: "js", expression: "window.__got" }), "js").value);
}

const BOTH = [
  { name: "big.mp4", size: BIG_BYTES },
  { name: "clip.txt", size: 12 },
];

test(
  "upload: a hidden input by selector and by name, a big file, and the action log",
  async () => {
    await uploadPage("hidden");
    const since = ok(await cmd<ActionLogResult>(PROFILE, { cmd: "actionLog" }), "log").nextIndex;
    const r = ok(
      await cmd<ActionResult>(PROFILE, { cmd: "upload", target: { selector: "input[type=file]" }, files: [big, clip] }),
      "upload",
    );
    expect(r.upload).toEqual({ via: "input", files: [{ name: "big.mp4", bytes: BIG_BYTES }, { name: "clip.txt", bytes: 12 }] });
    expect(r.delta?.added).toBe(2);
    expect(await received()).toEqual(BOTH);
    // Chrome really opens the file: the page can read it.
    const read = ok(await cmd<JsResult>(PROFILE, { cmd: "js", expression: "await window.__last[1].text()" }), "read");
    expect(read.value).toContain("hello upload");

    const log = ok(await cmd<ActionLogResult>(PROFILE, { cmd: "actionLog", sinceIndex: since }), "log");
    const logged = log.entries.find((e) => e.cmd === "upload");
    expect(logged?.text).toBe('uploaded "big.mp4", "clip.txt" to "input[type=file]"');

    await uploadPage("hidden");
    const named = ok(await cmd<ActionResult>(PROFILE, { cmd: "upload", target: { text: "filedata" }, files: [clip] }), "by name");
    expect(named.upload?.via).toBe("input");
  },
  TIMEOUT,
);

test(
  "upload: a button that opens a chooser, a label, and one that opens nothing",
  async () => {
    await uploadPage("button");
    const r = ok(await cmd<ActionResult>(PROFILE, { cmd: "upload", target: { text: "Select files" }, files: [big, clip] }), "button");
    expect(r.upload?.via).toBe("chooser");
    expect(await received()).toEqual(BOTH);
    const dead = await cmd<ActionResult>(PROFILE, { cmd: "upload", target: { text: "Does nothing" }, files: [clip], timeoutMs: 600 });
    expect(dead.ok ? "" : dead.error.message).toContain("no file chooser opened");

    await uploadPage("label");
    const label = ok(await cmd<ActionResult>(PROFILE, { cmd: "upload", target: { text: "Choose a photo" }, files: [clip] }), "label");
    expect(label.upload?.via).toBe("input");
    const two = await cmd<ActionResult>(PROFILE, { cmd: "upload", target: { text: "Choose a photo" }, files: [big, clip] });
    expect(two.ok ? "" : two.error.message).toContain("takes one file, got 2");
  },
  TIMEOUT,
);

test(
  "upload: the only input stands in for a miss, never one of several, and a missing file touches nothing",
  async () => {
    await uploadPage("late");
    const late = ok(await cmd<ActionResult>(PROFILE, { cmd: "upload", target: { text: "nope" }, files: [clip] }), "late");
    expect(late.upload?.via).toBe("only_input");

    await uploadPage("two");
    const two = await cmd<ActionResult>(PROFILE, { cmd: "upload", target: { text: "nope" }, files: [clip], timeoutMs: 300 });
    expect(two.ok ? "" : two.error.code).toBe("target_not_found");
    ok(await cmd<ActionResult>(PROFILE, { cmd: "upload", target: { text: "video" }, files: [clip] }), "by name of two");

    await uploadPage("hidden");
    const gone = await cmd<ActionResult>(PROFILE, {
      cmd: "upload",
      target: { selector: "input[type=file]" },
      files: [clip, path.join(uploads, "gone.mp4")],
    });
    expect(gone.ok ? "" : gone.error.code).toBe("file_not_found");
    expect(await received()).toEqual([]);
  },
  TIMEOUT,
);
