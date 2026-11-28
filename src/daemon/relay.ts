// `bx --chrome`: the relay between Playwright and the bx Chrome extension.
//
// One port (BRIDGE_PORT), two WebSocket paths:
//   /extension      one connection per Chrome profile that has a window lent
//                   to bx (Origin must be the pinned extension id)
//   /cdp/<token>    Playwright's connectOverCDP (in-process; token is random)
//
// To Playwright the relay is a whole browser holding only the lent tabs. It
// answers the browser-level CDP itself and forwards each tab's sessions to the
// extension, which runs them through chrome.debugger. Safety lives here: the
// relay never forwards Browser.close, and closing a tab bx did not open lets
// go of it instead (relayWire.ts closeTab).
//
// ⚠ Node runtime (daemon): node:* and ws only, no Bun.*, erasable TS only.

import { randomBytes } from "node:crypto";
import { createServer, type IncomingMessage, type Server } from "node:http";
import type { Duplex } from "node:stream";
import { WebSocket, WebSocketServer, type RawData } from "ws";
import type { ChromeBridgeStatus } from "../protocol.ts";
import {
  BRIDGE_PROTOCOL,
  CloseTabResultSchema,
  CreateTabResultSchema,
  EXTENSION_ID,
  ExtMsgSchema,
  type DaemonMsg,
  type ExtMsg,
  type LentWindow,
  type TargetInfo,
} from "./relayWire.ts";

/** Every lent tab shares one Playwright context; the real profile's id is not needed. */
const CONTEXT_ID = "bx-chrome";
const BROWSER_TARGET: TargetInfo = {
  targetId: "bx-chrome-browser",
  type: "browser",
  title: "",
  url: "",
  attached: true,
  canAccessOpener: false,
};

export interface RelayHello {
  protocol: number;
  version: string;
  userAgent: string;
}

interface Pending {
  resolve: (value: unknown) => void;
  reject: (err: Error) => void;
  /** For the slow-request log: what was asked of which tab, and when. */
  what: string;
  sentAt: number;
  warned: boolean;
}

/** How long the profiles that are ready wait for one that is still attaching. */
const ALL_READY_GRACE_MS = 3000;
/** A tab that hasn't answered for this long gets one log line (it holds up Playwright's connect). */
const SLOW_MS = 10_000;

interface ExtConn {
  id: number;
  ws: WebSocket;
  hello: RelayHello | null;
  windows: LentWindow[];
  /** Every lent tab attached since the last welcome/reattach. */
  ready: boolean;
  /** When the last welcome/reattach went out, for the attach timing in the log. */
  askedAt: number;
  nextId: number;
  pending: Map<number, Pending>;
  connectedAt: number;
}

interface RelayTab {
  sessionId: string;
  conn: ExtConn;
  tabId: number;
  windowId: number;
  targetInfo: TargetInfo;
  openerTabId: number | undefined;
  byBx: boolean;
  /** Told to Playwright (Target.attachedToTarget). */
  announced: boolean;
}

/** A Playwright → browser CDP message. */
interface PwMsg {
  id: number;
  method: string;
  params?: Record<string, unknown>;
  sessionId?: string;
}

export class RelayError extends Error {
  readonly code: "no_chrome" | "browser_launch_failed";
  constructor(code: "no_chrome" | "browser_launch_failed", message: string) {
    super(message);
    this.code = code;
  }
}

/** The protocol's shape: `bx --chrome status` prints it. */
export type RelayStatus = ChromeBridgeStatus;

