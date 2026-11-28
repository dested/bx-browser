// The bx extension's service worker. Sal clicks the toolbar button on a window
// to lend it to bx and clicks again to take it back. While a `bx --chrome`
// daemon is connected, bx's debugger is on every tab of every lent window, and
// this worker carries CDP between those tabs and the daemon's relay
// (src/daemon/relay.ts). Nothing outside a lent window is ever attached.
//
// Built by `bx chrome install` (Bun.build) into ~/.bx/extension/background.js.

import {
  BRIDGE_PORT,
  BRIDGE_PROTOCOL,
  DaemonMsgSchema,
  type DaemonMsg,
  type ExtMsg,
  type LentWindow,
} from "../../src/daemon/relayWire.ts";

interface Attached {
  windowId: number;
}

/** windowId → when it was lent (ms epoch). Persisted in storage.session: window ids die with the browser. */
const lent = new Map<number, number>();
/** Tabs bx's debugger is on. */
const attached = new Map<number, Attached>();
/** In-flight attaches, so a burst of tab events attaches once. */
const attaching = new Map<number, Promise<boolean>>();
/** Tabs bx let go of inside a lent window; lending the window again clears them. */
const released = new Set<number>();
/** Tabs bx opened, the only ones it may close. Persisted with `lent`. */
const byBx = new Set<number>();
/** Windows lent because a driven tab opened them (popups): never where bx opens its own tabs. */
const popups = new Set<number>();

let port = BRIDGE_PORT;
let ws: WebSocket | null = null;
/** The daemon answered hello with a matching protocol. */
let welcomed = false;
let mismatch: string | null = null;
let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
let keepAliveTimer: ReturnType<typeof setInterval> | null = null;

const COLOR_ON = "#07663a";
const COLOR_WAIT = "#a86200";
const COLOR_BAD = "#d92d20";
const RECONNECT_MS = 1000;
// Any extension API call resets the worker's 30 s idle timer.
const KEEPALIVE_MS = 20_000;

// ---------------------------------------------------------------------------
// State that outlives a worker restart
// ---------------------------------------------------------------------------

const ready = (async (): Promise<void> => {
  const local = await chrome.storage.local.get("port");
  if (typeof local["port"] === "number") port = local["port"];
  const session = await chrome.storage.session.get(["lent", "byBx", "popups"]);
  const windows = new Set((await chrome.windows.getAll()).map((w) => w.id));
  const saved: unknown = session["lent"];
  if (Array.isArray(saved)) {
    for (const entry of saved) {
      if (!isRecord(entry)) continue;
      const { windowId, lentAt } = entry;
      if (typeof windowId === "number" && typeof lentAt === "number" && windows.has(windowId)) lent.set(windowId, lentAt);
    }
  }
  const savedTabs: unknown = session["byBx"];
  if (Array.isArray(savedTabs)) for (const id of savedTabs) if (typeof id === "number") byBx.add(id);
  const savedPopups: unknown = session["popups"];
  if (Array.isArray(savedPopups)) for (const id of savedPopups) if (typeof id === "number" && lent.has(id)) popups.add(id);
  // A restarted worker may still hold debugger sessions it no longer knows about.
  for (const windowId of lent.keys()) {
    for (const tab of await chrome.tabs.query({ windowId })) {
      if (tab.id !== undefined) await chrome.debugger.detach({ tabId: tab.id }).catch(() => undefined);
    }
  }
  await refresh();
})();

async function persist(): Promise<void> {
  const windows: LentWindow[] = [...lent].map(([windowId, lentAt]) => ({ windowId, lentAt }));
  await chrome.storage.session.set({ lent: windows, byBx: [...byBx], popups: [...popups] });
}

// ---------------------------------------------------------------------------
// Lending
// ---------------------------------------------------------------------------

async function lend(windowId: number): Promise<void> {
  lent.set(windowId, Date.now());
  for (const tab of await chrome.tabs.query({ windowId })) if (tab.id !== undefined) released.delete(tab.id);
  await persist();
  if (welcomed) await attachWindow(windowId);
  sendWindows();
  await refresh();
}

async function takeBack(windowId: number, reason: string): Promise<void> {
  lent.delete(windowId);
  popups.delete(windowId);
  for (const [tabId, info] of [...attached]) if (info.windowId === windowId) await release(tabId, reason);
  await persist();
  sendWindows();
  await refresh();
}

async function toggle(windowId: number): Promise<void> {
  if (lent.has(windowId)) await takeBack(windowId, "taken back");
  else await lend(windowId);
}

