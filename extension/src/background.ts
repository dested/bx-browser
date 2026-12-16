// The bx extension's service worker. Sal clicks the toolbar button on a window
// to lend it to bx and clicks again to take it back. While a `bx --chrome`
// daemon is connected, bx's debugger is on every tab of every lent window, and
// this worker carries CDP between those tabs and the daemon's relay
// (src/daemon/relay.ts). Nothing outside a lent window is ever attached.
//
// The button says what is true of the tab in front (judge()), and Sal Widgets'
// bx panel (board.ts) shows the same for every window, with a switch for each.
// Lending is Sal's approval: the button and that switch are the only two ways.
//
// Built by `bx chrome install` (Bun.build) into ~/.bx/extension/background.js.

import {
  BRIDGE_PORT,
  BRIDGE_PROTOCOL,
  DaemonMsgSchema,
  type CommandOutcome,
  type DaemonMsg,
  type ExtMsg,
  type LentWindow,
} from "../../src/daemon/relayWire.ts";
import { Board } from "./board.ts";
import type { BoardWindow, WindowState } from "./boardWire.ts";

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

/** What the daemon says of the attached tabs: which answer it (null: it hasn't said) and which don't. */
let readyTabs: Set<number> | null = null;
const stuckTabs = new Set<number>();
/** Commands running now: daemon command id → tab. */
const running = new Map<number, number>();
/** Each window's last finished command, and when its last one ended. */
const windowWork = new Map<number, { last: CommandOutcome; endedAt: number }>();
/** When Sal last had each window in front. Persisted with `lent`. */
const focusedAt = new Map<number, number>();
/** This Chrome profile, for the command log and the panel: our own random id, and its account. */
let browserId = "";
let email = "";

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
const COLOR_RUN = "#1d4ed8";
const RECONNECT_MS = 1000;
/** Windows carried over an update's reload are only good right after it. */
const RESUME_MS = 60_000;
// Any extension API call resets the worker's 30 s idle timer.
const KEEPALIVE_MS = 20_000;

// ---------------------------------------------------------------------------
// State that outlives a worker restart
// ---------------------------------------------------------------------------