export class Relay {
  readonly port: number;
  private readonly token = randomBytes(16).toString("hex");
  private readonly log: (line: string) => void;
  private server: Server | null = null;
  private readonly wss = new WebSocketServer({ noServer: true, maxPayload: 256 * 1024 * 1024 });
  private readonly conns = new Set<ExtConn>();
  private nextConnId = 1;
  private readonly tabs = new Map<string, RelayTab>();
  private readonly children = new Map<string, RelayTab>();
  private pw: WebSocket | null = null;
  private autoAttach = false;
  /** Target.attachToBrowserTarget sessions (Playwright's newCDPSession root): browser-level, like no session. */
  private readonly browserSessions = new Set<string>();
  /**
   * newCDPSession(page): chrome.debugger has one session per tab, so a second
   * session to a tab is an alias onto it. Commands go to the tab; the tab's
   * events go to every alias too. bx's own uses (screenshots, screencast,
   * metrics) are all safe to share.
   */
  private readonly aliases = new Map<string, { tab: RelayTab; parent: string | undefined }>();
  private nextSessionId = 1;
  private readonly waiters = new Set<() => void>();
  private closing = false;
  private slowTimer: ReturnType<typeof setInterval> | null = null;
  /** BX_RELAY_LOG=1: every Playwright command and how long the tab took to answer. */
  private readonly trace = process.env["BX_RELAY_LOG"] === "1";

  constructor(opts: { port: number; log: (line: string) => void }) {
    this.port = opts.port;
    this.log = opts.log;
  }

  get cdpUrl(): string {
    return `ws://127.0.0.1:${this.port}/cdp/${this.token}`;
  }

  async start(): Promise<void> {
    if (this.server) return;
    const server = createServer((_req, res) => {
      res.writeHead(404, { "content-type": "text/plain" });
      res.end("bx --chrome relay\n");
    });
    server.on("upgrade", (req, socket, head) => this.onUpgrade(req, socket, head));
    await new Promise<void>((resolve, reject) => {
      server.once("error", (err: NodeJS.ErrnoException) => {
        reject(
          err.code === "EADDRINUSE"
            ? new RelayError(
                "browser_launch_failed",
                `port ${this.port} is taken: another bx --chrome daemon (Windows or WSL) is running; stop it with bx --chrome stop`,
              )
            : err,
        );
      });
      server.listen(this.port, "127.0.0.1", () => resolve());
    });
    this.server = server;
    this.slowTimer = setInterval(() => this.watchSlow(), 2000);
    this.slowTimer.unref();
    this.log(`relay listening on 127.0.0.1:${this.port}`);
  }

  async close(): Promise<void> {
    // Set first: the Playwright close below must not ask the extension to reattach.
    this.closing = true;
    if (this.slowTimer) clearInterval(this.slowTimer);
    this.pw?.close();
    for (const conn of this.conns) conn.ws.close();
    const server = this.server;
    this.server = null;
    if (server) await new Promise<void>((resolve) => server.close(() => resolve()));
  }

  /**
   * Resolves once an extension has a window lent and its tabs attached.
   * Throws no_chrome (nothing lent, or no extension connected) or
   * chrome_extension_outdated.
   */
  async waitForLent(opts: { connectMs: number; readyMs: number }): Promise<void> {
    const started = Date.now();
    for (;;) {
      // Every connected profile that has lent something, not just the first: a profile still
      // attaching while Playwright connects can hold the connect up. A slow one gets a grace
      // period, then the ready ones go ahead without it.
      const lending = [...this.conns].filter((c) => c.hello && c.hello.protocol === BRIDGE_PROTOCOL && c.windows.length > 0);
      const ready = lending.filter((c) => c.ready).length;
      const elapsed = Date.now() - started;
      if (lending.length > 0 && ready === lending.length) return;
      if (ready > 0 && elapsed >= ALL_READY_GRACE_MS) return;
      const outdated = [...this.conns].find((c) => c.hello && c.hello.protocol !== BRIDGE_PROTOCOL);
      if (outdated?.hello && ready === 0) {
        throw new RelayError(
          "no_chrome",
          `the bx extension speaks protocol ${outdated.hello.protocol}, this bx ${BRIDGE_PROTOCOL}: run \`bx chrome install\`, then click reload on bx in chrome://extensions`,
        );
      }
      const anyConn = [...this.conns].some((c) => c.hello);
      const limit = ready > 0 ? ALL_READY_GRACE_MS : anyConn ? opts.readyMs : opts.connectMs;
      const left = limit - elapsed;
      if (left <= 0) {
        throw new RelayError(
          "no_chrome",
          anyConn
            ? "the bx extension is connected but no window is lent: click the bx button on the Chrome window bx may drive"
            : "no Chrome window is lent to bx: click the bx button in Chrome's toolbar on the window bx may drive (not installed yet? bx chrome install)",
        );
      }
      await new Promise<void>((resolve) => {
        const wake = (): void => {
          clearTimeout(timer);
          this.waiters.delete(wake);
          resolve();
        };
        const timer = setTimeout(wake, left);
        this.waiters.add(wake);
      });
    }
  }

