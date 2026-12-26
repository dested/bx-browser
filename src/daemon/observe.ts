// Console + network observation. One pair of ring buffers per session, shared
// across every page; each entry carries the tab that produced it and which of
// that tab's documents did (DocTracker), so `bx console` can answer for the page
// on screen and `--all` for everything since the daemon started.

import {
  BUDGET,
  type ConsoleEntry,
  type EntriesResult,
  type NetBodyResult,
  type NetEntry,
} from "../protocol.ts";
import type { ConsoleMessage, Page, Request, Response } from "playwright-core";

const TEXT_CAP = 400;
const URL_CAP = 200;
/** Responses whose bodies `netBody` can still fetch: the newest this many. */
const BODY_KEEP = 200;
/** What `bx net` shows without `all`: the requests an app's logic makes. */
const DEFAULT_NET_TYPES: ReadonlySet<string> = new Set(["document", "xhr", "fetch"]);

/** Fixed-capacity circular buffer. `length` is the monotonic push count, not the size. */
export class RingBuffer<T> {
  private readonly slots: (T | undefined)[];
  private pushed = 0;
  private readonly cap: number;

  constructor(cap: number) {
    this.cap = Math.max(1, cap);
    this.slots = new Array<T | undefined>(this.cap);
  }

  push(item: T): void {
    this.slots[this.pushed % this.cap] = item;
    this.pushed++;
  }

  /** Entries kept right now. */
  get size(): number {
    return Math.min(this.pushed, this.cap);
  }

  toArray(): T[] {
    return this.since(0);
  }

  /** Entries pushed after `mark`, minus any already evicted. */
  since(mark: number): T[] {
    const from = Math.max(mark, this.pushed - this.size);
    const out: T[] = [];
    for (let i = from; i < this.pushed; i++) {
      const item = this.slots[i % this.cap];
      if (item !== undefined) out.push(item);
    }
    return out;
  }

  get length(): number {
    return this.pushed;
  }
}

/**
 * Response handles for `netBody`, keyed by NetEntry id. Weak, and only the
 * newest BODY_KEEP: a body is fetched on demand from Chrome while its page
 * lives, never copied into the daemon.
 */
export class ResponseStore {
  private nextId = 1;
  private readonly refs = new Map<number, WeakRef<Response>>();

  /** The id the next NetEntry gets. Every entry gets one, response or not. */
  take(): number {
    return this.nextId++;
  }

  keep(id: number, response: Response): void {
    this.refs.set(id, new WeakRef(response));
    // Map iteration is insertion order: the first key is the oldest.
    while (this.refs.size > BODY_KEEP) {
      const oldest = this.refs.keys().next();
      if (oldest.done === true) break;
      this.refs.delete(oldest.value);
    }
  }

  get(id: number): Response | undefined {
    return this.refs.get(id)?.deref();
  }

  get kept(): number {
    return this.refs.size;
  }
}

/** A URL whose document can't have been reached by pushState from `prev`. */
function otherDocument(prev: string, url: string): boolean {
  try {
    const a = new URL(prev);
    const b = new URL(url);
    // data:, about: and blob: pages have no history API to change their URL with.
    return a.protocol !== b.protocol || a.host !== b.host || !/^(https?|file):$/.test(b.protocol);
  } catch {
    return true;
  }
}

/**
 * Numbers a tab's documents, so an entry can say which page it came from. A new
 * page counts from its commit, not from the request that asks for it: until
 * then the old page is still running and logging. The page request itself, and
 * a request the old page made, keep the document they belong to.
 */
export class DocTracker {
  private last = 0;
  private url: string;
  /** The page load under way; `answered` once its response is in (redirects reset it). */
  private pending: { doc: number; answered: boolean } | null = null;
  /** The document on screen. */
  current = 0;

  constructor(url: string) {
    this.url = url;
  }

  /** The main frame asked for a page; `redirected`: this is a later hop of the same load. */
  requested(redirected: boolean): number {
    if (redirected && this.pending !== null) this.pending.answered = false;
    else this.pending = { doc: ++this.last, answered: false };
    return this.pending?.doc ?? this.current;
  }

  responded(): void {
    if (this.pending !== null) this.pending.answered = true;
  }

  /** The main frame's URL changed: a new page, or the same one through pushState or a #hash. */
  navigated(url: string): void {
    if (this.pending?.answered === true || otherDocument(this.url, url)) {
      this.current = this.pending?.doc ?? ++this.last;
      this.pending = null;
    }
    this.url = url;
  }
}

