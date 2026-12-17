// The relay alone, no browser: a fake extension on one side, a fake Playwright
// on the other, so message order can be forced.
//
//   bun test tests/relay.test.ts

import { afterEach, beforeEach, expect, test } from "bun:test";
import { WebSocket } from "ws";

import { Relay } from "../src/daemon/relay.ts";
import { BRIDGE_PROTOCOL, DaemonMsgSchema, EXTENSION_ID, type DaemonMsg, type ExtMsg } from "../src/daemon/relayWire.ts";

const PORT = 7383;
let relay: Relay;
let sockets: WebSocket[] = [];

interface Cdp {
  id?: number;
  method?: string;
  sessionId?: string;
  params?: { sessionId?: string };
}

beforeEach(async () => {
  relay = new Relay({ port: PORT, log: () => undefined, installedVersion: () => null });
  await relay.start();
});

afterEach(async () => {
  for (const ws of sockets) ws.terminate();
  sockets = [];
  await relay.close();
});

function connect<T>(url: string, parse: (raw: string) => T, onMessage: (msg: T, ws: WebSocket) => void, origin?: string): Promise<WebSocket> {
  // A header, not the `origin` option: Bun's ws ignores that one.
  const ws = new WebSocket(url, origin === undefined ? {} : { headers: { origin } });
  sockets.push(ws);
  ws.on("message", (data) => onMessage(parse(String(data)), ws));
  return new Promise((resolve, reject) => {
    ws.on("open", () => resolve(ws));
    ws.on("error", reject);
  });
}

/** Lends one window; `answer` decides what each tab says to a CDP request (null: nothing). */
async function extension(tabs: number[], answer: (msg: Extract<DaemonMsg, { type: "cdp" }>, say: (m: ExtMsg) => void) => void, userAgent = "Chrome/1"): Promise<WebSocket> {
  const ws = await connect(
    `ws://127.0.0.1:${PORT}/extension`,
    (raw) => DaemonMsgSchema.parse(JSON.parse(raw)),
    (msg, socket) => {
      const say = (m: ExtMsg): void => socket.send(JSON.stringify(m));
      if (msg.type === "welcome") {
        for (const tabId of tabs) {
          say({
            type: "attached",
            tabId,
            windowId: 1,
            targetInfo: { targetId: `T${tabId}`, type: "page", title: "", url: `https://t${tabId}.test/`, attached: true, canAccessOpener: false },
            active: false,
            byBx: false,
          });
        }
        say({ type: "ready" });
      }
      if (msg.type === "cdp") answer(msg, say);
    },
    `chrome-extension://${EXTENSION_ID}`,
  );
  ws.send(JSON.stringify({ type: "hello", protocol: BRIDGE_PROTOCOL, version: "0.0.0", userAgent } satisfies ExtMsg));
  ws.send(JSON.stringify({ type: "windows", windows: [{ windowId: 1, lentAt: 1 }] } satisfies ExtMsg));
  return ws;
}

test("a page's contexts never reach Playwright before its frame tree: it would miss them and hang", async () => {
  await extension([7], (msg, say) => {
    if (msg.method !== "Page.getFrameTree") return say({ type: "result", id: msg.id, result: {} });
    // Chrome hands an extension events and answers on separate paths: here the event wins.
    say({ type: "event", tabId: 7, method: "Runtime.executionContextCreated", params: { context: { id: 1 } } });
    setTimeout(() => say({ type: "result", id: msg.id, result: { frameTree: {} } }), 50);
  });
  await relay.waitForLent({ connectMs: 1000, readyMs: 1000 });
  const got: string[] = [];
  let session = "";
  const pw = await connect<Cdp>(relay.cdpUrl, (raw) => JSON.parse(raw), (msg) => {
    if (msg.method === "Target.attachedToTarget") session = msg.params?.sessionId ?? "";
    else if (msg.sessionId !== undefined) got.push(msg.method ?? `answer ${msg.id}`);
  });
  pw.send(JSON.stringify({ id: 1, method: "Target.setAutoAttach", params: {} }));
  for (let i = 0; i < 50 && session === ""; i++) await Bun.sleep(10);
  pw.send(JSON.stringify({ id: 2, method: "Page.getFrameTree", sessionId: session }));
  for (let i = 0; i < 50 && got.length < 2; i++) await Bun.sleep(10);
  expect(got).toEqual(["answer 2", "Runtime.executionContextCreated"]);
});

test("Playwright is shown only the tabs that answer, in the extension's order, and the rest once they do", async () => {
  let wake: (() => void) | null = null;
  await extension([1, 2, 3], (msg, say) => {
    const answer = (): void => say({ type: "result", id: msg.id, result: {} });
    if (msg.tabId === 2) wake = answer;
    // Tab 3 (the one in front) answers first; it must still come after tab 1.
    else setTimeout(answer, msg.tabId === 1 ? 60 : 0);
  });
  await relay.waitForLent({ connectMs: 1000, readyMs: 1000 });
  expect(relay.status().tabs.map((t) => t.state)).toEqual(["ready", "stuck", "ready"]);
  const shown: string[] = [];
  const pw = await connect<Cdp>(relay.cdpUrl, (raw) => JSON.parse(raw), (msg) => {
    if (msg.method === "Target.attachedToTarget") shown.push(msg.params?.sessionId?.split("-").at(-1) ?? "");
  });
  pw.send(JSON.stringify({ id: 1, method: "Target.setAutoAttach", params: {} }));
  for (let i = 0; i < 50 && shown.length < 2; i++) await Bun.sleep(10);
  expect(shown).toEqual(["1", "3"]);
  const answerTwo: (() => void) | null = wake;
  if (answerTwo === null) throw new Error("tab 2 was never asked");
  (answerTwo as () => void)();
  for (let i = 0; i < 50 && shown.length < 3; i++) await Bun.sleep(10);
  expect(shown).toEqual(["1", "3", "2"]);
});

test.skipIf(process.platform !== "linux")("a daemon in WSL names upload files the way Windows' Chrome opens them", async () => {
  const asked: unknown[] = [];
  const answer = (msg: Extract<DaemonMsg, { type: "cdp" }>, say: (m: ExtMsg) => void): void => {
    if (msg.method === "DOM.setFileInputFiles") asked.push(msg.params);
    say({ type: "result", id: msg.id, result: {} });
  };
  await extension([7], answer, "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/158.0.0.0");
  await relay.waitForLent({ connectMs: 1000, readyMs: 1000 });
  let session = "";
  let done = false;
  const pw = await connect<Cdp>(relay.cdpUrl, (raw) => JSON.parse(raw), (msg) => {
    if (msg.method === "Target.attachedToTarget") session = msg.params?.sessionId ?? "";
    if (msg.id === 2) done = true;
  });
  pw.send(JSON.stringify({ id: 1, method: "Target.setAutoAttach", params: {} }));
  for (let i = 0; i < 50 && session === ""; i++) await Bun.sleep(10);
  pw.send(JSON.stringify({ id: 2, method: "DOM.setFileInputFiles", sessionId: session, params: { objectId: "1", files: ["/mnt/c/a/x.mp4", "/w/b.mp4"] } }));
  for (let i = 0; i < 50 && !done; i++) await Bun.sleep(10);
  expect(asked).toEqual([{ objectId: "1", files: ["C:\\a\\x.mp4", "W:\\b.mp4"] }]);
});