  /** Tabs Playwright has been told about (its pages, internal ones included). */
  announcedTabs(): number {
    let n = 0;
    for (const tab of this.tabs.values()) if (tab.announced) n++;
    return n;
  }

  status(): RelayStatus {
    return {
      port: this.port,
      playwright: this.pw !== null,
      extensions: [...this.conns]
        .filter((c) => c.hello)
        .map((c) => ({
          version: c.hello?.version ?? "",
          protocol: c.hello?.protocol ?? 0,
          userAgent: c.hello?.userAgent ?? "",
          windows: c.windows.length,
          connectedAt: new Date(c.connectedAt).toISOString(),
        })),
      tabs: [...this.tabs.values()].map((t) => ({
        tabId: t.tabId,
        windowId: t.windowId,
        url: t.targetInfo.url,
        title: t.targetInfo.title,
        byBx: t.byBx,
      })),
    };
  }

  // -------------------------------------------------------------------------
  // Upgrades
  // -------------------------------------------------------------------------

  private onUpgrade(req: IncomingMessage, socket: Duplex, head: Buffer): void {
    // Node drops the server's error listener on an upgraded socket: a reset would end the daemon.
    socket.on("error", () => socket.destroy());
    const url = req.url ?? "";
    const origin = req.headers.origin;
    const refuse = (status: string): void => {
      socket.end(`HTTP/1.1 ${status}\r\nconnection: close\r\n\r\n`);
    };
    if (url === "/extension") {
      // Any web page can open a WebSocket to localhost; only bx's own extension may feed tabs in.
      if (origin !== `chrome-extension://${EXTENSION_ID}`) return refuse("403 Forbidden");
      this.wss.handleUpgrade(req, socket, head, (ws) => this.onExtension(ws));
      return;
    }
    if (url === `/cdp/${this.token}`) {
      // Playwright sends no Origin; a page in the browser always does.
      if (origin !== undefined) return refuse("403 Forbidden");
      this.wss.handleUpgrade(req, socket, head, (ws) => this.onPlaywright(ws));
      return;
    }
    refuse("404 Not Found");
  }

  private wake(): void {
    for (const waiter of [...this.waiters]) waiter();
  }

  // -------------------------------------------------------------------------
  // The extension side
  // -------------------------------------------------------------------------

  private onExtension(ws: WebSocket): void {
    const conn: ExtConn = {
      id: this.nextConnId++,
      ws,
      hello: null,
      windows: [],
      ready: false,
      askedAt: 0,
      nextId: 1,
      pending: new Map(),
      connectedAt: Date.now(),
    };
    this.conns.add(conn);
    ws.on("message", (data) => this.onExtMessage(conn, data));
    // A bad frame closes the socket; without a listener it would end the daemon.
    ws.on("error", (err) => this.log(`extension ${conn.id}: ${err.message}`));
    ws.on("close", () => {
      this.conns.delete(conn);
      for (const pending of conn.pending.values()) pending.reject(new Error("the bx extension disconnected"));
      conn.pending.clear();
      for (const tab of [...this.tabs.values()]) if (tab.conn === conn) this.dropTab(tab);
      this.log(`extension ${conn.id} disconnected`);
      this.wake();
    });
  }

