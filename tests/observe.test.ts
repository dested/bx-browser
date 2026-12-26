// Console/network buffers: the circular ring, per-tab filtering, the default
// resource types and the regex fallback. No daemon, no browser.
//
//   bun test tests/observe.test.ts

import { expect, test } from "bun:test";

import {
  DocTracker,
  NetTracker,
  RingBuffer,
  createBuffers,
  errorSource,
  filterRegex,
  newErrorsSince,
  queryConsole,
  queryNet,
  textPart,
} from "../src/daemon/observe.ts";
import type { ConsoleEntry, NetEntry } from "../src/protocol.ts";

test("RingBuffer keeps the newest cap entries in order and counts every push", () => {
  const ring = new RingBuffer<number>(3);
  for (let i = 1; i <= 7; i++) ring.push(i);
  expect(ring.toArray()).toEqual([5, 6, 7]);
  expect(ring.length).toBe(7);
  expect(ring.size).toBe(3);
  expect(ring.since(6)).toEqual([7]);
  expect(ring.since(2)).toEqual([5, 6, 7]); // evicted entries are simply gone
  expect(ring.since(7)).toEqual([]);
});

test("an invalid filter regex matches as plain text", () => {
  expect(filterRegex("a(b").test("xa(by")).toBe(true);
  expect(filterRegex("^api/").test("API/users")).toBe(true);
});

function consoleEntry(tab: number, level: ConsoleEntry["level"], text: string): ConsoleEntry {
  return { t: 0, tab, level, text, url: "" };
}

test("console filters to a tab, and errors-since honours the action's tab", () => {
  const buffers = createBuffers();
  const ring = buffers.console;
  ring.push(consoleEntry(1, "error", "one broke"));
  const mark = ring.length;
  ring.push(consoleEntry(2, "error", "two broke"));
  ring.push(consoleEntry(1, "log", "one says hi"));
  ring.push(consoleEntry(1, "pageerror", "one threw"));
  expect(queryConsole(buffers, { tab: 1 }).entries.map((e) => e.text)).toEqual(["one broke", "one threw"]);
  expect(queryConsole(buffers, { tab: 1, all: true }).entries).toHaveLength(3);
  expect(queryConsole(buffers, {}).entries).toHaveLength(3);
  expect(newErrorsSince(ring, mark, 1)).toEqual(["one threw"]);
  expect(newErrorsSince(ring, mark)).toEqual(["two broke", "one threw"]);
});

function netEntry(id: number, tab: number, resourceType: string, url: string, status = 200): NetEntry {
  return { id, tab, resourceType, t: 0, method: "GET", url, status, ms: 1, failed: status >= 400 };
}

test("net shows documents, xhr and fetch by default, everything with all", () => {
  const buffers = createBuffers();
  const ring = buffers.net;
  ring.push(netEntry(1, 1, "document", "/"));
  ring.push(netEntry(2, 1, "script", "/app.js"));
  ring.push(netEntry(3, 1, "fetch", "/api/tasks", 500));
  ring.push(netEntry(4, 2, "xhr", "/api/other"));
  ring.push(netEntry(5, 1, "image", "/logo.png"));
  expect(queryNet(buffers, {}).entries.map((e) => e.id)).toEqual([1, 3, 4]);
  expect(queryNet(buffers, { all: true }).entries.map((e) => e.id)).toEqual([1, 2, 3, 4, 5]);
  expect(queryNet(buffers, { tab: 1 }).entries.map((e) => e.id)).toEqual([1, 3]);
  expect(queryNet(buffers, { failed: true }).entries.map((e) => e.id)).toEqual([3]);
  expect(queryNet(buffers, { filter: "api/(", all: true }).entries.map((e) => e.id)).toEqual([]);
  expect(queryNet(buffers, { filter: "^/api" }).entries.map((e) => e.id)).toEqual([3, 4]);
});

// A fake Playwright request: the tracker only reads these four methods.
function fakeRequest(url: string, responseEnd = -1) {
  return {
    responseEnd,
    method: () => "GET",
    url: () => url,
    resourceType: () => "fetch",
    timing() {
      return { responseEnd: this.responseEnd };
    },
  };
}
type FakeRequest = ReturnType<typeof fakeRequest>;
const fakeResponse = (req: FakeRequest, status: number) => ({ status: () => status, request: () => req });