/** The newest lent window that still exists: where bx opens its tabs. */
function homeWindow(): number | undefined {
  let best: number | undefined;
  let bestAt = -1;
  for (const [windowId, at] of lent) {
    if (popups.has(windowId)) continue;
    if (at > bestAt) {
      best = windowId;
      bestAt = at;
    }
  }
  return best;
}

// ---------------------------------------------------------------------------
// Debugger sessions
// ---------------------------------------------------------------------------

const UNDRIVABLE = /^(chrome|chrome-extension|chrome-untrusted|devtools|edge|view-source):/;
const WEB_STORE = /^https:\/\/(chromewebstore\.google\.com|chrome\.google\.com\/webstore)/;

function drivable(url: string | undefined): boolean {
  if (url === undefined || url === "") return false;
  return !UNDRIVABLE.test(url) && !WEB_STORE.test(url);
}

async function attachWindow(windowId: number): Promise<void> {
  const tabs = await chrome.tabs.query({ windowId });
  // The tab Sal is looking at goes last, so it is the newest page: bx's active tab.
  tabs.sort((a, b) => Number(a.active) - Number(b.active));
  for (const tab of tabs) if (tab.id !== undefined) await attach(tab.id);
}

async function attach(tabId: number): Promise<boolean> {
  if (attached.has(tabId)) return true;
  const pending = attaching.get(tabId);
  if (pending) return pending;
  const run = attachOnce(tabId).finally(() => attaching.delete(tabId));
  attaching.set(tabId, run);
  return run;
}

async function attachOnce(tabId: number): Promise<boolean> {
  if (!welcomed || released.has(tabId)) return false;
  const socket = ws;
  const tab = await chrome.tabs.get(tabId).catch(() => undefined);
  // A discarded tab is attached when Sal brings it back (onUpdated), not woken by bx.
  if (!tab || tab.discarded || !lent.has(tab.windowId)) return false;
  // A tab bx just opened has no url yet; its about:blank is fine.
  const url = tab.pendingUrl || tab.url || (byBx.has(tabId) ? "about:blank" : "");
  if (!drivable(url)) return false;
  try {
    await chrome.debugger.attach({ tabId }, "1.3");
  } catch {
    return false;
  }
  const target = (await chrome.debugger.getTargets()).find((t) => t.tabId === tabId);
  // Taken back, let go, disconnected or stopped while the attach was in flight: undo it.
  const stillWanted = ws === socket && welcomed && lent.has(tab.windowId) && !released.has(tabId);
  if (!target || !stillWanted) {
    await chrome.debugger.detach({ tabId }).catch(() => undefined);
    return false;
  }
  attached.set(tabId, { windowId: tab.windowId });
  const msg: ExtMsg = {
    type: "attached",
    tabId,
    windowId: tab.windowId,
    targetInfo: {
      targetId: target.id,
      type: "page",
      title: tab.title ?? target.title,
      url: tab.url ?? target.url,
      attached: true,
      canAccessOpener: false,
    },
    active: tab.active,
    byBx: byBx.has(tabId),
  };
  if (tab.openerTabId !== undefined) msg.openerTabId = tab.openerTabId;
  send(msg);
  void badge(tabId, tab.windowId);
  return true;
}

/** Detach bx from a tab and tell the daemon; the tab stays open. */
async function release(tabId: number, reason: string): Promise<void> {
  if (!attached.delete(tabId)) return;
  await chrome.debugger.detach({ tabId }).catch(() => undefined);
  send({ type: "detached", tabId, reason });
}

async function detachAll(reason: string): Promise<void> {
  for (const tabId of [...attached.keys()]) await release(tabId, reason);
}

chrome.debugger.onEvent.addListener((source, method, params) => {
  const tabId = source.tabId;
  if (tabId === undefined || !attached.has(tabId)) return;
  const msg: ExtMsg = { type: "event", tabId, method, params };
  if (source.sessionId !== undefined) msg.sessionId = source.sessionId;
  send(msg);
});

chrome.debugger.onDetach.addListener((source, reason) => {
  const tabId = source.tabId;
  if (tabId === undefined || !attached.delete(tabId)) return;
  send({ type: "detached", tabId, reason });
  // Cancel on Chrome's "started debugging this browser" bar: Sal wants everything back.
  if (reason === "canceled_by_user") {
    void (async () => {
      for (const windowId of [...lent.keys()]) await takeBack(windowId, "canceled in Chrome's debugging bar");
    })();
  }
});

// ---------------------------------------------------------------------------
// Tabs and windows
// ---------------------------------------------------------------------------

chrome.action.onClicked.addListener((tab) => {
  void ready.then(() => toggle(tab.windowId));
});