  private onExtMessage(conn: ExtConn, data: RawData): void {
    let json: unknown;
    try {
      json = JSON.parse(rawText(data));
    } catch {
      return;
    }
    const parsed = ExtMsgSchema.safeParse(json);
    if (!parsed.success) {
      this.log(`extension ${conn.id}: bad message (${parsed.error.issues[0]?.message ?? "invalid"})`);
      return;
    }
    const msg: ExtMsg = parsed.data;
    switch (msg.type) {
      case "hello": {
        conn.hello = { protocol: msg.protocol, version: msg.version, userAgent: msg.userAgent };
        this.log(`extension ${conn.id} connected: v${msg.version}, protocol ${msg.protocol}`);
        conn.askedAt = Date.now();
        this.sendExt(conn, { type: "welcome", protocol: BRIDGE_PROTOCOL });
        this.wake();
        return;
      }
      case "windows":
        conn.windows = msg.windows;
        this.wake();
        return;
      case "ready": {
        conn.ready = true;
        let tabs = 0;
        for (const tab of this.tabs.values()) if (tab.conn === conn) tabs++;
        this.log(`extension ${conn.id} ready: ${tabs} tab${tabs === 1 ? "" : "s"} attached in ${Date.now() - conn.askedAt} ms`);
        this.wake();
        return;
      }
      case "attached": {
        const sessionId = `bx-${conn.id}-${msg.tabId}`;
        const stale = this.tabs.get(sessionId);
        if (stale) this.dropTab(stale);
        const opener = msg.openerTabId === undefined ? undefined : this.tabs.get(`bx-${conn.id}-${msg.openerTabId}`);
        const targetInfo: TargetInfo = { ...msg.targetInfo, browserContextId: CONTEXT_ID };
        if (opener) targetInfo.openerId = opener.targetInfo.targetId;
        const tab: RelayTab = {
          sessionId,
          conn,
          tabId: msg.tabId,
          windowId: msg.windowId,
          targetInfo,
          openerTabId: msg.openerTabId,
          byBx: msg.byBx,
          announced: false,
        };
        this.tabs.set(sessionId, tab);
        if (this.autoAttach) this.announce(tab);
        return;
      }
      case "detached": {
        const tab = this.tabs.get(`bx-${conn.id}-${msg.tabId}`);
        if (tab) this.dropTab(tab);
        return;
      }
      case "event": {
        const tab = this.tabs.get(`bx-${conn.id}-${msg.tabId}`);
        if (!tab) return;
        const params = isRecord(msg.params) ? msg.params : {};
        if (msg.method === "Target.attachedToTarget" && typeof params["sessionId"] === "string") {
          this.children.set(params["sessionId"], tab);
        } else if (msg.method === "Target.detachedFromTarget" && typeof params["sessionId"] === "string") {
          this.children.delete(params["sessionId"]);
        } else if (msg.method === "Page.frameNavigated" && msg.sessionId === undefined) {
          const frame = params["frame"];
          if (isRecord(frame) && frame["parentId"] === undefined && typeof frame["url"] === "string") {
            tab.targetInfo.url = frame["url"];
          }
        }
        this.sendPw({ method: msg.method, params, sessionId: msg.sessionId ?? tab.sessionId });
        if (msg.sessionId === undefined) {
          for (const [alias, entry] of this.aliases) if (entry.tab === tab) this.sendPw({ method: msg.method, params, sessionId: alias });
        }
        return;
      }
      case "result": {
        const pending = conn.pending.get(msg.id);
        if (!pending) return;
        conn.pending.delete(msg.id);
        if (msg.error !== undefined) pending.reject(new Error(msg.error));
        else pending.resolve(msg.result);
        return;
      }
    }
  }

  private sendExt(conn: ExtConn, msg: DaemonMsg): void {
    if (conn.ws.readyState === WebSocket.OPEN) conn.ws.send(JSON.stringify(msg));
  }

  private request(conn: ExtConn, build: (id: number) => DaemonMsg): Promise<unknown> {
    const id = conn.nextId++;
    return new Promise<unknown>((resolve, reject) => {
      if (conn.ws.readyState !== WebSocket.OPEN) {
        reject(new Error("the bx extension disconnected"));
        return;
      }
      const msg = build(id);
      const what = msg.type === "cdp" ? `${msg.method} on ${this.describeTab(conn, msg.tabId)}` : msg.type;
      conn.pending.set(id, { resolve, reject, what, sentAt: Date.now(), warned: false });
      conn.ws.send(JSON.stringify(msg));
    });
  }