test("net entries appear on response and are completed in place by requestfinished/requestfailed (O1b)", () => {
  let now = 1000;
  const buffers = createBuffers();
  buffers.t0 = 0;
  const kept: number[] = [];
  const net = new NetTracker<FakeRequest, ReturnType<typeof fakeResponse>>(buffers, 7, (id) => kept.push(id), () => now);

  // Response headers arrive: the entry is visible before the body is read.
  const ok = fakeRequest("/api/tasks");
  net.onRequest(ok);
  now = 1040;
  net.onResponse(fakeResponse(ok, 200));
  expect(queryNet(buffers, {}).entries).toEqual([
    { id: 1, tab: 7, resourceType: "fetch", t: 1040, method: "GET", url: "/api/tasks", status: 200, ms: 40, failed: false },
  ]);
  expect(kept).toEqual([1]);

  // Finishing updates the same entry (Chrome's responseEnd wins); no duplicate.
  ok.responseEnd = 123.4;
  net.onFinished(ok);
  expect(queryNet(buffers, {}).entries.map((e) => [e.id, e.ms])).toEqual([[1, 123]]);

  // A body that fails after its headers keeps the status and turns failed.
  const cut = fakeRequest("/api/stream");
  net.onRequest(cut);
  net.onResponse(fakeResponse(cut, 200));
  now = 1300;
  net.onFailed(cut);
  // A request that dies before any response is added on requestfailed, status 0.
  const refused = fakeRequest("/api/down");
  net.onRequest(refused);
  now = 1350;
  net.onFailed(refused);

  expect(queryNet(buffers, { failed: true }).entries.map((e) => [e.url, e.status, e.ms])).toEqual([
    ["/api/stream", 200, 260],
    ["/api/down", 0, 50],
  ]);
  expect(buffers.net.length).toBe(3);
});

// Drives a DocTracker the way Playwright's events arrive.
function docs(url = "http://app.test/one") {
  const d = new DocTracker(url);
  const load = (to: string): void => {
    d.requested(false);
    d.responded();
    d.navigated(to);
  };
  return { d, load };
}

test("a new page counts from its commit; pushState and #hash stay on the same page", () => {
  const { d } = docs();
  const first = d.current;
  d.navigated("http://app.test/one#part");
  d.navigated("http://app.test/two"); // pushState: no request went out
  expect(d.current).toBe(first);

  const asked = d.requested(false);
  expect(d.current).toBe(first); // the old page still runs, and may still log
  d.navigated("http://app.test/three?scroll=1"); // the old page's own pushState on its way out
  expect(d.current).toBe(first);
  d.responded();
  d.navigated("http://app.test/four");
  expect(d.current).toBe(asked);
  expect(asked).toBeGreaterThan(first);
});

test("a redirect chain is one page load; a download never becomes the page", () => {
  const { d, load } = docs();
  const asked = d.requested(false);
  d.responded(); // 302
  expect(d.requested(true)).toBe(asked);
  d.responded();
  d.navigated("http://app.test/landed");
  expect(d.current).toBe(asked);

  const download = d.requested(false);
  d.responded(); // attachment: nothing commits
  load("http://app.test/next");
  expect(d.current).toBeGreaterThan(download);
});

test("pages with no request of their own are new pages too", () => {
  const { d } = docs();
  const before = d.current;
  d.navigated("about:blank");
  const blank = d.current;
  d.navigated("data:text/html,<p>hi");
  expect(blank).toBeGreaterThan(before);
  expect(d.current).toBeGreaterThan(blank);
});

test("page scope hides earlier pages and other tabs, and says how many it hid", () => {
  const buffers = createBuffers();
  const { d, load } = docs();
  buffers.docs.set(1, d);
  buffers.docs.set(2, new DocTracker("http://app.test/other"));
  const push = (tab: number, doc: number, text: string): void => {
    buffers.console.push({ ...consoleEntry(tab, "error", text), doc });
  };
  push(1, d.current, "old page broke");
  push(2, 0, "other tab broke");
  push(3, 0, "closed tab broke");
  load("http://app.test/two");
  push(1, d.current, "this page broke");

  const page = queryConsole(buffers, { tab: 1, page: true });
  expect(page.entries.map((e) => e.text)).toEqual(["this page broke"]);
  expect(page.elsewhere).toBe(3);
  // Every tab's page on screen.
  expect(queryConsole(buffers, { page: true }).entries.map((e) => e.text)).toEqual(["other tab broke", "this page broke"]);
  // Unscoped: everything, as before, with the stale ones marked.
  expect(queryConsole(buffers, {}).entries.map((e) => e.earlier === true)).toEqual([true, false, true, false]);
});

test("entries past the cap are counted, not dropped silently", () => {
  const buffers = createBuffers();
  for (let i = 0; i < 34; i++) buffers.console.push(consoleEntry(1, "error", `e${i}`));
  const r = queryConsole(buffers, {});
  expect(r.entries).toHaveLength(30);
  expect(r.entries[0]?.text).toBe("e4");
  expect(r.older).toBe(4);
});

test("a failed load names its resource in an action's errors", () => {
  const buffers = createBuffers();
  buffers.console.push({ ...consoleEntry(1, "error", "Failed to load resource: 404"), source: "http://app.test/api/x" });
  expect(newErrorsSince(buffers.console, 0, 1)).toEqual(["Failed to load resource: 404 http://app.test/api/x"]);
});

test("errorSource reads the first frame with a file; textPart says where the next part starts", () => {
  expect(errorSource("TypeError: x\n    at go (http://app.test/app.js:12:5)\n    at http://app.test/b.js:1:1")).toBe(
    "http://app.test/app.js:12",
  );
  expect(errorSource("Error: plain")).toBeUndefined();
  const whole = "x".repeat(20_000);
  expect(textPart(whole)).toMatchObject({ truncated: true, total: 20_000 });
  expect(textPart(whole, 16_000)).toMatchObject({ truncated: false, total: 20_000, from: 16_000 });
  expect(textPart(whole, 16_000).text).toHaveLength(4000);
});