chrome.tabs.onCreated.addListener((tab) => {
  void ready.then(async () => {
    if (tab.id === undefined) return;
    // A popup from a driven tab is part of the job, in a window of its own: lend that
    // window only when it is new (this tab alone), never an existing window of Sal's.
    const opener = tab.openerTabId;
    if (!lent.has(tab.windowId) && opener !== undefined && attached.has(opener)) {
      const siblings = await chrome.tabs.query({ windowId: tab.windowId });
      if (siblings.length === 1) {
        lent.set(tab.windowId, Date.now());
        popups.add(tab.windowId);
        await persist();
        sendWindows();
      }
    }
    if (lent.has(tab.windowId)) {
      await attach(tab.id);
      await refresh();
    }
  });
});

chrome.tabs.onUpdated.addListener((tabId, change, tab) => {
  void ready.then(async () => {
    if (!lent.has(tab.windowId)) return;
    if (change.url !== undefined || change.status === "complete" || change.discarded === false) await attach(tabId);
    if (change.status !== undefined) await badge(tabId, tab.windowId);
  });
});

chrome.tabs.onAttached.addListener((tabId, info) => {
  void ready.then(async () => {
    if (lent.has(info.newWindowId)) {
      released.delete(tabId);
      await attach(tabId);
    } else if (attached.has(tabId)) {
      await release(tabId, "moved out of the lent window");
    } else {
      return;
    }
    const known = attached.get(tabId);
    if (known) known.windowId = info.newWindowId;
    await refresh();
  });
});

chrome.tabs.onRemoved.addListener((tabId) => {
  released.delete(tabId);
  if (byBx.delete(tabId)) void persist();
});

chrome.tabs.onReplaced.addListener((added, removed) => {
  void ready.then(async () => {
    if (attached.has(removed)) await release(removed, "replaced");
    await attach(added);
  });
});

chrome.windows.onRemoved.addListener((windowId) => {
  void ready.then(async () => {
    if (lent.has(windowId)) await takeBack(windowId, "window closed");
  });
});

// ---------------------------------------------------------------------------
// The daemon connection
// ---------------------------------------------------------------------------

function send(msg: ExtMsg): void {
  if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
}

function sendWindows(): void {
  const windows = [...lent].filter(([windowId]) => !popups.has(windowId));
  send({ type: "windows", windows: windows.map(([windowId, lentAt]) => ({ windowId, lentAt })) });
}

/** Connect while anything is lent; drop the connection when nothing is. */
async function refresh(): Promise<void> {
  if (lent.size > 0) {
    connect();
    keepAliveTimer ??= setInterval(() => void chrome.runtime.getPlatformInfo(), KEEPALIVE_MS);
  } else {
    if (keepAliveTimer) clearInterval(keepAliveTimer);
    keepAliveTimer = null;
    if (reconnectTimer) clearTimeout(reconnectTimer);
    reconnectTimer = null;
    const open = ws;
    ws = null;
    welcomed = false;
    open?.close();
  }
  await badges();
}

function connect(): void {
  if (ws || reconnectTimer) return;
  const socket = new WebSocket(`ws://127.0.0.1:${port}/extension`);
  ws = socket;
  socket.onopen = () => {
    send({
      type: "hello",
      protocol: BRIDGE_PROTOCOL,
      version: chrome.runtime.getManifest().version,
      userAgent: navigator.userAgent,
    });
    sendWindows();
  };
  socket.onmessage = (event) => {
    if (typeof event.data === "string") void onDaemon(event.data);
  };
  socket.onclose = () => {
    if (ws !== socket) return;
    ws = null;
    welcomed = false;
    void (async () => {
      await detachAll("bx disconnected");
      if (lent.size > 0) {
        reconnectTimer = setTimeout(() => {
          reconnectTimer = null;
          connect();
        }, RECONNECT_MS);
      }
      await badges();
    })();
  };
}