  private describeTab(conn: ExtConn, tabId: number): string {
    const url = this.tabs.get(`bx-${conn.id}-${tabId}`)?.targetInfo.url ?? "";
    let host = "";
    try {
      host = new URL(url).host;
    } catch {
      host = url.slice(0, 40);
    }
    return `tab ${tabId}${host ? ` (${host})` : ""}`;
  }

  /** One line per request a tab sat on past SLOW_MS: names the tab that holds a connect up. */
  private watchSlow(): void {
    const now = Date.now();
    for (const conn of this.conns) {
      for (const pending of conn.pending.values()) {
        if (pending.warned || now - pending.sentAt < SLOW_MS) continue;
        pending.warned = true;
        this.log(`slow: extension ${conn.id} hasn't answered ${pending.what} for ${Math.round((now - pending.sentAt) / 1000)} s`);
      }
    }
  }

  private announce(tab: RelayTab): void {
    if (tab.announced || !this.pw) return;
    tab.announced = true;
    this.sendPw({
      method: "Target.attachedToTarget",
      params: { sessionId: tab.sessionId, targetInfo: tab.targetInfo, waitingForDebugger: false },
    });
  }

  private dropTab(tab: RelayTab): void {
    if (this.tabs.get(tab.sessionId) !== tab) return;
    this.tabs.delete(tab.sessionId);
    for (const [child, owner] of [...this.children]) if (owner === tab) this.children.delete(child);
    for (const [alias, entry] of [...this.aliases]) {
      if (entry.tab !== tab) continue;
      this.aliases.delete(alias);
      this.sendPw({
        method: "Target.detachedFromTarget",
        params: { sessionId: alias, targetId: tab.targetInfo.targetId },
        ...(entry.parent === undefined ? {} : { sessionId: entry.parent }),
      });
    }
    if (tab.announced) {
      this.sendPw({
        method: "Target.detachedFromTarget",
        params: { sessionId: tab.sessionId, targetId: tab.targetInfo.targetId },
      });
    }
  }

  // -------------------------------------------------------------------------
  // The Playwright side
  // -------------------------------------------------------------------------

  private onPlaywright(ws: WebSocket): void {
    if (this.pw) {
      ws.close(1008, "one Playwright connection at a time");
      return;
    }
    this.pw = ws;
    this.autoAttach = false;
    ws.on("message", (data) => {
      void this.onPwMessage(ws, data);
    });
    ws.on("error", (err) => this.log(`playwright connection: ${err.message}`));
    ws.on("close", () => {
      if (this.pw !== ws) return;
      this.pw = null;
      this.autoAttach = false;
      this.browserSessions.clear();
      this.aliases.clear();
      // The next connection gets fresh debugger sessions: no stale init scripts or bindings.
      for (const tab of this.tabs.values()) tab.announced = false;
      if (this.closing) return;
      for (const conn of this.conns) {
        conn.ready = false;
        conn.askedAt = Date.now();
        this.sendExt(conn, { type: "reattach" });
      }
    });
  }

  private sendPw(msg: Record<string, unknown>): void {
    if (this.pw && this.pw.readyState === WebSocket.OPEN) this.pw.send(JSON.stringify(msg));
  }