export interface Buffers {
  /** Each open tab's documents. A closed tab has none, so its entries count as earlier. */
  docs: Map<number, DocTracker>;
  console: RingBuffer<ConsoleEntry>;
  net: RingBuffer<NetEntry>;
  t0: number;
  /** Optional only so an older Buffers literal still type-checks; createBuffers sets it. */
  bodies?: ResponseStore;
}

export function createBuffers(): Buffers {
  return {
    docs: new Map(),
    console: new RingBuffer<ConsoleEntry>(BUDGET.RING_BUFFER_SIZE),
    net: new RingBuffer<NetEntry>(BUDGET.RING_BUFFER_SIZE),
    t0: Date.now(),
    bodies: new ResponseStore(),
  };
}

function bodiesOf(buffers: Buffers): ResponseStore {
  buffers.bodies ??= new ResponseStore();
  return buffers.bodies;
}

function consoleLevel(type: string): ConsoleEntry["level"] {
  switch (type) {
    case "warning":
      return "warn";
    case "error":
      return "error";
    case "info":
      return "info";
    case "log":
      return "log";
    default:
      return "log";
  }
}

/** `url:line` of a console message; for a failed load the URL is the resource itself. */
function messageSource(msg: ConsoleMessage): string | undefined {
  const { url, lineNumber } = msg.location();
  if (url === "") return undefined;
  const shown = url.slice(0, URL_CAP);
  // Chrome counts lines from 0; a resource that failed to load has none.
  return lineNumber > 0 || /\.[cm]?[jt]sx?(\?|$)/.test(url) ? `${shown}:${lineNumber + 1}` : shown;
}

/** `url:line` of the first stack frame that has one. */
export function errorSource(stack: string | undefined): string | undefined {
  const frame = /((?:https?|file):\/\/[^\s()]+?):(\d+):\d+/.exec(stack ?? "");
  return frame?.[1] === undefined ? undefined : `${frame[1].slice(0, URL_CAP)}:${frame[2]}`;
}

/** The page load a request is for, i.e. the main frame's own document. */
function isPageLoad(page: Page, req: Request): boolean {
  try {
    return req.isNavigationRequest() && req.frame() === page.mainFrame();
  } catch {
    // A service worker's request has no frame.
    return false;
  }
}

/** `tab` is the page's stable id; every entry it produces carries it. */
export function attachObservers(page: Page, buffers: Buffers, tab: number): void {
  const bodies = bodiesOf(buffers);
  const docs = new DocTracker(page.url());
  buffers.docs.set(tab, docs);
  page.on("close", () => buffers.docs.delete(tab));
  page.on("framenavigated", (frame) => {
    if (frame === page.mainFrame()) docs.navigated(frame.url());
  });

  const log = (level: ConsoleEntry["level"], text: string, source: string | undefined): void => {
    buffers.console.push({
      t: Date.now() - buffers.t0,
      tab,
      level,
      text: text.slice(0, TEXT_CAP),
      url: page.url(),
      ...(source === undefined ? {} : { source }),
      doc: docs.current,
    });
  };
  page.on("console", (msg) => log(consoleLevel(msg.type()), msg.text(), messageSource(msg)));
  page.on("pageerror", (err) => log("pageerror", err.message, errorSource(err.stack)));

  const docOf = (req: Request): number =>
    isPageLoad(page, req) ? docs.requested(req.redirectedFrom() !== null) : docs.current;
  const net = new NetTracker<Request, Response>(buffers, tab, (id, res) => bodies.keep(id, res), Date.now, docOf);
  page.on("request", (req) => net.onRequest(req));
  page.on("response", (res) => {
    net.onResponse(res);
    if (isPageLoad(page, res.request())) docs.responded();
  });
  page.on("requestfinished", (req) => net.onFinished(req));
  page.on("requestfailed", (req) => net.onFailed(req));
}

/** The slice of Playwright's Request that network bookkeeping reads (fakeable in tests). */
export interface NetRequest {
  method(): string;
  url(): string;
  resourceType(): string;
  timing(): { responseEnd: number };
  /** Playwright's: why a request that never got a response failed. */
  failure?(): { errorText: string } | null;
}
export interface NetResponse<R extends NetRequest> {
  status(): number;
  request(): R;
}

/**
 * One NetEntry per request, pushed when its response arrives (O1b): status,
 * headers and type are known then, and waiting for `requestfinished` made a
 * fetch whose body the page never reads show up 0.3–1.5 s late. Finishing or
 * failing updates the same entry in place (the ring holds the object), with
 * the full duration and the failed flag. A request that fails before any
 * response is pushed on `requestfailed`, status 0.
 */