async function onDaemon(raw: string): Promise<void> {
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return;
  }
  const parsed = DaemonMsgSchema.safeParse(json);
  if (!parsed.success) return;
  const msg: DaemonMsg = parsed.data;
  switch (msg.type) {
    case "welcome": {
      if (msg.protocol !== BRIDGE_PROTOCOL) {
        mismatch = `bx speaks protocol ${msg.protocol}, this extension ${BRIDGE_PROTOCOL}: run bx chrome install, then reload bx in chrome://extensions`;
        await badges();
        return;
      }
      mismatch = null;
      welcomed = true;
      for (const windowId of lent.keys()) await attachWindow(windowId);
      send({ type: "ready" });
      await badges();
      return;
    }
    case "reattach": {
      await detachAll("reattach");
      for (const windowId of lent.keys()) await attachWindow(windowId);
      send({ type: "ready" });
      return;
    }
    case "cdp": {
      const target: chrome.debugger.DebuggerSession = { tabId: msg.tabId };
      if (msg.sessionId !== undefined) target.sessionId = msg.sessionId;
      try {
        const result = await chrome.debugger.sendCommand(target, msg.method, asParams(msg.params));
        send({ type: "result", id: msg.id, result: result ?? {} });
      } catch (err) {
        send({ type: "result", id: msg.id, error: errorText(err) });
      }
      return;
    }
    case "createTab": {
      const windowId = homeWindow();
      if (windowId === undefined) {
        send({ type: "result", id: msg.id, error: "no window is lent to bx" });
        return;
      }
      let created: number | undefined;
      try {
        const tab = await chrome.tabs.create({ windowId, url: msg.url, active: false });
        if (tab.id === undefined) throw new Error("Chrome gave the new tab no id");
        created = tab.id;
        byBx.add(tab.id);
        await persist();
        if (!(await attach(tab.id))) throw new Error(`bx could not attach to the new tab (${tab.pendingUrl ?? tab.url ?? "no url"})`);
        const target = (await chrome.debugger.getTargets()).find((t) => t.tabId === tab.id);
        if (!target) throw new Error("the new tab has no debugger target");
        send({ type: "result", id: msg.id, result: { tabId: tab.id, targetId: target.id } });
      } catch (err) {
        // A tab bx can't drive is no use to anyone: don't leave it behind.
        if (created !== undefined) {
          await release(created, "tab new failed");
          await chrome.tabs.remove(created).catch(() => undefined);
        }
        send({ type: "result", id: msg.id, error: errorText(err) });
      }
      return;
    }
    case "closeTab": {
      if (byBx.has(msg.tabId) && msg.letGo !== true) {
        // Closing a window's last tab closes the window: let go of it instead.
        const tab = await chrome.tabs.get(msg.tabId).catch(() => undefined);
        const alone = tab ? (await chrome.tabs.query({ windowId: tab.windowId })).length <= 1 : false;
        const removed = !alone && (await chrome.tabs.remove(msg.tabId).then(
          () => true,
          () => false,
        ));
        if (removed) {
          send({ type: "result", id: msg.id, result: { closed: true } });
          return;
        }
      }
      released.add(msg.tabId);
      await release(msg.tabId, "let go by bx");
      send({ type: "result", id: msg.id, result: { closed: false } });
      return;
    }
  }
}

// ---------------------------------------------------------------------------
// The toolbar button
// ---------------------------------------------------------------------------

async function badges(): Promise<void> {
  for (const tab of await chrome.tabs.query({})) if (tab.id !== undefined) await badge(tab.id, tab.windowId);
}

async function badge(tabId: number, windowId: number): Promise<void> {
  const on = lent.has(windowId);
  let text = "";
  let color = COLOR_ON;
  let title = "Lend this window to bx";
  if (on && mismatch) {
    text = "!";
    color = COLOR_BAD;
    title = mismatch;
  } else if (on && welcomed) {
    text = "bx";
    title = "bx is driving this window. Click to take it back";
  } else if (on) {
    text = "bx";
    color = COLOR_WAIT;
    title = "Lent to bx, no bx --chrome running. Click to take it back";
  }
  await chrome.action.setBadgeText({ tabId, text }).catch(() => undefined);
  await chrome.action.setBadgeBackgroundColor({ tabId, color }).catch(() => undefined);
  await chrome.action.setTitle({ tabId, title }).catch(() => undefined);
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function asParams(v: unknown): Record<string, unknown> | undefined {
  return isRecord(v) ? v : undefined;
}

function errorText(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

// Test hooks (tests/chrome.test.ts drives a Chromium that has no toolbar to click).
const hooks = {
  lend: (windowId: number) => ready.then(() => lend(windowId)),
  takeBack: (windowId: number) => ready.then(() => takeBack(windowId, "taken back")),
  setPort: async (value: number) => {
    await ready;
    port = value;
    await chrome.storage.local.set({ port: value });
    await detachAll("port changed");
    const open = ws;
    ws = null;
    welcomed = false;
    open?.close();
    await refresh();
  },
  state: () => ({ lent: [...lent], attached: [...attached.keys()], welcomed, port }),
  windows: async () => (await chrome.windows.getAll()).map((w) => w.id),
};
Object.assign(globalThis, { bx: hooks });