  private async onPwMessage(from: WebSocket, data: RawData): Promise<void> {
    let msg: PwMsg;
    try {
      const json: unknown = JSON.parse(rawText(data));
      if (!isRecord(json) || typeof json["id"] !== "number" || typeof json["method"] !== "string") return;
      msg = { id: json["id"], method: json["method"] };
      if (isRecord(json["params"])) msg.params = json["params"];
      if (typeof json["sessionId"] === "string") msg.sessionId = json["sessionId"];
    } catch {
      return;
    }
    // To the connection that asked: a late answer must not reach a newer one under a reused id.
    const reply = (body: { result: unknown } | { error: { code: number; message: string } }): void => {
      if (from.readyState !== WebSocket.OPEN) return;
      from.send(JSON.stringify({ id: msg.id, ...(msg.sessionId === undefined ? {} : { sessionId: msg.sessionId }), ...body }));
    };
    const started = Date.now();
    if (this.trace) this.log(`→ ${msg.id} ${msg.sessionId ?? "browser"} ${msg.method}`);
    try {
      const browserLevel = msg.sessionId === undefined || this.browserSessions.has(msg.sessionId);
      const result = browserLevel ? await this.browserCommand(msg) : await this.sessionCommand(msg, msg.sessionId ?? "");
      reply({ result: result ?? {} });
      if (this.trace) this.log(`← ${msg.id} ${msg.method} ok ${Date.now() - started}ms`);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      reply({ error: { code: -32000, message } });
      if (this.trace) this.log(`← ${msg.id} ${msg.method} error ${Date.now() - started}ms: ${message}`);
    }
  }

  /** Commands on a tab's own session or one of its children. */
  private async sessionCommand(msg: PwMsg, sessionId: string): Promise<unknown> {
    const tab = this.tabs.get(sessionId) ?? this.aliases.get(sessionId)?.tab;
    if (tab) {
      // Page.close skips the closeTab policy; route it through it.
      if (msg.method === "Page.close" || msg.method === "Target.closeTarget") return this.closeTab(tab);
      if (msg.method === "Browser.close") return {};
      return this.request(tab.conn, (id) => ({ type: "cdp", id, tabId: tab.tabId, method: msg.method, params: msg.params }));
    }
    const owner = this.children.get(sessionId);
    if (owner) {
      return this.request(owner.conn, (id) => ({
        type: "cdp",
        id,
        tabId: owner.tabId,
        sessionId,
        method: msg.method,
        params: msg.params,
      }));
    }
    throw new Error(`No session with given id: ${sessionId}`);
  }