const ready = (async (): Promise<void> => {
  const local = await chrome.storage.local.get(["port", "browserId", "resume"]);
  if (typeof local["port"] === "number") port = local["port"];
  if (typeof local["browserId"] === "string") browserId = local["browserId"];
  else {
    browserId = crypto.randomUUID();
    await chrome.storage.local.set({ browserId });
  }
  email = (await chrome.identity.getProfileUserInfo({ accountStatus: "ANY" }).catch(() => ({ email: "" }))).email;
  // An update reloads this worker (onDaemon "reload"), which empties storage.session: carry the windows over.
  const resume: unknown = local["resume"];
  if (resume !== undefined) await chrome.storage.local.remove("resume");
  const session =
    isRecord(resume) && typeof resume["at"] === "number" && Date.now() - resume["at"] < RESUME_MS
      ? resume
      : await chrome.storage.session.get(["lent", "byBx", "popups", "focusedAt"]);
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
  const savedFocus: unknown = session["focusedAt"];
  if (Array.isArray(savedFocus)) {
    for (const entry of savedFocus) {
      if (!Array.isArray(entry)) continue;
      const [windowId, at]: unknown[] = entry;
      if (typeof windowId === "number" && typeof at === "number" && windows.has(windowId)) focusedAt.set(windowId, at);
    }
  }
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

function saved(): Record<string, unknown> {
  const windows: LentWindow[] = [...lent].map(([windowId, lentAt]) => ({ windowId, lentAt }));
  return { lent: windows, byBx: [...byBx], popups: [...popups], focusedAt: [...focusedAt] };
}

async function persist(): Promise<void> {
  await chrome.storage.session.set(saved());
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
  changed();
  return true;
}

/** Detach bx from a tab and tell the daemon; the tab stays open. */
async function release(tabId: number, reason: string): Promise<void> {
  if (!attached.delete(tabId)) return;
  forget(tabId);
  await chrome.debugger.detach({ tabId }).catch(() => undefined);
  send({ type: "detached", tabId, reason });
}

/** bx is off this tab: nothing the daemon said about it holds any more. */
function forget(tabId: number): void {
  readyTabs?.delete(tabId);
  stuckTabs.delete(tabId);
  for (const [id, at] of [...running]) if (at === tabId) running.delete(id);
  changed();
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
  forget(tabId);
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
    // A navigation also clears the tab's own badge and title.
    if (change.status !== undefined || change.url !== undefined || change.title !== undefined) changed();
    if (!lent.has(tab.windowId)) return;
    // A driven tab can be sent to one of Chrome's own pages without Chrome detaching it.
    if (change.url !== undefined && !drivable(change.url)) return release(tabId, "went to one of Chrome's own pages");
    if (change.url !== undefined || change.status === "complete" || change.discarded === false) await attach(tabId);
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
  changed();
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
    focusedAt.delete(windowId);
    windowWork.delete(windowId);
    if (lent.has(windowId)) await takeBack(windowId, "window closed");
    changed();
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
    disconnected();
    open?.close();
  }
  changed();
}

/** No daemon any more: nothing it said holds. */
function disconnected(): void {
  welcomed = false;
  readyTabs = null;
  stuckTabs.clear();
  running.clear();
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
      browserId,
    });
    sendWindows();
  };
  socket.onmessage = (event) => {
    if (typeof event.data === "string") void onDaemon(event.data);
  };
  socket.onclose = () => {
    if (ws !== socket) return;
    ws = null;
    disconnected();
    void (async () => {
      await detachAll("bx disconnected");
      if (lent.size > 0) {
        reconnectTimer = setTimeout(() => {
          reconnectTimer = null;
          connect();
        }, RECONNECT_MS);
      }
      changed();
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
        changed();
        return;
      }
      mismatch = null;
      welcomed = true;
      for (const windowId of lent.keys()) await attachWindow(windowId);
      send({ type: "ready" });
      changed();
      return;
    }
    case "reload": {
      // Once per version: a reload that doesn't bring it (another folder is loaded) must not loop.
      const { reloadedFor } = await chrome.storage.local.get("reloadedFor");
      if (reloadedFor === msg.version || msg.version === chrome.runtime.getManifest().version) return;
      await chrome.storage.local.set({ reloadedFor: msg.version, resume: { at: Date.now(), ...saved() } });
      chrome.runtime.reload();
      return;
    }
    case "tabs": {
      readyTabs = new Set(msg.ready);
      stuckTabs.clear();
      for (const tabId of msg.stuck) stuckTabs.add(tabId);
      changed();
      return;
    }
    case "activity": {
      if (msg.running) running.set(msg.id, msg.tabId);
      else running.delete(msg.id);
      const windowId = attached.get(msg.tabId)?.windowId;
      if (windowId !== undefined && msg.last) windowWork.set(windowId, { last: msg.last, endedAt: Date.now() });
      changed();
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
      const windowId = msg.windowId !== undefined && lent.has(msg.windowId) ? msg.windowId : homeWindow();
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
// What's true of each window: the toolbar button and Sal Widgets' panel
// ---------------------------------------------------------------------------

/** A window counts as working this long after its last command, so a burst of them doesn't flicker. */
const WORKING_TAIL_MS = 3000;
const PAINT_MS = 50;

interface Verdict {
  state: WindowState;
  why: string;
}

const BLOCKED = {
  own: "Chrome keeps extensions out of this page",
  stuck: "This tab isn't answering: close its alert or reload it",
  letGo: "bx let go of this tab",
  attach: "bx couldn't attach to this tab",
} as const;

/** What bx can do with this window right now, judged by the tab in front. Off, or ready, only when it's true. */
function judge(windowId: number, front: chrome.tabs.Tab | undefined): Verdict {
  if (!lent.has(windowId)) return { state: "off", why: "" };
  if (!welcomed) return { state: "waiting", why: "" };
  if (busyTabs(windowId) || Date.now() - (windowWork.get(windowId)?.endedAt ?? 0) < WORKING_TAIL_MS) return { state: "working", why: "" };
  const id = front?.id;
  if (!front || id === undefined) return { state: "waiting", why: "" };
  const url = front.pendingUrl || front.url;
  if (url && !drivable(url)) return { state: "blocked", why: BLOCKED.own };
  if (attached.has(id)) {
    if (stuckTabs.has(id)) return { state: "blocked", why: BLOCKED.stuck };
    // A daemon from before 0.2.0 never says which tabs answer.
    return readyTabs === null || readyTabs.has(id) ? { state: "ready", why: "" } : { state: "waiting", why: "" };
  }
  if (attaching.has(id)) return { state: "waiting", why: "" };
  if (released.has(id)) return { state: "blocked", why: BLOCKED.letGo };
  return { state: "blocked", why: BLOCKED.attach };
}

function busyTabs(windowId: number): boolean {
  for (const tabId of running.values()) if (attached.get(tabId)?.windowId === windowId) return true;
  return false;
}

let painting: ReturnType<typeof setTimeout> | null = null;
let tailTimer: ReturnType<typeof setTimeout> | null = null;
let answerBoard = false;
/** One paint at a time, so an older look at the windows never lands after a newer one. */
let painted: Promise<void> = Promise.resolve();

/** Something the button or the panel shows may have changed; a burst is painted once. */
function changed(opts: { answer?: boolean } = {}): void {
  if (opts.answer) answerBoard = true;
  painting ??= setTimeout(() => {
    painting = null;
    painted = painted.then(() => ready).then(paint).catch(() => undefined);
  }, PAINT_MS);
}

async function paint(): Promise<void> {
  const windows = await chrome.windows.getAll({ populate: true, windowTypes: ["normal", "popup"] });
  const rows: BoardWindow[] = [];
  let tail = 0;
  for (const window of windows) {
    const windowId = window.id;
    if (windowId === undefined || window.incognito) continue;
    const tabs = window.tabs ?? [];
    const front = tabs.find((t) => t.active);
    const verdict = judge(windowId, front);
    const work = windowWork.get(windowId);
    if (front?.id !== undefined) await button(front.id, verdict, work?.last);
    if (verdict.state === "working" && work) tail = Math.max(tail, work.endedAt + WORKING_TAIL_MS - Date.now());
    rows.push({
      windowId,
      title: front?.title ?? "",
      host: hostOf(front?.url),
      tabs: tabs.length,
      focusedAt: focusedAt.get(windowId) ?? 0,
      on: lent.has(windowId),
      onSince: lent.get(windowId) ?? 0,
      ...verdict,
      stuck: tabs
        .filter((t) => t.id !== undefined && attached.has(t.id) && stuckTabs.has(t.id))
        .map((t) => ({ title: t.title ?? "", host: hostOf(t.url) })),
      last: work?.last ?? null,
    });
  }
  // "working" ends by time alone: look again when it does.
  if (tailTimer) clearTimeout(tailTimer);
  tailTimer = tail > 0 ? setTimeout(() => changed(), tail + 10) : null;
  const force = answerBoard;
  answerBoard = false;
  board.send(
    {
      type: "state",
      v: 1,
      browser: { id: browserId, email, extension: chrome.runtime.getManifest().version },
      bx: mismatch ? "outdated" : welcomed ? "connected" : "idle",
      bxDetail: mismatch ?? "",
      windows: rows,
    },
    force,
  );
}

async function button(tabId: number, { state, why }: Verdict, last: CommandOutcome | undefined): Promise<void> {
  const look = mismatch && state !== "off" ? { text: "!", color: COLOR_BAD, title: mismatch } : BUTTON[state];
  const lines = [why === "" ? look.title : `On, but bx can't drive this tab. ${why}`];
  if (last && state !== "off") lines.push(`Last: ${last.summary}, ${last.ok ? "done" : "failed"} at ${new Date(last.at).toLocaleTimeString()}${last.by ? ` (${last.by})` : ""}`);
  await chrome.action.setBadgeText({ tabId, text: look.text }).catch(() => undefined);
  await chrome.action.setBadgeBackgroundColor({ tabId, color: look.color }).catch(() => undefined);
  await chrome.action.setTitle({ tabId, title: lines.join("\n") }).catch(() => undefined);
}

const BUTTON: Record<WindowState, { text: string; color: string; title: string }> = {
  off: { text: "", color: COLOR_ON, title: "Off. Click to let bx drive this window" },
  waiting: { text: "on", color: COLOR_WAIT, title: "On. No bx is running, so nothing is driving it. Click to turn off" },
  ready: { text: "on", color: COLOR_ON, title: "On. bx can drive this tab. Click to turn off" },
  working: { text: "run", color: COLOR_RUN, title: "bx is working in this window. Click to turn off" },
  blocked: { text: "!", color: COLOR_BAD, title: "On, but bx can't drive this tab" },
};

// ---------------------------------------------------------------------------
// Sal Widgets' panel: every window, each with a switch
// ---------------------------------------------------------------------------

const board = new Board({
  open: () => changed(),
  message: (msg) => {
    void ready.then(async () => {
      switch (msg.type) {
        case "set": {
          if (await windowExists(msg.windowId)) {
            if (msg.on && !lent.has(msg.windowId)) await lend(msg.windowId);
            if (!msg.on && lent.has(msg.windowId)) await takeBack(msg.windowId, "taken back");
          }
          changed({ answer: true });
          return;
        }
        case "focus": {
          const window = await chrome.windows.get(msg.windowId).catch(() => undefined);
          if (!window) return;
          await chrome.windows.update(msg.windowId, window.state === "minimized" ? { state: "normal", focused: true } : { focused: true });
          return;
        }
      }
    });
  },
});

async function windowExists(windowId: number): Promise<boolean> {
  return (await chrome.windows.get(windowId).catch(() => undefined)) !== undefined;
}

chrome.windows.onFocusChanged.addListener((windowId) => {
  if (windowId === chrome.windows.WINDOW_ID_NONE) return;
  void ready.then(async () => {
    focusedAt.set(windowId, Date.now());
    await persist();
    changed();
  });
});

chrome.windows.onCreated.addListener(() => {
  void ready.then(() => board.connect());
  changed();
});
chrome.tabs.onActivated.addListener(() => changed());
chrome.tabs.onDetached.addListener(() => changed());

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/** The site, for a page that has one: chrome://newtab doesn't. */
function hostOf(url: string | undefined): string {
  try {
    return url && /^https?:/.test(url) ? new URL(url).hostname : "";
  } catch {
    return "";
  }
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
    disconnected();
    open?.close();
    await refresh();
  },
  state: () => ({ lent: [...lent], attached: [...attached.keys()], welcomed, port }),
  windows: async () => (await chrome.windows.getAll()).map((w) => w.id),
  setBoardPort: (value: number) => ready.then(() => board.setPort(value)),
  button: async (windowId: number) => {
    const [front] = await chrome.tabs.query({ windowId, active: true });
    if (front?.id === undefined) return null;
    return { text: await chrome.action.getBadgeText({ tabId: front.id }), title: await chrome.action.getTitle({ tabId: front.id }) };
  },
};
Object.assign(globalThis, { bx: hooks });

void ready.then(() => {
  board.connect();
  changed();
});