export class NetTracker<Req extends NetRequest, Res extends NetResponse<Req>> {
  private readonly started = new WeakMap<Req, { at: number; doc: number | undefined }>();
  private readonly entries = new WeakMap<Req, NetEntry>();
  private readonly buffers: Buffers;
  private readonly tab: number | undefined;
  private readonly keep: (id: number, res: Res) => void;
  private readonly now: () => number;
  /** The document a request belongs to, asked once, when it starts. */
  private readonly docOf: (req: Req) => number | undefined;

  constructor(
    buffers: Buffers,
    tab: number | undefined,
    keep: (id: number, res: Res) => void,
    now: () => number = Date.now,
    docOf: (req: Req) => number | undefined = () => undefined,
  ) {
    this.buffers = buffers;
    this.tab = tab;
    this.keep = keep;
    this.now = now;
    this.docOf = docOf;
  }

  onRequest(req: Req): void {
    this.started.set(req, { at: this.now(), doc: this.docOf(req) });
  }

  onResponse(res: Res): void {
    try {
      const req = res.request();
      const status = res.status();
      const entry = this.push(req, status, status >= 400);
      this.keep(entry.id, res);
    } catch {
      // page torn down mid-flight; the entry is not worth surfacing
    }
  }

  onFinished(req: Req): void {
    try {
      const entry = this.entries.get(req);
      if (!entry) {
        // No response event seen (rare): record it now, as before O1b.
        this.push(req, 0, false).ms = this.duration(req);
        return;
      }
      entry.ms = this.duration(req);
    } catch {
      // page torn down mid-flight
    }
  }

  onFailed(req: Req): void {
    try {
      const entry = this.entries.get(req) ?? this.push(req, 0, true);
      entry.failed = true;
      const why = req.failure?.()?.errorText;
      if (why) entry.error = why;
      entry.ms = this.duration(req);
    } catch {
      // page torn down mid-flight
    }
  }

  private push(req: Req, status: number, failed: boolean): NetEntry & { id: number } {
    const doc = this.started.get(req)?.doc;
    const entry: NetEntry & { id: number } = {
      id: bodiesOf(this.buffers).take(),
      tab: this.tab,
      resourceType: req.resourceType(),
      t: this.now() - this.buffers.t0,
      method: req.method(),
      url: req.url().slice(0, URL_CAP),
      status,
      ms: this.elapsed(req),
      failed,
      ...(doc === undefined ? {} : { doc }),
    };
    this.entries.set(req, entry);
    this.buffers.net.push(entry);
    return entry;
  }

  private elapsed(req: Req): number {
    const t0 = this.started.get(req)?.at;
    return t0 === undefined ? 0 : Math.max(0, this.now() - t0);
  }

  /** Chrome's own responseEnd when it has one, else wall time since the request event. */
  private duration(req: Req): number {
    try {
      const end = req.timing().responseEnd;
      if (end > 0) return Math.round(end);
    } catch {
      // timing is unavailable for requests that never reached the network
    }
    return this.elapsed(req);
  }
}

function escapeRegExp(s: string): string {
  return s.replace(/[\\^$*+?.()|[\]{}]/g, "\\$&");
}

/** Case-insensitive; an invalid pattern matches as plain text instead of throwing. */
export function filterRegex(source: string): RegExp {
  try {
    return new RegExp(source, "i");
  } catch {
    return new RegExp(escapeRegExp(source), "i");
  }
}

/** Which entries a query is about. */
export interface EntryScope {
  /** Only this tab's; absent means every tab. */
  tab?: number;
  /** Only the document each tab has on screen. */
  page?: boolean;
}

/** Logged by, or asked for by, a document its tab has left; a closed tab has left them all. */
function isEarlier(e: { tab?: number; doc?: number }, docs: Buffers["docs"]): boolean {
  if (e.tab === undefined || e.doc === undefined) return false;
  const now = docs.get(e.tab);
  return now === undefined || e.doc < now.current;
}

/** Applies the scope and the entry cap, and counts what each of them left out. */
function scoped<T extends { tab?: number; doc?: number; earlier?: true }>(
  matched: T[],
  docs: Buffers["docs"],
  scope: EntryScope,
  cap: number,
  matters: (e: T) => boolean,
): EntriesResult<T> {
  const inside = matched.filter(
    (e) => (scope.tab === undefined || e.tab === scope.tab) && (scope.page !== true || !isEarlier(e, docs)),
  );
  // The newest, except that errors keep up to half the places: noise after them can't push them out.
  const kept = new Set(inside.filter(matters).slice(-Math.floor(cap / 2)));
  for (let i = inside.length - 1; i >= 0 && kept.size < cap; i--) {
    const e = inside[i];
    if (e) kept.add(e);
  }
  return {
    entries: inside.filter((e) => kept.has(e)).map((e) => (isEarlier(e, docs) ? { ...e, earlier: true } : e)),
    older: Math.max(0, inside.length - cap),
    elsewhere: matched.length - inside.length,
  };
}