  /** Browser-level CDP: answered here, never forwarded as is. */
  private async browserCommand(msg: PwMsg): Promise<unknown> {
    const params = msg.params ?? {};
    switch (msg.method) {
      case "Browser.getVersion": {
        const userAgent = [...this.conns].find((c) => c.hello)?.hello?.userAgent ?? "Mozilla/5.0 Chrome/0.0.0.0";
        const version = /Chrome\/([\d.]+)/.exec(userAgent)?.[1] ?? "0.0.0.0";
        return { protocolVersion: "1.3", product: `Chrome/${version}`, revision: "", userAgent, jsVersion: "" };
      }
      case "Target.setAutoAttach": {
        this.autoAttach = true;
        // Chrome reports the existing targets before it answers; do the same.
        for (const tab of this.tabs.values()) this.announce(tab);
        return {};
      }
      case "Target.getTargetInfo": {
        const targetId = params["targetId"];
        if (typeof targetId !== "string") return { targetInfo: BROWSER_TARGET };
        const tab = this.byTarget(targetId);
        if (!tab) throw new Error(`No target with given id: ${targetId}`);
        return { targetInfo: tab.targetInfo };
      }
      case "Target.getTargets":
        return { targetInfos: [...this.tabs.values()].map((t) => t.targetInfo) };
      case "Target.getBrowserContexts":
        return { browserContextIds: [] };
      case "Target.attachToBrowserTarget": {
        const sessionId = `bx-browser-${this.nextSessionId++}`;
        this.browserSessions.add(sessionId);
        return { sessionId };
      }
      case "Target.attachToTarget": {
        const targetId = params["targetId"];
        const tab = typeof targetId === "string" ? this.byTarget(targetId) : undefined;
        if (!tab) throw new Error(`No target with given id: ${String(targetId)}`);
        const sessionId = `bx-alias-${this.nextSessionId++}`;
        this.aliases.set(sessionId, { tab, parent: msg.sessionId });
        return { sessionId };
      }
      case "Target.setDiscoverTargets":
      case "Browser.setDownloadBehavior":
      case "Browser.grantPermissions":
      case "Browser.resetPermissions":
      case "Browser.setPermission":
      case "Browser.close":
        return {};
      case "Storage.getCookies":
        // Sal's cookies stay in Chrome; Playwright only reads them as a liveness probe here.
        return { cookies: [] };
      case "Target.createTarget":
        return this.createTarget(typeof params["url"] === "string" ? params["url"] : "about:blank");
      case "Target.closeTarget": {
        const targetId = params["targetId"];
        const tab = typeof targetId === "string" ? this.byTarget(targetId) : undefined;
        if (!tab) throw new Error(`No target with given id: ${String(targetId)}`);
        return this.closeTab(tab);
      }
      case "Target.activateTarget": {
        const targetId = params["targetId"];
        const tab = typeof targetId === "string" ? this.byTarget(targetId) : undefined;
        if (!tab) throw new Error(`No target with given id: ${String(targetId)}`);
        return this.request(tab.conn, (id) => ({ type: "cdp", id, tabId: tab.tabId, method: "Page.bringToFront" }));
      }
      case "Target.detachFromTarget": {
        const sessionId = params["sessionId"];
        if (typeof sessionId !== "string") return {};
        const alias = this.aliases.get(sessionId);
        if (alias) {
          this.aliases.delete(sessionId);
          this.sendPw({
            method: "Target.detachedFromTarget",
            params: { sessionId, targetId: alias.tab.targetInfo.targetId },
            ...(alias.parent === undefined ? {} : { sessionId: alias.parent }),
          });
          return {};
        }
        if (this.browserSessions.delete(sessionId)) return {};
        const tab = this.tabs.get(sessionId);
        if (tab) {
          await this.closeTab(tab, { letGo: true });
          return {};
        }
        const owner = this.children.get(sessionId);
        if (owner) {
          return this.request(owner.conn, (id) => ({
            type: "cdp",
            id,
            tabId: owner.tabId,
            method: "Target.detachFromTarget",
            params: { sessionId },
          }));
        }
        return {};
      }
      default:
        throw new Error(`bx --chrome: ${msg.method} is not available on a lent window`);
    }
  }

  private byTarget(targetId: string): RelayTab | undefined {
    for (const tab of this.tabs.values()) if (tab.targetInfo.targetId === targetId) return tab;
    return undefined;
  }

  /** A background tab in the newest lent window, across every connected profile. */
  private async createTarget(url: string): Promise<{ targetId: string }> {
    let best: { conn: ExtConn; lentAt: number } | undefined;
    for (const conn of this.conns) {
      for (const w of conn.windows) if (!best || w.lentAt > best.lentAt) best = { conn, lentAt: w.lentAt };
    }
    if (!best) throw new RelayError("no_chrome", "no Chrome window is lent to bx: click the bx button on the window bx may drive");
    const conn = best.conn;
    const raw = await this.request(conn, (id) => ({ type: "createTab", id, url }));
    const created = CreateTabResultSchema.parse(raw);
    // The extension sends "attached" before this answer, so the tab is known (and announced) by now.
    const tab = this.tabs.get(`bx-${conn.id}-${created.tabId}`);
    if (tab) this.announce(tab);
    return { targetId: created.targetId };
  }

  /**
   * bx-opened tabs close; Sal's tabs are only let go of and stay open (the
   * extension decides by its own record). letGo releases even a bx tab.
   */
  private async closeTab(tab: RelayTab, opts: { letGo?: boolean } = {}): Promise<{ success: boolean }> {
    const raw = await this.request(tab.conn, (id) => ({
      type: "closeTab",
      id,
      tabId: tab.tabId,
      ...(opts.letGo === true ? { letGo: true } : {}),
    }));
    CloseTabResultSchema.parse(raw);
    return { success: true };
  }
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function rawText(data: RawData): string {
  if (typeof data === "string") return data;
  if (Array.isArray(data)) return Buffer.concat(data).toString("utf8");
  if (data instanceof ArrayBuffer) return Buffer.from(data).toString("utf8");
  return data.toString("utf8");
}