export function queryConsole(
  buffers: Pick<Buffers, "console" | "docs">,
  opts: EntryScope & { all?: boolean; filter?: string },
): EntriesResult<ConsoleEntry> {
  let entries = buffers.console.toArray();
  if (!opts.all) {
    entries = entries.filter(
      (e) => e.level === "warn" || e.level === "error" || e.level === "pageerror",
    );
  }
  if (opts.filter !== undefined && opts.filter !== "") {
    const re = filterRegex(opts.filter);
    entries = entries.filter((e) => re.test(e.text) || (e.source !== undefined && re.test(e.source)));
  }
  return scoped(entries, buffers.docs, opts, BUDGET.CONSOLE_MAX_ENTRIES, (e) => e.level === "error" || e.level === "pageerror");
}

/** `all`: every resource type; otherwise documents, xhr and fetch only. */
export function queryNet(
  buffers: Pick<Buffers, "net" | "docs">,
  opts: EntryScope & { failed?: boolean; filter?: string; all?: boolean },
): EntriesResult<NetEntry> {
  let entries = buffers.net.toArray();
  if (!opts.all) {
    entries = entries.filter(
      (e) => e.resourceType === undefined || DEFAULT_NET_TYPES.has(e.resourceType),
    );
  }
  if (opts.failed) entries = entries.filter((e) => e.failed);
  if (opts.filter !== undefined && opts.filter !== "") {
    const re = filterRegex(opts.filter);
    entries = entries.filter((e) => re.test(e.url));
  }
  return scoped(entries, buffers.docs, opts, BUDGET.NET_MAX_ENTRIES, (e) => e.failed);
}

/** Content types whose bodies are text worth showing a model. */
function isTextual(contentType: string): boolean {
  const type = contentType.toLowerCase();
  return (
    type === "" ||
    type.startsWith("text/") ||
    /\b(json|javascript|ecmascript|xml|x-www-form-urlencoded|graphql|csv|svg)\b/.test(type)
  );
}

/** One NetEntry's response body, fetched from Chrome while its page still lives. */
export async function netBody(buffers: Buffers, id: number, from = 0): Promise<NetBodyResult> {
  const entry = buffers.net.toArray().find((e) => e.id === id);
  if (!entry) {
    throw { code: "bad_request", message: `no net entry ${id} (only the newest ${BUDGET.RING_BUFFER_SIZE} are kept) — run net again` };
  }
  const response = bodiesOf(buffers).get(id);
  if (!response) {
    throw {
      code: "no_page",
      message: entry.status === 0
        ? `net entry ${id} never got a response (${entry.failed ? "failed or aborted" : "no body"})`
        : `the body of net entry ${id} is gone (its page closed, or it is older than the newest ${BODY_KEEP})`,
    };
  }
  const contentType = response.headers()["content-type"] ?? "";
  if (!isTextual(contentType)) {
    throw { code: "bad_request", message: `net entry ${id} is ${contentType} — only text bodies are returned` };
  }
  let raw: Buffer;
  try {
    raw = await response.body();
  } catch {
    throw { code: "no_page", message: `the body of net entry ${id} is no longer available (the page navigated or closed)` };
  }
  const { text: body, ...part } = textPart(raw.toString("utf8"), from);
  return { id, url: response.url(), status: response.status(), contentType, body, ...part };
}

/** One budgeted part of a long text, and what the caller needs to ask for the next. */
export function textPart(whole: string, from = 0): { text: string; truncated: boolean; total: number; from?: number } {
  const text = whole.slice(from, from + BUDGET.TEXT_MAX_CHARS);
  return { text, truncated: from + text.length < whole.length, total: whole.length, ...(from > 0 ? { from } : {}) };
}

export function markConsole(buffer: RingBuffer<ConsoleEntry>): number {
  return buffer.length;
}

/** What a caller shows for an entry: Chrome's "Failed to load resource" doesn't say which one. */
function errorText(e: ConsoleEntry): string {
  return e.source !== undefined && e.text.startsWith("Failed to load resource") ? `${e.text} ${e.source}` : e.text;
}

/** `tab`: only errors from that tab (an action's own page). */
export function newErrorsSince(buffer: RingBuffer<ConsoleEntry>, mark: number, tab?: number): string[] {
  return buffer
    .since(mark)
    .filter((e) => e.level === "error" || e.level === "pageerror")
    .filter((e) => tab === undefined || e.tab === tab)
    .map(errorText);
}
