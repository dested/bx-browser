// The browser session: one persistent Chrome context per profile, lazily
// launched, plus the ref registry that makes `bx click 3` work.

import { AsyncLocalStorage } from "node:async_hooks";
import { readFileSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  BUDGET,
  BX_DIR_NAME,
  OPEN_WAIT_MS,
  EXTENSION_DIR,
  PROFILES_DIR,
  SNAPS_DIR,
  type ActionLogEntry,
  type ActionLogResult,
  type ActionDelta,
  type ActionResult,
  type UploadReport,
  type Cmd,
  type ConsoleEntry,
  type DebugPage,
  type DebugPageMetrics,
  type DebugResult,
  type DialogReport,
  type DriveResult,
  type El,
  type ElsResult,
  type EntriesResult,
  type ExpectResult,
  type JsResult,
  type NetBodyResult,
  type NetEntry,
  type CheckProblem,
  type CheckResult,
  type OpenResult,
  type PageInfo,
  type SnapResult,
  type StatusResult,
  type TabsResult,
  type Target,
  type TextResult,
  type ViewportResult,
} from "../protocol.ts";
import { formatDialog, formatStatus } from "../argv/format.ts";
import { parseTarget } from "../argv/target.ts";
import { ACTION_LOG_CAP, ActionLog } from "./actionLog.ts";
import { pageProblems } from "./check.ts";
import { untilSeen } from "./input.ts";
import { nearMatches, refCount, resolveTarget as resolveIn, scanEls } from "./resolve.ts";
import { type GpuChoice, GpuError, resolveGpu } from "./gpu.ts";
import { seedOsPasswordCheck } from "./osPassword.ts";
import { jsPollProgram, jsProgram, jsSyntaxError } from "./serialize.ts";
import {
  attachObservers,
  createBuffers,
  markConsole,
  netBody,
  newErrorsSince,
  queryConsole,
  queryNet,
  textPart,
  type Buffers,
} from "./observe.ts";
import { clearProfileLocks, describeClear } from "./orphans.ts";
import { recordingSlug } from "./record.ts";
import { checkFiles, fileInputs, giveFiles, inputFor, namedInputs, ONLY_INPUT, type FileInput } from "./upload.ts";
import { Relay, RelayError, type ChromeTabRef, type RelayStatus } from "./relay.ts";
import { BRIDGE_PORT, CHROME_PROFILE, type CommandOutcome } from "./relayWire.ts";
import type { Browser, BrowserContext, CDPSession, Dialog, ElementHandle, Locator, Page, Request } from "playwright-core";

type CmdOf<K extends Cmd["cmd"]> = Extract<Cmd, { cmd: K }>;
type ActionThen = NonNullable<CmdOf<"click">["then"]>;

/** An action command's `then`, `until`, dialog answers and timeout (A2); none for the rest. */
function actionExtras(cmd: Cmd | null): { then?: ActionThen; until?: string; timeoutMs?: number; accept?: boolean; answer?: string } {
  // Parsed commands omit absent keys, so each is looked up on its own.
  if (cmd === null) return {};
  return {
    accept: "accept" in cmd ? cmd.accept : undefined,
    answer: "answer" in cmd ? cmd.answer : undefined,
    then: "then" in cmd && cmd.cmd !== "open" ? cmd.then : undefined,
    until: "until" in cmd ? cmd.until : undefined,
    timeoutMs: "timeoutMs" in cmd ? cmd.timeoutMs : undefined,
  };
}

interface Resolved {
  locator: Locator;
  /** Replay-stable identity recorded at resolution time; never a ref. */
  stable: string;
}

interface Point {
  x: number;
  y: number;
}

/** Viewport point the coordinate verbs offset from; `stable` names the `in`. */
interface Origin extends Point {
  stable?: string;
}


/** What an action's perform step reports back to runAction. */
interface Performed {
  text: string;
  /** wait --js: what the expression ended up as, serialized. */
  value?: string;
}

// What a page gets until `bx viewport` says otherwise.
const DEFAULT_VIEW: ViewportResult = { width: 1280, height: 800, dpr: 1, touch: false };

// Adaptive settle (S1): quiet window and default cap.
const QUIET_MS = 50;
const SETTLE_CAP_MS = 1000;
const MODIFIER_KEYS = new Set(["Shift", "Control", "Alt", "Meta"]);
// The page's document was replaced (navigation) under an evaluate.
const CONTEXT_GONE = /Execution context was destroyed|Cannot find context/;
// goto's wording when the page navigated itself away before load.
const REDIRECTED_AWAY = /ERR_ABORTED|interrupted by another navigation|frame was detached/;
// open (R4): the URL must hold this long before the page counts as arrived.
const URL_QUIET_MS = 150;
const URL_SETTLE_CAP_MS = 3000;

function normalizeUrl(url: string): string {
  try {
    return new URL(url).href;
  } catch {
    return url;
  }
}

// Radix and shadcn dialogs carry role="dialog" alone: no <dialog>, no aria-modal.
const DIALOGS = 'dialog[open], [aria-modal="true"], [role="dialog"], [role="alertdialog"]';
// A2: what an action changed. New text in a live region is an alert; anything
// matching DIALOGS and visible is a dialog.
const DELTA_SPEC: DeltaSpec = {
  live: '[role="alert"], [role="status"], [aria-live]:not([aria-live="off"])',
  modal: DIALOGS,
  textMax: 200,
};
const DELTA_ALERTS_MAX = 3;

interface DeltaSpec {
  live: string;
  modal: string;
  textMax: number;
}

/** deltaStart's snapshot of the page before the action. */
interface DeltaBefore {
  dialog: boolean;
  live: string[];
}

/** The page after the action, read in settle's last evaluate. */
interface DeltaRead {
  /** Still deltaStart's document, so its observer saw every mutation. */
  same: boolean;
  added: number;
  removed: number;
  dialog: boolean;
  /** Live-region text seen during the action (same document) or present now (new one). */
  alerts: string[];
  focused: string | null;
}

/** In-page state from deltaStart to the read, kept on window.__bxDelta. */
interface DeltaState {
  observer: MutationObserver;
  added: number;
  removed: number;
  seen: Set<string>;
  hosts: Set<Element>;
}

/**
 * In-page, before the action: counts element nodes added and removed, and
 * notes the text of every live region the action touches as it happens, so a
 * toast that comes and goes inside the settle is still reported.
 */
function deltaStart(spec: DeltaSpec): DeltaBefore {
  const prior: unknown = Reflect.get(window, "__bxDelta");
  if (typeof prior === "object" && prior !== null && "observer" in prior && prior.observer instanceof MutationObserver) {
    prior.observer.disconnect();
  }
  const text = (el: Element): string =>
    el instanceof HTMLElement && el.checkVisibility() ? el.innerText.trim().replace(/\s+/g, " ").slice(0, spec.textMax) : "";
  const size = (n: Node): number => (n instanceof Element ? 1 + n.getElementsByTagName("*").length : 0);
  const seen = new Set<string>();
  const hosts = new Set<Element>();
  let added = 0;
  let removed = 0;
  const observer = new MutationObserver((records) => {
    const touched = new Set<Element>();
    for (const r of records) {
      for (const n of r.addedNodes) {
        added += size(n);
        if (!(n instanceof Element)) continue;
        if (n.matches(spec.live)) touched.add(n);
        for (const h of n.querySelectorAll(spec.live)) touched.add(h);
      }
      for (const n of r.removedNodes) removed += size(n);
      const host = (r.target instanceof Element ? r.target : r.target.parentElement)?.closest(spec.live);
      if (host) touched.add(host);
    }
    for (const h of touched) {
      hosts.add(h);
      const t = text(h);
      if (t) seen.add(t);
    }
    state.added = added;
    state.removed = removed;
  });
  const state: DeltaState = { observer, added, removed, seen, hosts };
  observer.observe(document.documentElement ?? document, { subtree: true, childList: true, characterData: true });
  Object.defineProperty(window, "__bxDelta", { value: state, configurable: true, enumerable: false, writable: true });
  // Nothing reads it after a minute; don't leave it observing forever.
  setTimeout(() => observer.disconnect(), 60_000);
  return {
    dialog: Array.from(document.querySelectorAll(spec.modal)).some((el) => el.checkVisibility()),
    live: Array.from(document.querySelectorAll(spec.live), text).filter((t) => t.length > 0),
  };
}

/**
 * In-page: resolves once no DOM mutation has happened for `quietMs`. Only
 * attributes that change what a user sees or can do count: an animation
 * rewriting `style` every frame would otherwise hold every action to the cap.
 * With `delta`, the result also carries what the action changed (A2), so the
 * after-read costs no extra evaluate.
 */
function domQuiet(o: {
  quietMs: number;
  capMs: number;
  delta: DeltaSpec | null;
}): Promise<{ quiet: boolean; title: string; read: DeltaRead | null }> {
  const readDelta = (spec: DeltaSpec): DeltaRead => {
    const text = (el: Element): string =>
      el instanceof HTMLElement && el.checkVisibility() ? el.innerText.trim().replace(/\s+/g, " ").slice(0, spec.textMax) : "";
    const isState = (v: unknown): v is DeltaState =>
      typeof v === "object" && v !== null && "observer" in v && v.observer instanceof MutationObserver;
    const state: unknown = Reflect.get(window, "__bxDelta");
    const alerts: string[] = [];
    if (isState(state)) {
      // Final text first ("Saved"), then what showed on the way ("Saving…").
      for (const h of state.hosts) if (h.isConnected) alerts.push(text(h));
      alerts.push(...state.seen);
    } else {
      for (const h of document.querySelectorAll(spec.live)) alerts.push(text(h));
    }
    return {
      same: isState(state),
      added: isState(state) ? state.added : 0,
      removed: isState(state) ? state.removed : 0,
      dialog: Array.from(document.querySelectorAll(spec.modal)).some((el) => el.checkVisibility()),
      alerts: alerts.filter((t) => t.length > 0),
      focused: focusedName(),
    };
  };
  // `role "name"` of the focused element; null when nothing is (body).
  const focusedName = (): string | null => {
    const el = document.activeElement;
    if (!el || el === document.body || el === document.documentElement) return null;
    const inputRoles: Record<string, string> = {
      checkbox: "checkbox",
      radio: "radio",
      button: "button",
      submit: "button",
      reset: "button",
      image: "button",
      range: "slider",
      search: "searchbox",
      number: "spinbutton",
    };
    const tag = el.tagName.toLowerCase();
    const implicit =
      el instanceof HTMLInputElement
        ? (inputRoles[el.type] ?? "textbox")
        : tag === "textarea"
          ? "textbox"
          : tag === "select"
            ? "combobox"
            : tag === "a" && el.hasAttribute("href")
              ? "link"
              : tag;
    const role = el.getAttribute("role") || implicit;
    const labelledBy = (el.getAttribute("aria-labelledby") ?? "")
      .split(/\s+/)
      .map((id) => (id ? (document.getElementById(id)?.textContent ?? "") : ""))
      .join(" ");
    const labels =
      el instanceof HTMLInputElement ||
      el instanceof HTMLTextAreaElement ||
      el instanceof HTMLSelectElement ||
      el instanceof HTMLButtonElement
        ? Array.from(el.labels ?? [], (l) => l.textContent ?? "").join(" ")
        : "";
    const own = el instanceof HTMLElement && !(el instanceof HTMLInputElement) && tag !== "textarea" ? el.innerText : "";
    const name =
      [el.getAttribute("aria-label"), labelledBy, labels, el.getAttribute("placeholder"), el.getAttribute("title"), own]
        .map((s) => (s ?? "").trim().replace(/\s+/g, " "))
        .find((s) => s.length > 0) ?? "";
    return name ? `${role} "${name.slice(0, 60)}"` : role;
  };
  return new Promise((resolve) => {
    const root = document.documentElement ?? document;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const finish = (quiet: boolean): void => {
      observer.disconnect();
      clearTimeout(timer);
      clearTimeout(cap);
      resolve({ quiet, title: document.title, read: o.delta ? readDelta(o.delta) : null });
    };
    const observer = new MutationObserver(() => {
      clearTimeout(timer);
      timer = setTimeout(finish, o.quietMs, true);
    });
    observer.observe(root, {
      subtree: true,
      childList: true,
      characterData: true,
      attributeFilter: [
        "class",
        "hidden",
        "open",
        "disabled",
        "aria-expanded",
        "aria-hidden",
        "aria-selected",
        "aria-checked",
        "aria-pressed",
        "aria-busy",
        "aria-disabled",
        "aria-modal",
      ],
    });
    timer = setTimeout(finish, o.quietMs, true);
    const cap = setTimeout(finish, o.capMs, false);
  });
}

type SelectKind =
  | { kind: "native"; options: { value: string; label: string }[] }
  | { kind: "listbox" }
  | { kind: "other" };

/** In-page: what `select` is dealing with, and a native select's options. */
function selectKind(el: Element): SelectKind {
  if (el instanceof HTMLSelectElement) {
    return {
      kind: "native",
      options: Array.from(el.options, (o) => ({ value: o.value, label: (o.label || o.text).trim() })),
    };
  }
  const role = el.getAttribute("role");
  if (role === "combobox" || role === "listbox") return { kind: "listbox" };
  if (el.tagName === "BUTTON" && el.getAttribute("aria-haspopup") === "listbox") return { kind: "listbox" };
  return { kind: "other" };
}

/**
 * In-page: marks the visible role=option named `want` (exact, then
 * case-insensitive) with a data-bx-option nonce; also returns the visible
 * option labels for the miss message.
 */
function markOption(want: string): { marker: string | null; labels: string[] } {
  const visible = Array.from(document.querySelectorAll('[role="option"]')).filter((el) => el.checkVisibility());
  const named = visible.map((el) => ({
    el,
    name: (el.getAttribute("aria-label") || el.textContent || "").trim().replace(/\s+/g, " "),
  }));
  const lower = want.trim().toLowerCase();
  const hit = named.find((o) => o.name === want) ?? named.find((o) => o.name.toLowerCase() === lower);
  const labels = named.map((o) => o.name);
  if (!hit) return { marker: null, labels };
  const marker = String(Date.now()) + String(Math.random()).slice(2, 8);
  hit.el.setAttribute("data-bx-option", marker);
  return { marker, labels };
}

function noOption(want: string, stable: string, labels: string[]): { code: "target_not_found"; message: string } {
  const listed = labels.slice(0, 10).map((l) => `"${l}"`).join(", ");
  const more = labels.length > 10 ? ` and ${labels.length - 10} more` : "";
  return {
    code: "target_not_found",
    message: labels.length
      ? `no option "${want}" in "${stable}"; options: ${listed}${more}`
      : `no option "${want}" in "${stable}"; it shows no options`,
  };
}

/**
 * In-page (C6, text --md): the rendered text under `root` as compact markdown:
 * `#` headings, `- ` list items, `[text](href)` links, a blank line between
 * blocks, everything else inline. Hidden subtrees are skipped; the walk stops
 * once `max` characters are out.
 */
function toMarkdown(root: Element, max: number): string {
  const SKIP = new Set(["script", "style", "noscript", "template", "svg", "canvas", "iframe", "head", "select", "option"]);
  const BLOCK = new Set([
    "address", "article", "aside", "blockquote", "body", "dd", "details", "dialog", "div", "dl", "dt", "fieldset",
    "figcaption", "figure", "footer", "form", "header", "hr", "main", "nav", "ol", "p", "section", "summary",
    "table", "tbody", "thead", "tfoot", "tr", "ul", "br",
  ]);
  // Inline controls whose text would otherwise run into the next word.
  const SPACED = new Set(["button", "label", "td", "th", "img", "input"]);
  const blocks: string[] = [];
  let size = 0;
  let line = "";
  let inLink = false;
  const flush = (): void => {
    // A list item keeps its nesting indent; a table row drops its last " | ".
    const indent = /^( *)- /.exec(line)?.[1] ?? "";
    const t = line.replace(/\s+/g, " ").trim().replace(/\s*\|$/, "");
    line = "";
    if (t.length === 0 || /^(#+|-)$/.test(t)) return;
    blocks.push(indent + t);
    size += indent.length + t.length + 2;
  };
  const hrefOf = (a: HTMLAnchorElement): string | null => {
    const raw = a.getAttribute("href") ?? "";
    if (raw === "" || raw.startsWith("javascript:")) return null;
    try {
      const url = new URL(a.href);
      return url.origin === location.origin ? `${url.pathname}${url.search}${url.hash}` : url.href;
    } catch {
      return raw;
    }
  };
  const walk = (node: Node, depth: number): void => {
    if (size > max) return;
    if (node.nodeType === Node.TEXT_NODE) {
      line += node.textContent ?? "";
      return;
    }
    if (!(node instanceof HTMLElement)) return;
    const tag = node.tagName.toLowerCase();
    if (SKIP.has(tag)) return;
    // display: contents has no box of its own, but its children render.
    if (!node.checkVisibility() && getComputedStyle(node).display !== "contents") return;
    const role = node.getAttribute("role");
    const heading = /^h[1-6]$/.test(tag) ? Number(tag.slice(1)) : role === "heading" ? Number(node.getAttribute("aria-level") ?? "2") || 2 : 0;
    const kids = (d: number): void => {
      for (const child of node.childNodes) walk(child, d);
    };
    if (inLink) {
      kids(depth);
      line += " ";
      return;
    }
    if (tag === "a" && node instanceof HTMLAnchorElement && hrefOf(node) !== null) {
      const start = line.length;
      inLink = true;
      kids(depth);
      inLink = false;
      const inner = line.slice(start).replace(/\s+/g, " ").trim();
      line = line.slice(0, start) + (inner ? ` [${inner}](${hrefOf(node)}) ` : " ");
      return;
    }
    if (heading > 0) {
      flush();
      line = `${"#".repeat(Math.min(6, heading))} `;
      kids(depth);
      flush();
      return;
    }
    if (tag === "li" || role === "listitem") {
      flush();
      line = `${"  ".repeat(depth)}- `;
      kids(depth + 1);
      flush();
      return;
    }
    if (tag === "pre") {
      flush();
      const code = `\`\`\`\n${node.innerText.replace(/\n+$/, "")}\n\`\`\``;
      blocks.push(code);
      size += code.length + 2;
      return;
    }
    if (BLOCK.has(tag)) {
      flush();
      kids(depth);
      flush();
      return;
    }
    if (SPACED.has(tag)) line += " ";
    if (tag === "img") line += node.getAttribute("alt") ?? "";
    kids(depth);
    if (SPACED.has(tag)) line += tag === "td" || tag === "th" ? " | " : " ";
  };
  walk(root, 0);
  flush();
  // List items sit one per line; any other boundary is a blank line.
  let text = "";
  blocks.forEach((b, i) => {
    const prev = blocks[i - 1];
    const tight = prev !== undefined && /^\s*- /.test(prev) && /^\s*- /.test(b);
    text += i === 0 ? b : tight ? `\n${b}` : `\n\n${b}`;
  });
  return text;
}

/** In-page: is this dialog on screen, and is it the outermost one there? */
function dialogShown(el: Element, dialogs: string): boolean {
  if (!el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) return false;
  if (el.closest('[aria-hidden="true"], [inert]') !== null) return false;
  if (el.parentElement?.closest(dialogs)?.checkVisibility() === true) return false;
  const r = el.getBoundingClientRect();
  // Off-canvas drawers keep their role while closed.
  return r.width > 0 && r.height > 0 && r.top < innerHeight && r.bottom > 0 && r.left < innerWidth && r.right > 0;
}
// A page's whole text is read up to here, then handed out TEXT_MAX_CHARS at a time.
const TEXT_READ_MAX = 2_000_000;

/**
 * In-page (K1): the viewport point to click `el` at, or null when a plain
 * mouse click there might miss: not visible, disabled, it or an ancestor is
 * animating, its center is off screen or under another element, or it sits
 * in a frame (frame coordinates are not page coordinates).
 */
function clickPoint(el: Element): { x: number; y: number } | null {
  if (window !== window.top) return null;
  // Zoomed out to fit (a page too wide for a phone): these are not the mouse's coordinates.
  if (window.visualViewport && window.visualViewport.scale !== 1) return null;
  // The parent, or the shadow host when n is a shadow root's top element.
  const up = (n: Element): Element | null => {
    if (n.parentElement) return n.parentElement;
    const root = n.getRootNode();
    return root instanceof ShadowRoot ? root.host : null;
  };
  if (!el.isConnected || !el.checkVisibility()) return null;
  if (("disabled" in el && el.disabled === true) || el.getAttribute("aria-disabled") === "true") return null;
  // A finished animation no longer moves anything; a running or paused one might.
  for (let n: Element | null = el; n; n = up(n)) {
    if (n.getAnimations({ subtree: false }).some((a) => a.playState !== "finished")) return null;
  }
  // The first line box: a link that wraps has no ink at its bounding-box center.
  const box = Array.from(el.getClientRects()).find((r) => r.width > 0 && r.height > 0);
  if (!box) return null;
  const x = box.left + box.width / 2;
  const y = box.top + box.height / 2;
  if (x < 0 || y < 0 || x >= window.innerWidth || y >= window.innerHeight) return null;
  let hit = document.elementFromPoint(x, y);
  while (hit?.shadowRoot) {
    const inner = hit.shadowRoot.elementFromPoint(x, y);
    if (!inner || inner === hit) break;
    hit = inner;
  }
  // The hit must be el or inside it, crossing shadow boundaries upward.
  for (let n: Element | null = hit; n; n = up(n)) {
    if (n === el) return { x, y };
  }
  return null;
}

// wait --idle: how long the network and DOM must both stay quiet.
const IDLE_MS = 500;
// Requests that stay open by design never count against idle.
const LONG_LIVED = new Set(["eventsource", "websocket"]);

/** Every request a page has in flight (wait --idle), kept from track(). */
interface PageNet {
  open: Set<Request>;
  /** Date.now() of the last start or finish. */
  lastChange: number;
}

function waitTimeout(what: string, timeout: number): { code: "timeout"; message: string } {
  return { code: "timeout", message: `${what} within ${timeout} ms` };
}

/** A resolution miss: the target isn't on the page (or its ref went stale). */
function isMiss(err: unknown): boolean {
  const code = codeOf(err);
  return code === "target_not_found" || code === "stale_ref";
}

function codeOf(err: unknown): unknown {
  return typeof err === "object" && err !== null && "code" in err ? err.code : undefined;
}

function isTimeout(err: unknown): boolean {
  return codeOf(err) === "timeout";
}

/** Pixel size of a PNG or JPEG, read from its header. */
function imageSize(buf: Buffer): { width: number; height: number } {
  if (buf.length > 24 && buf.readUInt32BE(0) === 0x89504e47) {
    return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
  }
  // JPEG: walk the segments to the frame header (SOF0..SOF15 bar DHT/JPG/DAC).
  let i = 2;
  while (i + 9 < buf.length && buf[i] === 0xff) {
    const marker = buf[i + 1] ?? 0;
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return { width: buf.readUInt16BE(i + 7), height: buf.readUInt16BE(i + 5) };
    }
    i += 2 + buf.readUInt16BE(i + 2);
  }
  return { width: 0, height: 0 };
}

/** fetch/XHR requests a page starts while an action runs. */
interface RequestWatch {
  inFlight(): number;
  /** Date.now() of the last start or finish; 0 when nothing happened. */
  lastChange(): number;
  /** Resolves when nothing is in flight, or after `ms`. */
  drained(ms: number): Promise<void>;
  stop(): void;
}

function watchRequests(page: Page): RequestWatch {
  const open = new Set<Request>();
  let lastChange = 0;
  let wake: (() => void) | null = null;
  const onRequest = (r: Request): void => {
    const type = r.resourceType();
    if (type !== "fetch" && type !== "xhr") return;
    open.add(r);
    lastChange = Date.now();
  };
  const onDone = (r: Request): void => {
    if (!open.delete(r)) return;
    lastChange = Date.now();
    if (open.size === 0 && wake) wake();
  };
  page.on("request", onRequest);
  page.on("requestfinished", onDone);
  page.on("requestfailed", onDone);
  return {
    inFlight: () => open.size,
    lastChange: () => lastChange,
    drained: (ms) =>
      open.size === 0
        ? Promise.resolve()
        : new Promise((resolve) => {
            const timer = setTimeout(done, ms);
            function done(): void {
              clearTimeout(timer);
              wake = null;
              resolve();
            }
            wake = done;
          }),
    stop: () => {
      page.off("request", onRequest);
      page.off("requestfinished", onDone);
      page.off("requestfailed", onDone);
    },
  };
}
// What fill can type into (C4): text-like inputs, textareas, contenteditable.
const FILLABLE = [
  `input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=submit]):not([type=button])` +
    `:not([type=image]):not([type=reset]):not([type=file]):not([type=range]):not([type=color])`,
  "textarea",
  '[contenteditable=""]',
  '[contenteditable="true"]',
].join(", ");
const REDACTED_MARK = "•••";
const HAS_SCHEME = /^[a-z][a-z0-9+.-]*:\/\//i;
/** The version `bx chrome install` left in ~/.bx/extension (BX_EXTENSION_DIR), or null. */
function installedExtensionVersion(): string | null {
  try {
    const dir = process.env["BX_EXTENSION_DIR"] ?? path.join(os.homedir(), BX_DIR_NAME, EXTENSION_DIR);
    const manifest: unknown = JSON.parse(readFileSync(path.join(dir, "manifest.json"), "utf8"));
    const version = typeof manifest === "object" && manifest !== null && "version" in manifest ? manifest.version : null;
    return typeof version === "string" ? version : null;
  } catch {
    return null;
  }
}

/** --chrome: how long after the relay announces a tab Playwright may take to open its page. */
const PAGE_OPEN_MS = 2000;
const OPAQUE_SCHEME = /^(about|data|file|chrome|blob):/i;

function isSelectorish(value: string): boolean {
  return (
    /^[#.[]/.test(value) ||
    value.startsWith("//") ||
    value.startsWith("css=") ||
    value.startsWith("xpath=")
  );
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function stamp(d: Date): string {
  const p = (n: number): string => String(n).padStart(2, "0");
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

export interface SessionOptions {
  profile: string;
  headless: boolean;
  /** --gpu: resolved to an adapter LUID at every launch (daemon/gpu.ts). */
  gpu?: string;
  /** --chrome-arg / BX_CHROME_ARGS: extra Chrome switches, passed as given. */
  chromeArgs?: string[];
  /** --sound: launch without Playwright's headless --mute-audio. */
  sound?: boolean;
}

/**
 * What the command in flight is doing, per request (R3). The daemon names the
 * last label when a command outruns its deadline.
 */
export const steps = new AsyncLocalStorage<{ label: string }>();

function step(label: string): void {
  const current = steps.getStore();
  if (current) current.label = label;
}

// Playwright's wording when the page, context or whole browser is gone.
const CLOSED_ERROR = /Target page, context or browser has been closed|Browser has been closed/;
// Chrome's refusal when another process still holds the profile.
const PROFILE_IN_USE = /Opening in existing browser session|ProcessSingleton|profile (is )?(already )?in use/i;

function errorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (typeof err === "object" && err !== null && "message" in err) return String(err.message);
  return String(err);
}

/** The same error with `note` after its message. */
function withNote(err: unknown, note: string): unknown {
  if (note === "") return err;
  if (err instanceof Error) {
    err.message = `${err.message}\n${note}`;
    return err;
  }
  return typeof err === "object" && err !== null ? { ...err, message: `${errorMessage(err)}\n${note}` } : `${String(err)}\n${note}`;
}

export class Session {
  readonly profile: string;
  readonly headless: boolean;
  readonly gpu: string | undefined;
  readonly chromeArgs: string[];
  readonly sound: boolean;
  /** The adapter the last launch pinned for --gpu, and the switch that did it. */
  private gpuChoice: GpuChoice | null = null;
  private readonly profileDir: string;
  private readonly snapsDir: string;
  /**
   * `bx --chrome`: no Chrome of our own. The relay stands in for a browser that
   * holds only the windows Sal lent through the bx extension (relay.ts).
   */
  readonly chrome: boolean;
  private relay: Relay | null = null;
  private browser: Browser | null = null;
  /**
   * --chrome: pages bx opened (and popups they opened). Every other page is
   * Sal's own tab, where a JS dialog is left for him instead of Playwright's
   * auto-dismiss (a "Leave site?" on unsaved work, his confirm()s).
   */
  private readonly bxOpened = new WeakSet<Page>();
  /** Dialogs each page opened that no result has reported yet. */
  private readonly dialogs = new WeakMap<Page, DialogReport[]>();
  /** How the action running on a page wants its dialogs answered (--accept, --answer). */
  private readonly dialogAnswers = new WeakMap<Page, { accept?: boolean | undefined; answer?: string | undefined }>();
  /** The last page load each tab's main frame got an answer for. */
  private readonly pageLoads = new WeakMap<Page, { status: number }>();
  /** `bx viewport` without a pin: what tabs opened from now on start with. */
  private view = DEFAULT_VIEW;
  /** Each tab's own `bx viewport`; absent means it never had one. */
  private readonly views = new WeakMap<Page, ViewportResult>();
  /** Screenshot pixels per CSS pixel at scale 1, where Chrome gives more than one (a scaled display). */
  private readonly snapPixels = new WeakMap<Page, number>();
  private context: BrowserContext | null = null;
  /** In-flight launch, shared so concurrent commands start one browser. */
  private launching: Promise<BrowserContext> | null = null;
  /** The browser closed under us (crash, window closed, process killed). */
  private dead = false;
  /** Self-heal relaunches since daemon start; the daemon diffs it per command. */
  relaunches = 0;
  /** Tab ids below this belonged to a browser that died. */
  private lostBelow = 0;
  /**
   * Where unpinned commands go, held by identity (O2): opening or closing
   * other tabs never shifts it. A new page takes it only when the active page
   * opened it (see onNewPage); null means "fall back to the newest page".
   */
  private active: Page | null = null;
  /** Told after every change of `active`; record.ts --follow re-targets on it. */
  private readonly activeListeners = new Set<() => void>();
  private readonly openers = new WeakMap<Page, Page>();
  /** onNewPage's opener check per page; an action awaits it before reporting newTab. */
  private readonly activation = new WeakMap<Page, Promise<void>>();
  /**
   * bx's own pages (K7: recording's distill harness). Invisible to tabs,
   * indexes, the active slot, popups, deltas and console/net capture.
   */
  private readonly internal = new WeakSet<Page>();
  /** openInternalPage calls waiting for the context to announce their page. */
  private readonly internalClaims: Array<(page: Page) => void> = [];
  private nextPageId = 1;
  private readonly pageIds = new WeakMap<Page, number>();
  /** Per-page title (S6): navigation events and settle() keep it current. */
  private readonly titles = new Map<number, string>();
  /** Capped; record.ts holds it during a recording (see actionLog.ts). */
  readonly actions = new ActionLog();
  private readonly buffers: Buffers;
  private readonly startedAt = Date.now();
  /** Opened on the first /debug read of a page, never by ordinary commands. */
  private readonly metricSessions = new WeakMap<Page, Promise<CDPSession>>();
  /** --chrome: each page's CDP target id (targetIdOf). */
  private readonly targetIds = new WeakMap<Page, Promise<string | null>>();
  /** In-flight requests per page, for wait --idle. */
  private readonly pageNet = new WeakMap<Page, PageNet>();
  /** Snapshot capture sessions (S4), separate from /debug's metric sessions. */
  private readonly snapSessions = new WeakMap<Page, Promise<CDPSession>>();

  constructor(opts: SessionOptions) {
    this.profile = opts.profile;
    this.headless = opts.headless;
    this.gpu = opts.gpu;
    this.chromeArgs = opts.chromeArgs ?? [];
    this.sound = opts.sound ?? false;
    this.chrome = opts.profile === CHROME_PROFILE;
    const bx = path.join(os.homedir(), BX_DIR_NAME);
    this.profileDir = path.join(bx, PROFILES_DIR, opts.profile);
    this.snapsDir = path.join(bx, SNAPS_DIR);
    this.buffers = createBuffers();
  }

  get browserRunning(): boolean {
    return this.context !== null && !this.dead;
  }

  /** The active page's tab id without touching the page (log lines). */
  get activeTabId(): number | undefined {
    const page = this.activePage();
    return page ? this.pageId(page) : undefined;
  }

  /** The active page, re-picked (newest page) when it closed or never was. */
  private activePage(): Page | undefined {
    const pages = this.userPages();
    if (this.active && !this.active.isClosed() && pages.includes(this.active)) return this.active;
    const fallback = pages[pages.length - 1];
    this.setActive(fallback ?? null);
    return fallback;
  }

  /** Every write of the active slot goes through here so listeners hear it. */
  private setActive(page: Page | null): void {
    if (this.active === page) return;
    this.active = page;
    const failed = (err: unknown): void => {
      console.log(`[${new Date().toISOString()}] active-tab listener failed: ${errorMessage(err)}`);
    };
    for (const listener of this.activeListeners) {
      try {
        // An async listener's rejection would otherwise be unhandled and end the daemon.
        const out: unknown = listener();
        if (out instanceof Promise) out.catch(failed);
      } catch (err) {
        failed(err);
      }
    }
  }

  /**
   * Calls `listener` after the active tab changes (tab select, a popup taking
   * over, a close falling back). Read `activeTabId` inside it. Returns the
   * unsubscribe.
   */
  onActiveChange(listener: () => void): () => void {
    this.activeListeners.add(listener);
    return () => {
      this.activeListeners.delete(listener);
    };
  }

  // -------------------------------------------------------------------------
  // Browser lifecycle
  // -------------------------------------------------------------------------

  /**
   * K2: start the browser while the client is still polling for the run file
   * and posting its first command. A failed launch is left for that command,
   * which launches again and reports the error.
   */
  prewarm(): void {
    this.ensureContext().catch(() => undefined);
  }

  private async ensureContext(): Promise<BrowserContext> {
    if (this.context) {
      if (this.chrome) await this.chromeSettled(this.context);
      return this.context;
    }
    step(this.dead ? "relaunch browser" : "launch browser");
    if (!this.launching) {
      this.launching = (this.dead ? this.relaunchDead() : this.boot()).finally(() => {
        this.launching = null;
      });
    }
    return this.launching;
  }

  private async boot(): Promise<BrowserContext> {
    try {
      return await this.launch();
    } catch (err) {
      if (err instanceof GpuError) throw { code: "browser_launch_failed", message: err.message };
      if (err instanceof RelayError) throw { code: err.code, message: err.message };
      if (this.chrome) throw { code: "browser_launch_failed", message: `bx --chrome could not attach: ${errorMessage(err)}` };
      throw {
        code: "browser_launch_failed",
        message: `${errorMessage(err)} — is another bx daemon using profile "${this.profile}"?`,
      };
    }
  }

  /**
   * Self-heal: the same path as boot, one blank page, nothing restored. Pages
   * and refs of the dead browser are gone; its pinned tab ids report as lost.
   */
  private async relaunchDead(): Promise<BrowserContext> {
    const lostBelow = this.nextPageId;
    let lastError = "";
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const context = await this.launch();
        if (this.userPages(context).length === 0) await this.openTab(context);
        this.dead = false;
        this.lostBelow = lostBelow;
        this.setActive(null);
        this.relaunches++;
        console.log(`[${new Date().toISOString()}] browser relaunched after it closed (${this.relaunches} so far)`);
        return context;
      } catch (err) {
        lastError = errorMessage(err);
      }
    }
    throw { code: "browser_dead", message: `the browser closed and relaunching it failed twice: ${lastError}` };
  }

  /**
   * The one launch path: boot and self-heal both come through here.
   * Seeds the OS-password check first, retries once after clearing stale
   * profile locks, and wires page tracking plus death detection.
   */
  private async launch(): Promise<BrowserContext> {
    if (this.chrome) return this.attachChrome();
    const { chromium } = await import("playwright-core");
    // Must precede every launch: a cold profile makes Chrome probe the Windows
    // password with a failed logon, and enough of those lock the account.
    console.log(`[${new Date().toISOString()}] ${seedOsPasswordCheck(this.profileDir)}`);
    // Re-read every launch: adapter LUIDs change across reboots and driver resets.
    if (this.gpu !== undefined) {
      this.gpuChoice = await resolveGpu(this.gpu);
      console.log(`[${new Date().toISOString()}] --gpu ${this.gpu}: ${this.gpuChoice.adapter.description} (${this.gpuChoice.arg})`);
    }
    const options = {
      channel: "chrome",
      // Playwright adds --no-sandbox unless this is true, and bx browses arbitrary sites.
      chromiumSandbox: true,
      headless: this.headless,
      viewport: { width: DEFAULT_VIEW.width, height: DEFAULT_VIEW.height },
      // 64 MB: an uncapped disk cache is most of a profile's ~84 MB.
      args: ["--disk-cache-size=67108864", ...(this.gpuChoice ? [this.gpuChoice.arg] : []), ...this.chromeArgs],
      ...(this.sound ? { ignoreDefaultArgs: ["--mute-audio"] } : {}),
    };
    let context: BrowserContext;
    try {
      context = await chromium.launchPersistentContext(this.profileDir, options);
    } catch (err) {
      if (!PROFILE_IN_USE.test(errorMessage(err))) throw err;
      // A dead daemon's Chrome still holds the profile: kill it, drop the locks, retry once.
      const cleared = await clearProfileLocks(this.profileDir, { selfPid: process.pid });
      console.log(`[${new Date().toISOString()}] ${describeClear(this.profileDir, cleared)}`);
      if (!cleared.cleared) throw err;
      context = await chromium.launchPersistentContext(this.profileDir, options);
    }
    this.context = context;
    for (const page of context.pages()) {
      this.track(page);
      await this.startView(page, this.view);
    }
    context.on("page", (page) => this.onNewPage(page));
    // Deliberate closes (shutdown) drop this.context
    // first, so only an unexpected close gets past the check.
    context.on("close", () => {
      if (this.context === context) this.markDead("browser context closed");
    });
    return context;
  }

  /**
   * --chrome's launch: start the relay (once), wait for a lent window, and
   * connect Playwright to it. Never starts, kills or relaunches Sal's Chrome;
   * seedOsPasswordCheck, --gpu and profile locks don't apply.
   */
  private async attachChrome(): Promise<BrowserContext> {
    if (!this.relay) {
      const port = Number(process.env["BX_CHROME_PORT"] ?? BRIDGE_PORT);
      const relay = new Relay({
        port: Number.isInteger(port) && port > 0 ? port : BRIDGE_PORT,
        log: (line) => console.log(`[${new Date().toISOString()}] ${line}`),
        installedVersion: installedExtensionVersion,
      });
      await relay.start();
      this.relay = relay;
    }
    // A connected extension reconnects within a second; attaching a busy window takes longer.
    step("wait for a lent window");
    await this.relay.waitForLent({ connectMs: 3500, readyMs: 15_000 });
    const tabs = this.relay.status().tabs.length;
    // A busy window takes a while; the attach carries on past a command's deadline, so the retry finds it done.
    step(`attaching ${tabs} lent tab${tabs === 1 ? "" : "s"} (still going: run the command again in a few seconds)`);
    const started = Date.now();
    const { chromium } = await import("playwright-core");
    const browser = await chromium.connectOverCDP(this.relay.cdpUrl, {
      timeout: 30_000,
      // Chrome is on this machine. Without it, Playwright sends upload files through the relay as base64 and refuses 50 MB.
      isLocal: true,
    });
    console.log(`[${new Date().toISOString()}] Playwright opened ${tabs} lent tab${tabs === 1 ? "" : "s"} in ${Date.now() - started} ms`);
    const context = browser.contexts()[0];
    if (!context) {
      await browser.close().catch(() => undefined);
      throw new RelayError("browser_launch_failed", "the relay gave Playwright no context");
    }
    this.browser = browser;
    this.context = context;
    for (const page of context.pages()) this.track(page);
    context.on("page", (page) => this.onNewPage(page));
    // Sal's tabs were open before bx came: no navigation will report their titles, so read them now
    // (capped: a busy tab shouldn't hold up the first command).
    await Promise.race([
      Promise.all(context.pages().map((page) => this.readTitle(page))),
      sleep(2000),
    ]);
    browser.on("disconnected", () => {
      if (this.context === context) this.markDead("lost the relay connection");
    });
    return context;
  }

  /**
   * --chrome: a window lent again (or a restarted extension) reattaches its
   * tabs a moment after it reconnects, and Playwright opens each page a moment
   * after that. Wait for both before a command decides there is no page.
   */
  private async chromeSettled(context: BrowserContext): Promise<void> {
    const relay = this.relay;
    if (!relay) return;
    await relay.waitForLent({ connectMs: 3500, readyMs: 15_000 }).catch((err: unknown) => {
      if (err instanceof RelayError) throw { code: err.code, message: err.message };
      throw err;
    });
    // Bounded by when the last tab was announced, not by when this command came: a page that never opens
    // may cost the commands right after it a moment, never every command from then on.
    while (context.pages().length < relay.announced().tabs && Date.now() < relay.announced().lastAt + PAGE_OPEN_MS) await sleep(25);
  }

  /** `bx --chrome status`: the extensions, lent windows and tabs the relay sees. */
  get chromeStatus(): RelayStatus | null {
    return this.relay ? this.relay.status() : null;
  }

  /**
   * --chrome: tells the extension that command `id` is running on a tab (the active one unless pinned), so
   * the button and Sal Widgets can say so. Call the result when it ends; it returns where the command ran.
   */
  startActivity(id: number, tab: number | undefined): (last: CommandOutcome, endTab: number | undefined) => Promise<ChromeTabRef | undefined> {
    const at = this.chrome ? this.pageById(tab) : undefined;
    if (at) void this.targetIdOf(at).then((target) => target && this.relay?.activity(target, { id, running: true }));
    return async (last, endTab) => {
      if (!this.chrome) return undefined;
      const page = at ?? this.pageById(endTab);
      const target = page ? await this.targetIdOf(page) : null;
      if (target) this.relay?.activity(target, { id, running: false, last });
      const ranOn = this.pageById(endTab) ?? page;
      const ref = ranOn ? await this.targetIdOf(ranOn) : null;
      return ref ? this.relay?.tabRef(ref) : undefined;
    };
  }

  /** A tab's url and title from what bx already knows; never asks the page. */
  pageAt(tab: number | undefined): { url: string; title: string } | undefined {
    const page = this.pageById(tab);
    return page ? { url: page.url(), title: this.titles.get(this.pageId(page)) ?? "" } : undefined;
  }

  /** --chrome: is this tab one that stopped answering? */
  async isStuck(tab: number | undefined): Promise<boolean> {
    const page = this.chrome ? this.pageById(tab) : undefined;
    const target = page ? await this.targetIdOf(page) : null;
    const ref = target ? this.relay?.tabRef(target) : undefined;
    return ref !== undefined && this.relay?.status().tabs.find((t) => t.tabId === ref.tabId && t.windowId === ref.windowId)?.state === "stuck";
  }

  private pageById(tab: number | undefined): Page | undefined {
    if (!this.context) return undefined;
    return tab === undefined ? this.activePage() : this.userPages().find((p) => this.pageIds.get(p) === tab);
  }

  /** --chrome: the page's CDP target id, which the relay knows its tabs by. The relay answers all of it itself. */
  private targetIdOf(page: Page): Promise<string | null> {
    const known = this.targetIds.get(page);
    if (known) return known;
    const read = (async (): Promise<string | null> => {
      const cdp = await page.context().newCDPSession(page);
      const { targetInfo } = await cdp.send("Target.getTargetInfo");
      void cdp.detach().catch(() => undefined);
      return targetInfo.targetId;
    })().catch(() => null);
    this.targetIds.set(page, read);
    return read;
  }

  /** context.newPage() for every tab bx opens itself (in --chrome, bx answers the dialogs of those alone). */
  private async openTab(context: BrowserContext): Promise<Page> {
    if (this.relay) {
      // Beside the tab bx is working on: five windows can be five accounts, and the newest lent one may be the wrong one.
      const beside = this.active && !this.active.isClosed() ? await this.targetIdOf(this.active) : null;
      this.relay.nextTabBeside(beside);
    }
    const page = await context.newPage();
    this.markBxOpened(page);
    await this.startView(page, this.view);
    return page;
  }

  /**
   * A tab in a window of its own, behind nothing. Behind another tab Chrome
   * draws one frame a second from the first click on: a game runs at a quarter
   * of its speed and every mouse move waits a second for its frame. Headless
   * only, where no window shows.
   */
  private async openWindow(context: BrowserContext, from: Page | undefined): Promise<Page | null> {
    if (!from) return null;
    const cdp = await context.newCDPSession(from);
    try {
      const { targetId } = await cdp.send("Target.createTarget", { url: "about:blank", background: true, newWindow: true });
      // Several flows may be opening theirs at once: this one is the page with that id.
      const deadline = Date.now() + PAGE_OPEN_MS;
      const others = new Set<Page>();
      while (Date.now() < deadline) {
        for (const page of context.pages()) {
          if (others.has(page)) continue;
          if ((await this.targetIdOf(page)) === targetId) {
            await this.startView(page, this.view);
            return page;
          }
          others.add(page);
        }
        await sleep(5);
      }
      await cdp.send("Target.closeTarget", { targetId }).catch(() => undefined);
      return null;
    } finally {
      await cdp.detach().catch(() => undefined);
    }
  }

  private markBxOpened(page: Page): void {
    if (!this.chrome || this.bxOpened.has(page)) return;
    this.bxOpened.add(page);
  }

  /**
   * Answers a page's dialog and keeps it for the next result. Without --accept
   * or --answer the answers are the ones Playwright gives by itself: confirm and
   * prompt cancelled, "Leave site?" accepted. On Sal's own tabs (--chrome) the
   * dialog stays open for him, whatever the command asked for.
   */
  private onDialog(page: Page, dialog: Dialog): void {
    const type = dialog.type();
    const report: DialogReport = {
      type: type === "confirm" || type === "prompt" || type === "beforeunload" ? type : "alert",
      message: dialog.message().slice(0, 300),
      did: "accepted",
    };
    this.dialogs.set(page, [...(this.dialogs.get(page) ?? []), report].slice(-10));
    if (this.chrome && !this.bxOpened.has(page)) {
      report.did = "left";
      console.log(`[${new Date().toISOString()}] left a ${type} dialog for you on your own tab: ${report.message.slice(0, 120)}`);
      return;
    }
    const wanted = this.dialogAnswers.get(page);
    const asks = report.type === "confirm" || report.type === "prompt";
    if (asks && wanted?.accept !== true && wanted?.answer === undefined) {
      report.did = "cancelled";
      dialog.dismiss().catch(() => undefined);
      return;
    }
    if (report.type === "prompt") report.answer = wanted?.answer ?? dialog.defaultValue();
    dialog.accept(report.answer).catch(() => undefined);
  }

  /**
   * Runs a command's work on a page and hands back the dialogs it opened, with
   * any that opened since the last command. A command that fails says so in its
   * message: a cancelled confirm is usually why what it waited for never came.
   */
  private async withDialogs<T>(
    page: Page,
    wanted: { accept?: boolean | undefined; answer?: string | undefined },
    work: () => Promise<T>,
  ): Promise<{ out: T; dialogs: { dialogs?: DialogReport[] } }> {
    // Left open on Sal's own tab: once a command gets through, he has answered it.
    const waiting = (this.dialogs.get(page) ?? []).filter((d) => d.did === "left");
    for (const d of this.dialogs.get(page) ?? []) if (d.did !== "left") d.late = true;
    if (wanted.accept === true || wanted.answer !== undefined) this.dialogAnswers.set(page, wanted);
    try {
      const out = await work();
      const seen = this.takeDialogs(page).filter((d) => !waiting.includes(d));
      return { out, dialogs: seen.length > 0 ? { dialogs: seen } : {} };
    } catch (err) {
      const seen = this.takeDialogs(page);
      const left = seen.filter((d) => d.did === "left");
      if (left.length > 0) this.dialogs.set(page, left);
      throw withNote(err, seen.map((d) => formatDialog(d)).join("; "));
    } finally {
      this.dialogAnswers.delete(page);
    }
  }

  private takeDialogs(page: Page): DialogReport[] {
    const seen = this.dialogs.get(page) ?? [];
    this.dialogs.delete(page);
    return seen;
  }

  /** The dialog Sal still has open on a tab of his own, for a command that got stuck behind it. */
  openDialogNote(tab: number | undefined): string {
    const page = this.pageById(tab);
    const left = page ? this.dialogs.get(page)?.filter((d) => d.did === "left").at(-1) : undefined;
    return left ? formatDialog(left) : "";
  }

  private markDead(why: string): void {
    if (this.dead) return;
    this.dead = true;
    this.context = null;
    console.log(`[${new Date().toISOString()}] browser is dead (${why}); the next command relaunches it`);
  }

  /**
   * A command failed with Playwright's "closed" wording. That wording also
   * covers a single closed page, so probe the context before declaring the
   * browser dead: relaunching would take every other tab down with it.
   */
  async noteFailure(err: unknown): Promise<void> {
    const context = this.context;
    if (!context || this.dead || !CLOSED_ERROR.test(errorMessage(err))) return;
    const alive = await Promise.race([
      context.cookies().then(
        () => true,
        () => false,
      ),
      sleep(1000).then(() => true),
    ]);
    if (!alive && this.context === context) this.markDead("a command found it closed");
  }

  /**
   * A popup or tab the active page opened becomes active, as it would for a
   * person clicking. Anything else stays in the background: a tab opened by a
   * command pinned to another tab, a `tabNew --background`, or a noopener
   * link (no opener to check). Actions report new tabs either way.
   */
  private onNewPage(page: Page): void {
    // The context announces a page before newPage() resolves; openInternalPage
    // queued its claim first, so its page is marked internal here, untracked.
    const claim = this.internalClaims.shift();
    if (claim) {
      this.internal.add(page);
      claim(page);
      return;
    }
    this.adopt(page);
  }

  /** A page the operator or an agent can see: tracked, and a popup may take the active slot. */
  private adopt(page: Page): void {
    this.track(page);
    // Read before activePage() could fall back to this very page.
    const activeNow = this.active && !this.active.isClosed() ? this.active : null;
    const settled = page.opener().then(
      (opener) => {
        if (!opener) return;
        this.openers.set(page, opener);
        if (this.bxOpened.has(opener)) this.markBxOpened(page);
        void this.startView(page, this.views.get(opener) ?? this.view);
        if (opener === activeNow && this.active === activeNow && !page.isClosed()) this.setActive(page);
      },
      () => undefined,
    );
    this.activation.set(page, settled);
  }

  private track(page: Page): void {
    const id = this.pageId(page);
    attachObservers(page, this.buffers, id);
    page.on("dialog", (dialog) => this.onDialog(page, dialog));
    page.on("response", (res) => {
      try {
        const req = res.request();
        if (req.isNavigationRequest() && req.frame() === page.mainFrame()) this.pageLoads.set(page, { status: res.status() });
      } catch {
        // A service worker's request has no frame.
      }
    });
    // A tab that was open before bx attached has no navigation to come; read its title now.
    this.refreshTitle(page);
    const net: PageNet = { open: new Set<Request>(), lastChange: Date.now() };
    this.pageNet.set(page, net);
    page.on("request", (r) => {
      if (LONG_LIVED.has(r.resourceType())) return;
      net.open.add(r);
      net.lastChange = Date.now();
    });
    const done = (r: Request): void => {
      if (net.open.delete(r)) net.lastChange = Date.now();
    };
    page.on("requestfinished", done);
    page.on("requestfailed", done);
    page.on("framenavigated", (frame) => {
      if (frame === page.mainFrame()) this.refreshTitle(page);
    });
    page.on("domcontentloaded", () => this.refreshTitle(page));
    page.on("close", () => {
      this.titles.delete(id);
      // A closed popup hands the active slot back to the page that opened it.
      if (this.active === page) {
        const opener = this.openers.get(page);
        this.setActive(opener && !opener.isClosed() ? opener : null);
      }
    });
  }

  private async ensurePage(): Promise<Page> {
    const context = await this.ensureContext();
    if (this.userPages(context).length === 0) await this.openTab(context);
    const page = this.activePage();
    if (!page) throw { code: "no_page", message: "no page available" };
    return page;
  }

  /**
   * Routing for every command that accepts a `tab` pin: pinned commands act on
   * their own page no matter which tab is active, so concurrent callers cannot
   * pull the page out from under each other.
   */
  private async pageFor(tab?: number): Promise<Page> {
    if (tab === undefined) return this.ensurePage();
    const context = await this.ensureContext();
    const page = this.userPages(context).find((p) => this.pageIds.get(p) === tab);
    if (!page) {
      if (tab < this.lostBelow) {
        throw { code: "no_page", message: `tab ${tab} was lost when the browser closed; open a new one` };
      }
      throw { code: "no_page", message: `tab ${tab} is closed` };
    }
    return page;
  }

  async close(): Promise<void> {
    const context = this.context;
    this.context = null;
    if (this.chrome) {
      // Never context.close() here: that closes pages. Dropping the connection
      // only lets go; the extension detaches when the relay goes. Relay first,
      // so Playwright's disconnect doesn't ask the extension to reattach.
      const relay = this.relay;
      this.relay = null;
      if (relay) await relay.close().catch(() => undefined);
      const browser = this.browser;
      this.browser = null;
      if (browser) await browser.close().catch(() => undefined);
      return;
    }
    if (context) await context.close().catch(() => undefined);
  }

  // -------------------------------------------------------------------------
  // Page/ref bookkeeping
  // -------------------------------------------------------------------------

  /** Stable id for pinning; ids are never reused within a session. */
  private pageId(page: Page): number {
    const known = this.pageIds.get(page);
    if (known !== undefined) return known;
    const id = this.nextPageId++;
    this.pageIds.set(page, id);
    return id;
  }

  /**
   * Title cache upkeep. Fire-and-forget: on a page stuck in a busy loop the
   * read never answers, and nothing may wait on it.
   */
  private refreshTitle(page: Page): void {
    void this.readTitle(page);
  }

  private async readTitle(page: Page): Promise<void> {
    const id = this.pageId(page);
    const title = await page.title().catch(() => null);
    if (title !== null && !page.isClosed()) this.titles.set(id, title);
  }

  /** Pure bookkeeping: the title comes from the cache, never from the page. */
  private pageInfo(page: Page): PageInfo {
    const pages = this.userPages();
    const index = pages.indexOf(page);
    const id = this.pageId(page);
    return {
      index: index < 0 ? 0 : index,
      id,
      url: page.url(),
      title: this.titles.get(id) ?? "",
      active: page === this.activePage(),
    };
  }

  private appendAction(cmd: Cmd, text: string, tab?: number): void {
    this.actions.push({ t: Date.now() - this.buffers.t0, cmd: cmd.cmd, text, tab });
  }

  /**
   * Common envelope for state-changing commands: console mark + url before,
   * settle + diff after. `cmd` null means "do not write to the action log".
   * `settleCap` is the most settle() may wait; 0 skips it.
   */
  private async runAction(
    cmd: Cmd | null,
    tab: number | undefined,
    perform: (page: Page) => Promise<Performed>,
    settleCap = SETTLE_CAP_MS,
  ): Promise<ActionResult> {
    const page = await this.pageFor(tab);
    const { out, dialogs } = await this.withDialogs(page, actionExtras(cmd), () => this.runOn(page, cmd, perform, settleCap));
    return { ...out, ...dialogs };
  }

  private async runOn(
    page: Page,
    cmd: Cmd | null,
    perform: (page: Page) => Promise<Performed>,
    settleCap: number,
  ): Promise<ActionResult> {
    const id = this.pageId(page);
    const loadBefore = this.pageLoads.get(page);
    const urlBefore = page.url();
    const titleBefore = this.titles.get(id) ?? "";
    const mark = markConsole(this.buffers.console);
    // Counted from before the action: only requests it caused hold the settle.
    const requests = watchRequests(page);
    // A2: an action that settles reports what it changed. The before-snapshot
    // is the one extra evaluate; the after-read rides on settle's last one.
    const spec = settleCap > 0 ? DELTA_SPEC : null;
    const before = spec ? await page.evaluate(deltaStart, spec).catch(() => null) : null;
    const created: Page[] = [];
    const onPage = (p: Page): void => {
      created.push(p);
    };
    const context = page.context();
    context.on("page", onPage);
    let settledMs = 0;
    let read: DeltaRead | null = null;
    let performed: Performed;
    try {
      performed = await perform(page);
      if (settleCap > 0) ({ ms: settledMs, read } = await this.settle(page, settleCap, requests, spec));
    } finally {
      requests.stop();
      context.off("page", onPage);
    }
    if (cmd) this.appendAction(cmd, performed.text, id);
    const extras = actionExtras(cmd);
    if (cmd && extras.until !== undefined) {
      // The action already ran (and is logged); this only decides the outcome.
      const until = extras.until;
      step(`wait for "${until}"`);
      await this.textShown(page, until, extras.timeoutMs ?? BUDGET.DEFAULT_TIMEOUT_MS).catch(() => {
        throw { code: "timeout", message: `"${until}" never appeared after ${cmd.cmd}` };
      });
      if (spec) read = (await this.readDelta(page, spec)) ?? read;
    }
    const navigated = urlBefore !== page.url();
    const result: ActionResult = {
      page: this.pageInfo(page),
      navigated,
      consoleErrors: newErrorsSince(this.buffers.console, mark, id).slice(0, 5),
      settledMs,
    };
    const load = this.pageLoads.get(page);
    if (load !== undefined && load !== loadBefore) result.status = load.status;
    if (performed.value !== undefined) result.value = performed.value;
    if (spec) result.delta = await this.delta(page, { urlBefore, titleBefore, before, read, created });
    if (extras.then !== undefined) result.then = await this.observeAfter(page, extras.then);
    return result;
  }

  /** ActionDelta from the before-snapshot, the after-read and the pages the action opened. */
  private async delta(
    page: Page,
    o: { urlBefore: string; titleBefore: string; before: DeltaBefore | null; read: DeltaRead | null; created: Page[] },
  ): Promise<ActionDelta> {
    const { before, read } = o;
    // A replaced document has no counts: its observer went with the old one.
    const delta: ActionDelta = { added: read?.same ? read.added : 0, removed: read?.same ? read.removed : 0 };
    const url = page.url();
    if (url !== o.urlBefore) delta.url = url;
    const title = this.titles.get(this.pageId(page)) ?? "";
    if (title !== o.titleBefore) delta.title = title;
    if (read) {
      if (read.dialog !== (before?.dialog ?? false)) delta.dialog = read.dialog ? "opened" : "closed";
      const old = new Set(before?.live ?? []);
      const alerts = [...new Set(read.alerts)].filter((t) => !old.has(t)).slice(0, DELTA_ALERTS_MAX);
      if (alerts.length > 0) delta.alerts = alerts;
      if (read.focused !== null) delta.focused = read.focused;
    }
    for (const opened of o.created) {
      if (opened.isClosed() || this.internal.has(opened)) continue;
      // Settles whether O2 made it active, so PageInfo.active is right.
      await this.activation.get(opened);
      const opener = await opened.opener().catch(() => null);
      // A noopener tab has no opener; any tab opened by another page is not ours.
      if (opener !== null && opener !== page) continue;
      delta.newTab = this.pageInfo(opened);
      break;
    }
    return delta;
  }

  /** The after-read alone, for when settle's last evaluate is stale. */
  private async readDelta(page: Page, spec: DeltaSpec): Promise<DeltaRead | null> {
    try {
      return (await page.evaluate(domQuiet, { quietMs: 0, capMs: 0, delta: spec })).read;
    } catch {
      return null;
    }
  }

  /** An action's `then`: one observation of the settled page, in the same result. */
  private async observeAfter(page: Page, what: ActionThen): Promise<NonNullable<ActionResult["then"]>> {
    if (what === "els") {
      step("scan");
      return { els: await scanEls(page) };
    }
    if (what === "text") return { text: await this.readText(page, {}) };
    return { snap: await this.capture(page, {}) };
  }

  /**
   * Waits until the DOM has been quiet for QUIET_MS and none of the action's
   * fetch/XHR requests is in flight, capped at `capMs`. Returns the time
   * spent, and with `delta` the after-read of the last evaluate (re-read when
   * a wait followed it). A navigation mid-wait restarts the DOM check on the
   * new document.
   */
  private async settle(
    page: Page,
    capMs: number,
    requests: RequestWatch,
    delta: DeltaSpec | null,
  ): Promise<{ ms: number; read: DeltaRead | null }> {
    step("settle");
    const started = Date.now();
    const left = (): number => capMs - (Date.now() - started);
    let read: DeltaRead | null = null;
    let fresh = false;
    while (left() > 0) {
      let quiet: boolean;
      try {
        const r = await page.evaluate(domQuiet, { quietMs: QUIET_MS, capMs: left(), delta });
        this.titles.set(this.pageId(page), r.title);
        quiet = r.quiet;
        read = r.read;
        fresh = true;
      } catch (err) {
        fresh = false;
        if (page.isClosed() || !CONTEXT_GONE.test(errorMessage(err))) break;
        await page.waitForLoadState("domcontentloaded", { timeout: Math.max(1, left()) }).catch(() => undefined);
        continue;
      }
      if (!quiet) break;
      if (requests.inFlight() > 0) {
        fresh = false;
        await requests.drained(left());
        continue;
      }
      // A request that just finished may still be rendering its result.
      if (Date.now() - requests.lastChange() < QUIET_MS) {
        fresh = false;
        continue;
      }
      break;
    }
    const ms = Math.min(capMs, Date.now() - started);
    if (delta && !fresh && !page.isClosed()) read = (await this.readDelta(page, delta)) ?? read;
    return { ms, read };
  }

  /** Explicit `settle` wins; otherwise `skip` actions don't settle at all. */
  private settleCap(requested: number | undefined, skip = false): number {
    if (requested !== undefined) return requested;
    return skip ? 0 : SETTLE_CAP_MS;
  }

  // -------------------------------------------------------------------------
  // Target resolution
  // -------------------------------------------------------------------------

  /**
   * C1–C3 (resolve.ts): one in-page pass scores every visible candidate, exact
   * before fuzzy; a tie is `ambiguous`; a ref is the element `els` listed. A
   * miss polls up to min(timeoutMs ?? 5000, 2000) ms; 0 answers at once.
   */
  private async resolveTarget(page: Page, target: Target, timeoutMs?: number): Promise<Resolved> {
    step("resolve target");
    return resolveIn(page, target, timeoutMs === undefined ? {} : { timeoutMs });
  }

  /**
   * Where the coordinate verbs measure from. With `in`, x/y are relative to
   * that element's top-left, so a fixed-size canvas keeps one set of
   * coordinates wherever the page puts it; without it, the viewport origin.
   */
  private async resolveOrigin(page: Page, inTarget?: Target): Promise<Origin> {
    if (!inTarget) return { x: 0, y: 0 };
    const { locator, stable } = await this.resolveTarget(page, inTarget);
    const box = await locator.boundingBox();
    if (!box) {
      throw { code: "target_not_found", message: `"${stable}" has no layout box — is it visible?` };
    }
    return { x: box.x, y: box.y, stable };
  }


  // -------------------------------------------------------------------------
  // Commands
  // -------------------------------------------------------------------------

  async open(cmd: CmdOf<"open">): Promise<OpenResult> {
    const url =
      HAS_SCHEME.test(cmd.url) || OPAQUE_SCHEME.test(cmd.url) ? cmd.url : `https://${cmd.url}`;
    const page = await this.pageFor(cmd.tab);
    const { out, dialogs } = await this.withDialogs(page, cmd, () => this.openOn(page, url, cmd));
    return { ...out, ...dialogs };
  }

  private async openOn(page: Page, url: string, cmd: CmdOf<"open">): Promise<OpenResult> {
    const urlBefore = page.url();
    const mark = markConsole(this.buffers.console);
    this.pageLoads.delete(page);
    let interrupted = false;
    try {
      step("navigate");
      await page.goto(url, { waitUntil: "domcontentloaded", timeout: 15000 });
    } catch (err) {
      // A page that redirects itself before it parses (auth guards) makes goto
      // report its own navigation as aborted while the redirect carries on.
      // Only a page that went nowhere is a real failure.
      if (!REDIRECTED_AWAY.test(errorMessage(err)) || page.url() === urlBefore) throw err;
      interrupted = true;
    }
    step("wait for redirects");
    await this.urlSettled(page, interrupted);
    this.appendAction(cmd, `opened ${url}`, this.pageId(page));
    try {
      await this.openReady(page, cmd);
    } catch (err) {
      // It never got there: what it is instead usually says why.
      throw isTimeout(err) ? withNote(err, await this.whatItIs(page, mark)) : err;
    }
    const show = cmd.then ?? "els";
    let seen: Pick<OpenResult, "els" | "then"> = {};
    try {
      seen = show === "none" ? {} : show === "els" ? await this.observeAfter(page, "els") : { then: await this.observeAfter(page, show) };
    } catch (err) {
      // It redirected again after the quiet window; read the page it landed on.
      if (show === "none" || !CONTEXT_GONE.test(errorMessage(err))) throw err;
      step("wait for redirects");
      await this.urlSettled(page, true);
      seen = show === "els" ? await this.observeAfter(page, "els") : { then: await this.observeAfter(page, show) };
    }
    // A page that renders itself often names itself last. A stuck one never answers.
    await Promise.race([this.readTitle(page), sleep(500)]);
    const finalUrl = page.url();
    const result: OpenResult = { page: this.pageInfo(page), ...seen };
    if (normalizeUrl(finalUrl) !== normalizeUrl(url)) result.redirectedTo = finalUrl;
    const status = this.pageLoads.get(page)?.status;
    // 0 is Chrome's status for a file: page, which has none.
    if (status !== undefined && status > 0) result.status = status;
    return result;
  }

  /** open's --idle, --until and --js, in that order, on one clock. */
  private async openReady(page: Page, cmd: CmdOf<"open">): Promise<void> {
    const timeout = cmd.timeoutMs ?? OPEN_WAIT_MS;
    const deadline = Date.now() + timeout;
    const left = (): number => Math.max(1, deadline - Date.now());
    if (cmd.idle === true) {
      step("wait until idle");
      await this.waitIdle(page, left());
    }
    if (cmd.until !== undefined) {
      const { until } = cmd;
      step(`wait for "${until}"`);
      await this.textShown(page, until, left()).catch(() => {
        throw waitTimeout(`opened, but "${until}" never showed`, timeout);
      });
    }
    if (cmd.js !== undefined) {
      step("wait for --js");
      await this.pollJs(page, cmd.js, left());
    }
  }

  /** The page an open ended on, in a few lines: its address, a bad status, script errors, how its text starts. */
  private async whatItIs(page: Page, mark: number): Promise<string> {
    const status = formatStatus(this.pageLoads.get(page)?.status);
    const text = await this.readWhole(page, {}).catch(() => "");
    const start = text.replace(/\s+/g, " ").trim().slice(0, 160);
    return [
      `it is at ${page.url()}${status === null ? "" : ` (${status})`}`,
      ...newErrorsSince(this.buffers.console, mark, this.pageId(page))
        .filter((e) => !(status !== null && e.endsWith(` ${page.url()}`)))
        .slice(0, 3)
        .map((e) => `⚠ console: ${e}`),
      start === "" ? "it shows no text" : `it says: ${start}`,
    ].join("\n");
  }

  private async textShown(page: Page, text: string, timeout: number): Promise<void> {
    await page.getByText(text).filter({ visible: true }).first().waitFor({ state: "visible", timeout });
  }

  /**
   * Client-side redirects land after the document parses: wait until the main
   * frame's URL has held for URL_QUIET_MS (capped). Only when it moved is the
   * final document's `load` worth waiting for (`moved`: it already had, under
   * goto); a page that stayed put is already usable at domcontentloaded.
   */
  private async urlSettled(page: Page, moved = false): Promise<void> {
    const started = Date.now();
    const first = page.url();
    let last = first;
    let since = started;
    while (Date.now() - since < URL_QUIET_MS && Date.now() - started < URL_SETTLE_CAP_MS) {
      await sleep(25);
      const now = page.url();
      if (now !== last) {
        last = now;
        since = Date.now();
      }
    }
    if (moved || last !== first) {
      await page.waitForLoadState("load", { timeout: URL_SETTLE_CAP_MS }).catch(() => undefined);
    }
  }

  async els(cmd: CmdOf<"els">): Promise<ElsResult> {
    const page = await this.pageFor(cmd.tab);
    step("scan");
    return scanEls(page, { all: cmd.all, from: cmd.from, filter: cmd.filter, clickables: cmd.clickables });
  }

  async click(cmd: CmdOf<"click">): Promise<ActionResult> {
    return this.runAction(cmd, cmd.tab, async (page) => {
      const { locator, stable } = await this.resolveTarget(page, cmd.target, cmd.timeoutMs);
      await this.clickOn(page, locator, cmd.timeoutMs ?? BUDGET.DEFAULT_TIMEOUT_MS);
      return { text: `clicked "${stable}"` };
    }, this.settleCap(cmd.settle));
  }

  /**
   * K1: an element that is plainly clickable right now gets a trusted mouse
   * click at its center, skipping Playwright's two-frame stability wait
   * (~31 ms). Anything doubtful takes locator.click's full checks. Either way
   * it is sent again if the page never got it (input.ts).
   */
  private async clickOn(page: Page, locator: Locator, timeout: number): Promise<void> {
    await untilSeen(page, "pointerdown", async () => {
      step("check clickable");
      const point = await locator.evaluate(clickPoint, undefined, { timeout }).catch(() => null);
      step("click");
      if (point) await page.mouse.click(point.x, point.y);
      else await locator.click({ timeout });
    });
  }

  /** Files into a file input: set on it directly, or through the chooser its button opens (upload.ts). */
  async upload(cmd: CmdOf<"upload">): Promise<ActionResult> {
    // Before anything touches the page (or launches a browser).
    const files = await checkFiles(cmd.files);
    let report: UploadReport | undefined;
    const result = await this.runAction(cmd, cmd.tab, async (page) => {
      const timeout = cmd.timeoutMs ?? BUDGET.DEFAULT_TIMEOUT_MS;
      const deadline = Date.now() + timeout;
      const left = (): number => Math.max(250, deadline - Date.now());
      const found = await this.uploadTarget(page, cmd.target, cmd.timeoutMs);
      let { input } = found;
      let via: UploadReport["via"] = found.only ? "only_input" : "input";
      if (input === null) {
        via = "chooser";
        const opening = page.waitForEvent("filechooser", { timeout: left() }).catch(() => null);
        await this.clickOn(page, found.locator, left());
        step("wait for the file chooser");
        const chooser = await opening;
        if (chooser === null) {
          const inputs = (await fileInputs(page)).length;
          const hint = inputs === 0 ? "" : `; the page has ${inputs} file input${inputs === 1 ? "" : "s"}: bx upload '[type="file"]' …`;
          throw { code: "timeout", message: `clicked "${found.stable}" but no file chooser opened${hint}` };
        }
        input = chooser.element();
      }
      step("set the files");
      try {
        report = { files: await giveFiles(input, files, left()), via };
      } catch (err) {
        if (this.chrome && /Not allowed/.test(errorMessage(err))) {
          throw {
            code: "no_chrome",
            message:
              'Chrome won\'t let the bx extension hand over local files: in chrome://extensions open bx\'s Details, turn on "Allow access to file URLs", then lend the window again',
          };
        }
        throw err;
      }
      const names = report.files.map((f) => `"${f.name}"`).join(", ");
      return { text: `uploaded ${names} to "${found.stable}"` };
    }, this.settleCap(cmd.settle));
    if (report) result.upload = report;
    return result;
  }

  /**
   * What an upload lands on: a file input (`input`), or the element to click
   * for a chooser. Visible elements rank first, as for every verb; then a file
   * input the target names, hidden or not; then the page's only file input.
   */
  private async uploadTarget(
    page: Page,
    target: Target,
    timeoutMs: number | undefined,
  ): Promise<Resolved & { input: ElementHandle<Node> | null; only: boolean }> {
    const direct = (i: FileInput, stable: string, only: boolean) => ({
      locator: page.locator(ONLY_INPUT).first(),
      stable,
      input: i.handle,
      only,
    });
    let miss: unknown = null;
    let inputs: FileInput[] = [];
    // At once first: a hidden input named by the target shouldn't cost the whole poll.
    for (const wait of [0, timeoutMs]) {
      try {
        const resolved = await this.resolveTarget(page, target, wait);
        if ("selector" in target) {
          // Selectors resolve lazily; attached is enough here, hidden or not.
          const until = Date.now() + Math.min(wait ?? BUDGET.DEFAULT_TIMEOUT_MS, 2000);
          while ((await resolved.locator.count()) === 0) {
            if (Date.now() >= until) throw { code: "target_not_found", message: `nothing matches ${target.selector}` };
            await sleep(100);
          }
        }
        step("find the file input");
        const el = await resolved.locator.elementHandle({ timeout: timeoutMs ?? BUDGET.DEFAULT_TIMEOUT_MS });
        if (el === null) throw { code: "target_not_found", message: `"${resolved.stable}" left the page` };
        return { ...resolved, input: await inputFor(el, resolved.stable), only: false };
      } catch (err) {
        if (!isMiss(err)) throw err;
        miss = err;
      }
      inputs = await fileInputs(page);
      const named = namedInputs(inputs, target);
      const first = named[0];
      if (first && (named.length === 1 || ("first" in target && target.first === true))) return direct(first, first.stable, false);
      if (named.length > 1) {
        throw {
          code: "ambiguous",
          message: `${named.length} file inputs match equally well (${named.map((i) => `"${i.stable}"`).join(", ")}) — use a selector, --exact, or --first`,
        };
      }
    }
    // Never for a ref: that names one element, and it isn't there.
    const only = inputs.length === 1 ? inputs[0] : undefined;
    if (only && !("ref" in target)) return direct(only, ONLY_INPUT, true);
    throw miss;
  }

  async fill(cmd: CmdOf<"fill">): Promise<ActionResult> {
    return this.runAction(cmd, cmd.tab, async (page) => {
      const timeout = cmd.timeoutMs ?? BUDGET.DEFAULT_TIMEOUT_MS;
      const resolved = await this.resolveTarget(page, cmd.target, cmd.timeoutMs);
      const { stable } = resolved;
      const { locator, type } = await this.fillableField(page, resolved, timeout);
      step("fill");
      await locator.fill(cmd.value, { timeout });
      // The log outlives the command: a password must not reach it.
      const shown = type === "password" ? REDACTED_MARK : cmd.value;
      return { text: `filled "${stable}" with "${shown}"` };
    }, this.settleCap(cmd.settle));
  }

  /**
   * The field a fill should type into (C4). Targets often land on a wrapper
   * (a form row, a custom input component) or a label: use the target itself
   * when it takes text, else its single fillable descendant, else the
   * label's control. None or several is a miss that says how many.
   */
  private async fillableField(
    page: Page,
    resolved: Resolved,
    timeout: number,
  ): Promise<{ locator: Locator; type: string | null }> {
    step("find the field");
    const probe = await resolved.locator.evaluate(
      (el, selector) => {
        const typeOf = (e: Element): string | null => e.getAttribute("type");
        if (el.matches(selector)) return { self: true, inside: 0, controlId: null, type: typeOf(el) };
        const inside = el.querySelectorAll(selector);
        const only = inside.length === 1 ? inside[0] : undefined;
        const control = el instanceof HTMLLabelElement ? el.control : null;
        return {
          self: false,
          inside: inside.length,
          controlId: control && control.matches(selector) && control.id ? control.id : null,
          type: only ? typeOf(only) : control ? typeOf(control) : null,
        };
      },
      FILLABLE,
      { timeout },
    );
    if (probe.self) return { locator: resolved.locator, type: probe.type };
    if (probe.inside === 1) return { locator: resolved.locator.locator(FILLABLE).first(), type: probe.type };
    if (probe.inside === 0 && probe.controlId !== null) {
      return { locator: page.locator(`[id="${probe.controlId.replaceAll('"', '\\"')}"]`), type: probe.type };
    }
    throw {
      code: "target_not_found",
      message:
        probe.inside > 1
          ? `"${resolved.stable}" is not a text field and holds ${probe.inside} of them — target one directly`
          : `"${resolved.stable}" is not a text field and holds none`,
    };
  }

  async select(cmd: CmdOf<"select">): Promise<ActionResult> {
    return this.runAction(cmd, cmd.tab, async (page) => {
      const { locator, stable } = await this.resolveTarget(page, cmd.target, cmd.timeoutMs);
      const timeout = cmd.timeoutMs ?? BUDGET.DEFAULT_TIMEOUT_MS;
      step("read options");
      const kind = await locator.evaluate(selectKind, undefined, { timeout });
      if (kind.kind === "native") {
        const want = cmd.value;
        const match =
          kind.options.find((o) => o.value === want) ??
          kind.options.find((o) => o.label === want) ??
          kind.options.find((o) => o.label.toLowerCase() === want.trim().toLowerCase());
        if (!match) throw noOption(want, stable, kind.options.map((o) => o.label));
        step("select");
        await locator.selectOption({ value: match.value }, { timeout });
      } else if (kind.kind === "listbox") {
        step("open the list");
        await locator.click({ timeout });
        await this.pickOption(page, cmd.value, stable, timeout);
      } else {
        throw { code: "target_not_found", message: `"${stable}" is not a select, combobox or listbox` };
      }
      return { text: `selected "${cmd.value}" in "${stable}"` };
    }, this.settleCap(cmd.settle));
  }

  /**
   * Custom dropdowns (C5): after opening, click the visible role=option whose
   * name matches exactly, else case-insensitively. Options render async, so
   * the list is polled until one matches or the timeout runs out.
   */
  private async pickOption(page: Page, want: string, stable: string, timeout: number): Promise<void> {
    step("pick the option");
    const deadline = Date.now() + timeout;
    let seen: string[] = [];
    for (;;) {
      const found = await page.evaluate(markOption, want);
      seen = found.labels;
      if (found.marker !== null) {
        const option = page.locator(`[data-bx-option="${found.marker}"]`);
        try {
          await option.click({ timeout: Math.max(1000, deadline - Date.now()) });
        } finally {
          await option.evaluate((el) => el.removeAttribute("data-bx-option")).catch(() => undefined);
        }
        return;
      }
      if (Date.now() >= deadline) throw noOption(want, stable, seen);
      await sleep(100);
    }
  }

  async press(cmd: CmdOf<"press">): Promise<ActionResult> {
    return this.runAction(cmd, cmd.tab, async (page) => {
      step("press");
      // A shortcut may be Chrome's own (Control+W): the page not seeing it is no reason to repeat it.
      if (/^(Control|Alt|Meta|ControlOrMeta)\+/.test(cmd.key)) await page.keyboard.press(cmd.key);
      else await untilSeen(page, "keydown", () => page.keyboard.press(cmd.key));
      return { text: `pressed ${cmd.key}` };
    }, this.settleCap(cmd.settle, MODIFIER_KEYS.has(cmd.key)));
  }

  async wait(cmd: CmdOf<"wait">): Promise<ActionResult> {
    const conditions = [cmd.text, cmd.selector, cmd.ms, cmd.idle === true ? true : undefined, cmd.gone, cmd.url, cmd.js];
    if (conditions.filter((v) => v !== undefined).length !== 1) {
      throw {
        code: "bad_request",
        message: "wait takes exactly one of --text, --selector, --ms, --idle, --gone, --url, --js",
      };
    }
    const timeout = cmd.timeoutMs ?? BUDGET.DEFAULT_TIMEOUT_MS;
    // The wait is its own settle: the caller named what to wait for.
    return this.runAction(null, cmd.tab, async (page) => {
      step("wait");
      let value: string | undefined;
      if (cmd.ms !== undefined) {
        await sleep(Math.min(cmd.ms, 30000));
      } else if (cmd.text !== undefined) {
        const text = cmd.text;
        await this.textShown(page, text, timeout).catch(() => {
          throw waitTimeout(`text "${text}" was not visible`, timeout);
        });
      } else if (cmd.selector !== undefined) {
        const selector = cmd.selector;
        await page
          .locator(selector)
          .first()
          .waitFor({ state: "visible", timeout })
          .catch(() => {
            throw waitTimeout(`"${selector}" was not visible`, timeout);
          });
      } else if (cmd.idle === true) {
        await this.waitIdle(page, timeout);
      } else if (cmd.gone !== undefined) {
        await this.waitGone(page, cmd.gone, timeout);
      } else if (cmd.url !== undefined) {
        const want = cmd.url;
        await this.poll(timeout, async () => page.url().includes(want), () => `the URL never contained "${want}" (it is ${page.url()})`);
      } else if (cmd.js !== undefined) {
        value = await this.pollJs(page, cmd.js, timeout, cmd.pollMs);
      }
      return { text: "waited", ...(value === undefined ? {} : { value }) };
    }, 0);
  }

  /** Waits until `js` is truthy; what it ended up as, serialized. */
  private async pollJs(page: Page, js: string, timeout: number, everyMs?: number): Promise<string | undefined> {
    const source = jsPollProgram(js, BUDGET.JS_MAX_CHARS);
    const deadline = Date.now() + timeout;
    let value: string | undefined;
    let lastError = "";
    await this.poll(
      timeout,
      async () => {
        // A promise that never settles, or a page stuck in a loop, must not outlast the wait. The last look still
        // gets a moment to answer.
        let timer: ReturnType<typeof setTimeout> | undefined;
        const over = new Promise<null>((resolve) => {
          timer = setTimeout(() => resolve(null), Math.max(250, deadline - Date.now()));
        });
        const look = page.evaluate<{ truthy: boolean; json: string }>(source);
        look.catch(() => undefined); // it may fail long after nobody waits for it
        try {
          const read = await Promise.race([look, over]);
          if (read === null) {
            if (value === undefined && lastError === "") lastError = "it never settled: a promise still pending, or a page too busy to answer";
            return false;
          }
          lastError = "";
          value = read.json;
          return read.truthy;
        } catch (err) {
          // Mid-navigation the context is gone; anything else is worth reporting.
          const first = (errorMessage(err).split("\n")[0] ?? "").replace(/^page\.evaluate: /, "");
          lastError = CONTEXT_GONE.test(errorMessage(err)) ? "" : first;
          return false;
        } finally {
          clearTimeout(timer);
        }
      },
      () => {
        const last = lastError ? ` (last error: ${lastError})` : value === undefined ? "" : ` (last value: ${value.slice(0, 200)})`;
        return `${js} never became truthy${last}`;
      },
      everyMs,
    );
    return value;
  }

  /** Polls `check` every `everyMs`; `timeout` naming the condition when it never holds. */
  private async poll(timeout: number, check: () => Promise<boolean>, describe: () => string, everyMs = 100): Promise<void> {
    const deadline = Date.now() + timeout;
    for (;;) {
      if (await check()) return;
      if (Date.now() >= deadline) throw waitTimeout(describe(), timeout);
      await sleep(Math.min(everyMs, Math.max(1, deadline - Date.now())));
    }
  }

  /** wait --idle: no request of any kind in flight and the DOM quiet, both for IDLE_MS. */
  private async waitIdle(page: Page, timeout: number): Promise<void> {
    const net = this.pageNet.get(page);
    const deadline = Date.now() + timeout;
    const left = (): number => deadline - Date.now();
    while (left() > 0) {
      if (net && net.open.size > 0) {
        await sleep(Math.min(50, left()));
        continue;
      }
      let quiet = false;
      try {
        quiet = (await page.evaluate(domQuiet, { quietMs: IDLE_MS, capMs: left(), delta: null })).quiet;
      } catch (err) {
        if (!CONTEXT_GONE.test(errorMessage(err))) throw err;
        continue;
      }
      if (quiet && (!net || (net.open.size === 0 && Date.now() - net.lastChange >= IDLE_MS))) return;
    }
    const busy = net ? net.open.size : 0;
    throw waitTimeout(`the page never went idle (${busy} request${busy === 1 ? "" : "s"} in flight)`, timeout);
  }

  /** wait --gone: the target resolves to nothing visible. */
  private async waitGone(page: Page, target: Target, timeout: number): Promise<void> {
    let stable = "";
    await this.poll(
      timeout,
      async () => {
        let resolved: Resolved;
        try {
          resolved = await this.resolveTarget(page, target, 0);
        } catch (err) {
          if (isMiss(err)) return true;
          throw err;
        }
        stable = resolved.stable;
        return !(await resolved.locator.isVisible());
      },
      () => `"${stable}" was still visible`,
    );
  }

  async expect(cmd: CmdOf<"expect">): Promise<ExpectResult> {
    const page = await this.pageFor(cmd.tab);
    step("expect");
    const result = await this.evaluateExpect(page, cmd);
    // A failing one is exploration noise.
    if (result.pass) {
      const kind = cmd.kind === "notVisible" ? "not-visible" : cmd.kind;
      this.appendAction(cmd, `expect ${kind} "${cmd.value}"`, this.pageId(page));
    }
    return result;
  }

  private async evaluateExpect(page: Page, cmd: CmdOf<"expect">): Promise<ExpectResult> {
    const timeout = cmd.timeoutMs ?? BUDGET.DEFAULT_TIMEOUT_MS;

    if (cmd.kind === "url") {
      const deadline = Date.now() + timeout;
      for (;;) {
        const url = page.url();
        if (url.includes(cmd.value)) return { pass: true, detail: `url is ${url}` };
        if (Date.now() >= deadline) {
          return { pass: false, detail: `url ${url} does not contain "${cmd.value}" within ${timeout}ms` };
        }
        await sleep(100);
      }
    }

    if (cmd.kind === "text") {
      try {
        await page.getByText(cmd.value).filter({ visible: true }).first().waitFor({ state: "visible", timeout });
        return { pass: true, detail: `text "${cmd.value}" is visible` };
      } catch {
        return { pass: false, detail: `text not visible within ${timeout}ms` };
      }
    }

    const wantVisible = cmd.kind === "visible";
    const seen = this.visibleCheck(page, cmd.value);
    try {
      await this.poll(timeout, async () => (await seen()) === wantVisible, () => "");
      return {
        pass: true,
        detail: `"${cmd.value}" is ${wantVisible ? "visible" : "not visible"}`,
      };
    } catch (err) {
      if (!isTimeout(err)) throw err;
      return {
        pass: false,
        detail: `"${cmd.value}" was ${wantVisible ? "not visible" : "still visible"} within ${timeout}ms`,
      };
    }
  }

  /**
   * Whether anything `value` names shows right now: a selector's elements, any
   * text on the page, or whatever a click on the same target would find (a
   * testid, a label, an aria-label, a ref). Null while the page is between
   * documents and can't say.
   */
  private visibleCheck(page: Page, value: string): () => Promise<boolean | null> {
    const target = isSelectorish(value) ? { selector: value } : parseTarget(value);
    const words = "text" in target ? target.text : "orText" in target ? target.orText : undefined;
    const plain = "selector" in target ? page.locator(target.selector) : words === undefined ? null : page.getByText(words);
    const shown = plain?.filter({ visible: true }).first();
    return async () => {
      try {
        if (shown && (await shown.isVisible())) return true;
        if ("selector" in target) return false;
        return await (await this.resolveTarget(page, target, 0)).locator.isVisible();
      } catch (err) {
        if (isMiss(err)) return false;
        if (codeOf(err) === "ambiguous") return true; // several of them, all showing
        if (CONTEXT_GONE.test(errorMessage(err))) return null;
        throw err;
      }
    };
  }

  async snap(cmd: CmdOf<"snap">): Promise<SnapResult> {
    const page = await this.pageFor(cmd.tab);
    return this.capture(page, cmd);
  }

  /**
   * One CDP Page.captureScreenshot (S4): the clip picks the area (viewport,
   * full page or the target's box) and its scale applies the output width
   * rule, so nothing is decoded or re-encoded in the page. A scaled display
   * (or `bx viewport --dpr`) gives more than one pixel per CSS pixel, which
   * nothing reports up front: a picture that comes back too wide is taken again
   * at the scale it calls for, and later ones start there. `stable` repeats the
   * capture until two in a row are byte-equal.
   */
  private async capture(page: Page, opts: Omit<CmdOf<"snap">, "cmd" | "tab">): Promise<SnapResult> {
    step("measure");
    let cdp = await this.cdpFor(page);
    let metrics;
    try {
      metrics = await cdp.send("Page.getLayoutMetrics");
    } catch {
      // The cached session died (renderer swap, crash); open a fresh one.
      this.snapSessions.delete(page);
      cdp = await this.cdpFor(page);
      metrics = await cdp.send("Page.getLayoutMetrics");
    }
    const view = metrics.cssVisualViewport;
    let clip: { x: number; y: number; width: number; height: number };
    let beyond = false;
    if (opts.target) {
      const { locator, stable } = await this.resolveTarget(page, opts.target);
      const box = await locator.boundingBox({ timeout: BUDGET.DEFAULT_TIMEOUT_MS });
      if (!box || box.width < 1 || box.height < 1) {
        throw { code: "target_not_found", message: `"${stable}" has no layout box — is it visible?` };
      }
      clip = { x: box.x + view.pageX, y: box.y + view.pageY, width: box.width, height: box.height };
      beyond = true;
    } else if (opts.full === true) {
      const size = metrics.cssContentSize;
      clip = { x: 0, y: 0, width: size.width, height: size.height };
      beyond = true;
    } else {
      clip = { x: view.pageX, y: view.pageY, width: view.clientWidth, height: view.clientHeight };
    }
    const format: "jpeg" | "png" = opts.jpeg === true ? "jpeg" : "png";
    // Output width: a whole page may be as tall as it is, anything else stays within SNAP_MAX_PIXELS.
    const byArea = opts.full === true ? Infinity : Math.sqrt((BUDGET.SNAP_MAX_PIXELS * clip.width) / clip.height);
    const widest = Math.min(BUDGET.SNAP_MAX_WIDTH, byArea);
    const paramsAt = (pixels: number) => ({
      format,
      ...(format === "jpeg" ? { quality: opts.quality ?? 80 } : {}),
      clip: { ...clip, scale: Math.min(1, widest / (clip.width * pixels)) },
      captureBeyondViewport: beyond,
    });

    step("screenshot");
    const guess = this.snapPixels.get(page) ?? 1;
    let params = paramsAt(guess);
    let data = (await cdp.send("Page.captureScreenshot", params)).data;
    const pixels = imageSize(Buffer.from(data, "base64")).width / (clip.width * params.clip.scale);
    const tooWide = clip.width * params.clip.scale * pixels > widest + 1;
    // Too small only happens after the window moved to another display.
    if (tooWide || pixels < guess * 0.9) {
      this.snapPixels.set(page, pixels);
      params = paramsAt(pixels);
      data = (await cdp.send("Page.captureScreenshot", params)).data;
    }
    if (opts.stable === true) {
      step("wait for a stable frame");
      const until = Date.now() + 3000;
      while (Date.now() < until) {
        await sleep(100);
        const next = (await cdp.send("Page.captureScreenshot", params)).data;
        if (next === data) break;
        data = next;
      }
    }

    const bytes = Buffer.from(data, "base64");
    const size = imageSize(bytes);
    const ext = format === "jpeg" ? "jpg" : "png";
    const file = opts.path ?? (await this.saveSnap(bytes, ext));
    if (opts.path !== undefined) {
      await mkdir(path.dirname(file), { recursive: true });
      await writeFile(file, bytes);
    }
    return { path: file, width: size.width, height: size.height, bytes: bytes.length, format };
  }

  /** Writes `<date>-<time>.png`, or `-2`, `-3`… when another snap (any daemon's) has that second. */
  private async saveSnap(bytes: Buffer, ext: string): Promise<string> {
    await mkdir(this.snapsDir, { recursive: true });
    const base = path.join(this.snapsDir, stamp(new Date()));
    for (let n = 1; ; n++) {
      const file = `${base}${n === 1 ? "" : `-${n}`}.${ext}`;
      try {
        await writeFile(file, bytes, { flag: "wx" });
        return file;
      } catch (err) {
        if (!(err instanceof Error && "code" in err && err.code === "EEXIST")) throw err;
      }
    }
  }

  /** One CDP session per page for snapshots, opened on first use. */
  private cdpFor(page: Page): Promise<CDPSession> {
    const known = this.snapSessions.get(page);
    if (known) return known;
    const context = this.context;
    if (!context) return Promise.reject({ code: "no_page", message: "the browser is not running" });
    const opened = context.newCDPSession(page);
    opened.catch(() => this.snapSessions.delete(page));
    this.snapSessions.set(page, opened);
    return opened;
  }

  async text(cmd: CmdOf<"text">): Promise<TextResult> {
    const page = await this.pageFor(cmd.tab);
    return this.readText(page, cmd);
  }

  /** `readWhole`, one budgeted part of it: from character `from`. */
  private async readText(
    page: Page,
    opts: { selector?: string; target?: Target; md?: boolean; from?: number; timeoutMs?: number },
  ): Promise<TextResult> {
    return textPart(await this.readWhole(page, opts), opts.from);
  }

  /**
   * C6: `target` (or the legacy selector) picks the element; without one, any
   * open dialog and then the page's main content (`main`, else `[role=main]`),
   * else body. `md` keeps headings, list items and links as compact markdown.
   */
  private async readWhole(
    page: Page,
    opts: { selector?: string; target?: Target; md?: boolean; timeoutMs?: number },
  ): Promise<string> {
    const timeout = opts.timeoutMs ?? BUDGET.DEFAULT_TIMEOUT_MS;
    const target: Target | undefined = opts.target ?? (opts.selector ? { selector: opts.selector } : undefined);
    const tidy = (raw: string): string => raw.slice(0, TEXT_READ_MAX).replace(/\n{3,}/g, "\n\n");
    const read = async (locator: Locator): Promise<string> => {
      if (opts.md === true) return locator.evaluate(toMarkdown, TEXT_READ_MAX, { timeout });
      return tidy(await locator.innerText({ timeout }));
    };
    if (target) {
      const { locator, stable } = await this.resolveTarget(page, target, timeout);
      step("read text");
      try {
        return await read(locator);
      } catch (err) {
        // resolve.ts passes selectors through: one that matches nothing only shows here.
        if (!/Timeout \d+ms exceeded/.test(errorMessage(err))) throw err;
        throw {
          code: "target_not_found",
          message: `no element matching "${stable}" within ${timeout} ms`,
          nearMatches: await nearMatches(page, stable).catch(() => []),
        };
      }
    }
    step("find main content");
    let main: Locator | null = null;
    for (const candidate of [page.locator("main"), page.locator('[role="main"]')]) {
      if ((await candidate.count().catch(() => 0)) > 0) {
        main = candidate.first();
        break;
      }
    }
    step("read text");
    let text = main ? await read(main) : "";
    // An empty <main> (content rendered elsewhere) is no reason to return nothing.
    if (text.trim() === "") text = await read(page.locator("body"));

    // Dialogs are usually rendered outside <main>, where reading it misses them.
    const open: string[] = [];
    for (const dialog of await page.locator(DIALOGS).elementHandles().catch(() => [])) {
      try {
        if (!(await dialog.evaluate(dialogShown, DIALOGS))) continue;
        const own = opts.md === true ? await dialog.evaluate(toMarkdown, TEXT_READ_MAX) : tidy(await dialog.innerText());
        if (own.trim() !== "") open.push(own.trim());
      } catch {
        // It closed while being read.
      } finally {
        await dialog.dispose().catch(() => undefined);
      }
    }
    if (open.length === 0) return text;
    // One inside the main content moves to the front rather than showing twice.
    for (const own of open) text = text.replace(own, () => "");
    return `${open.map((own) => `[open dialog]\n${own}`).join("\n\n")}\n\n[page behind it]\n${text.trim()}`;
  }

  /** The tab an unpinned `page` query is about: the one on screen, unless it wants every tab. */
  private pageScope(cmd: { page?: boolean | undefined; allTabs?: boolean | undefined }): number | undefined {
    return cmd.page === true && cmd.allTabs !== true ? this.activeTabId : undefined;
  }

  // A pinned caller sees only its tab unless it asks for allTabs. An unpinned one
  // sees the active tab's page with `page` (the CLI's default), else everything.
  consoleEntries(cmd: CmdOf<"console">): ConsoleEntry[] | EntriesResult<ConsoleEntry> {
    const tab = cmd.allTabs ? undefined : cmd.tab;
    const found = queryConsole(this.buffers, { all: cmd.all, filter: cmd.filter, tab: tab ?? this.pageScope(cmd), page: cmd.page });
    return cmd.counted ? found : found.entries;
  }

  netEntries(cmd: CmdOf<"net">): NetEntry[] | EntriesResult<NetEntry> {
    const tab = cmd.allTabs ? undefined : cmd.tab;
    const scope = { tab: tab ?? this.pageScope(cmd), page: cmd.page };
    const found = queryNet(this.buffers, { failed: cmd.failed, filter: cmd.filter, all: cmd.all, ...scope });
    return cmd.counted ? found : found.entries;
  }

  netBody(cmd: CmdOf<"netBody">): Promise<NetBodyResult> {
    return netBody(this.buffers, cmd.id, cmd.from);
  }

  async js(cmd: CmdOf<"js">): Promise<JsResult> {
    const page = await this.pageFor(cmd.tab);
    // K5: code that doesn't parse is the caller's mistake, not an internal
    // error. Node's verdict alone costs nothing; only a rejection is
    // confirmed in the page, whose V8 may know newer syntax.
    if (jsSyntaxError(cmd.expression) !== null) {
      step("check syntax");
      const pageSays = await page.evaluate(jsSyntaxError, cmd.expression).catch(() => null);
      if (pageSays !== null) throw { code: "bad_request", message: `js: ${pageSays}` };
    }
    // Statements are fine too: the last expression statement is the result.
    const source = jsProgram(cmd.expression, BUDGET.JS_MAX_CHARS);
    const { out, dialogs } = await this.withDialogs(page, cmd, async (): Promise<unknown> => {
      try {
        step("evaluate");
        return await page.evaluate<unknown>(source);
      } catch (err) {
        // A redirect replaced the document under us; run once on the new one.
        if (!CONTEXT_GONE.test(errorMessage(err))) throw err;
        step("wait for load");
        await page.waitForLoadState("load", { timeout: 5000 }).catch(() => undefined);
        step("evaluate on the new document");
        return await page.evaluate<unknown>(source);
      }
    });
    if (
      typeof out !== "object" ||
      out === null ||
      !("json" in out) ||
      typeof out.json !== "string" ||
      !("truncated" in out) ||
      typeof out.truncated !== "boolean"
    ) {
      // The page replaced a builtin the serializer leans on.
      throw { code: "internal", message: "js: the page returned no serialized result" };
    }
    // It may have changed the page, which a recording's transcript should say.
    const shown = cmd.expression.replace(/\s+/g, " ").trim();
    this.appendAction(cmd, `ran js ${shown.length > 80 ? `${shown.slice(0, 79)}…` : shown}`, this.pageId(page));
    return { value: out.json, truncated: out.truncated, ...dialogs };
  }

  /**
   * Install once, then poll `until` daemon-side. The whole loop costs the
   * caller one command no matter how many polls it takes, which is what makes
   * driving a real-time game affordable.
   */
  async drive(cmd: CmdOf<"drive">): Promise<DriveResult> {
    const page = await this.pageFor(cmd.tab);
    const { out, dialogs } = await this.withDialogs(page, {}, () => this.driveOn(page, cmd));
    return { ...out, ...dialogs };
  }

  private async driveOn(page: Page, cmd: CmdOf<"drive">): Promise<DriveResult> {
    try {
      step("drive install");
      await page.evaluate(`(async () => { ${cmd.install} })()`);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      throw { code: "internal", message: `drive install threw: ${message}` };
    }

    const timeoutMs = cmd.timeoutMs ?? 15000;
    const pollMs = cmd.pollMs ?? 500;
    const startedAt = Date.now();
    let satisfied = false;
    let polls = 0;
    // A poll that throws leaves its error message as the value: a predicate
    // that never evaluates is the caller's most useful diagnostic.
    let finalValue = "undefined";
    step("drive poll");
    for (;;) {
      let value: unknown;
      let threw = false;
      try {
        value = await page.evaluate<unknown>(`(async () => (${cmd.until}))()`);
      } catch (err) {
        threw = true;
        finalValue = err instanceof Error ? err.message : String(err);
      }
      polls++;
      if (!threw) {
        const serialized =
          value === undefined ? "undefined" : (JSON.stringify(value) ?? "undefined");
        finalValue =
          serialized.length > BUDGET.JS_MAX_CHARS
            ? serialized.slice(0, BUDGET.JS_MAX_CHARS)
            : serialized;
        if (value) {
          satisfied = true;
          break;
        }
      }
      if (Date.now() - startedAt >= timeoutMs) break;
      await sleep(pollMs);
    }
    const elapsedMs = Date.now() - startedAt;

    // A timed-out drive still ran the controller, so it belongs in the log.
    const outcome = satisfied ? "satisfied" : "timed out";
    this.appendAction(
      cmd,
      `drove until ${cmd.until.slice(0, 60)} — ${outcome} after ${elapsedMs}ms`,
      this.pageId(page),
    );

    return { satisfied, elapsedMs, polls, finalValue, page: this.pageInfo(page) };
  }

  async back(cmd: CmdOf<"back">): Promise<ActionResult> {
    return this.runAction(cmd, cmd.tab, async (page) => {
      await page.goBack({ waitUntil: "domcontentloaded" });
      return { text: "went back" };
    }, this.settleCap(cmd.settle));
  }

  async reload(cmd: CmdOf<"reload">): Promise<ActionResult> {
    return this.runAction(cmd, cmd.tab, async (page) => {
      await page.reload({ waitUntil: "domcontentloaded" });
      return { text: "reloaded" };
    }, this.settleCap(cmd.settle));
  }

  async mouse(cmd: CmdOf<"mouse">): Promise<ActionResult> {
    return this.runAction(cmd, cmd.tab, async (page) => {
      const origin = await this.resolveOrigin(page, cmd.in);
      const x = origin.x + cmd.x;
      const y = origin.y + cmd.y;
      const button = cmd.button ?? "left";
      // Canvases track hover state from mousemove, so every action starts by
      // putting the pointer where the caller asked for it.
      await page.mouse.move(x, y);
      if (cmd.action === "click") {
        await untilSeen(page, "pointerdown", () => page.mouse.click(x, y, { button }));
      } else if (cmd.action === "dblclick") await page.mouse.dblclick(x, y, { button });
      else if (cmd.action === "down") await page.mouse.down({ button });
      else if (cmd.action === "up") await page.mouse.up({ button });
      const where = origin.stable === undefined ? "" : ` in "${origin.stable}"`;
      return {
        text: `mouse ${cmd.action} at ${cmd.x},${cmd.y}${where}`,
      };
    }, this.settleCap(cmd.settle, cmd.action === "move"));
  }

  async drag(cmd: CmdOf<"drag">): Promise<ActionResult> {
    return this.runAction(cmd, cmd.tab, async (page) => {
      const origin = await this.resolveOrigin(page, cmd.in);
      const from = { x: origin.x + cmd.fromX, y: origin.y + cmd.fromY };
      const to = { x: origin.x + cmd.toX, y: origin.y + cmd.toY };
      const pointer = cmd.mode === "pointer";
      if (pointer) await this.pointerDrag(page, from, to, cmd);
      else await this.mouseDrag(page, from, to, cmd);
      const where = origin.stable === undefined ? "" : ` in "${origin.stable}"`;
      const how = pointer ? " (pointer)" : "";
      return {
        text: `dragged ${cmd.fromX},${cmd.fromY} → ${cmd.toX},${cmd.toY}${where}${how}`,
      };
    }, this.settleCap(cmd.settle));
  }

  /**
   * Real input events. Without holdMs/stepDelayMs this is one `mouse.move`
   * with `steps` — the cheapest path and what every existing drag does.
   */
  private async mouseDrag(page: Page, from: Point, to: Point, cmd: CmdOf<"drag">): Promise<void> {
    const steps = cmd.steps ?? 10;
    const holdMs = cmd.holdMs ?? 0;
    const stepDelayMs = cmd.stepDelayMs ?? 0;
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    if (holdMs > 0) await sleep(holdMs);
    if (stepDelayMs > 0) {
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        await page.mouse.move(from.x + (to.x - from.x) * t, from.y + (to.y - from.y) * t);
        await sleep(stepDelayMs);
      }
    } else {
      await page.mouse.move(to.x, to.y, { steps });
    }
    await page.mouse.up();
  }

  /**
   * Synthetic PointerEvents for touch-action:none / pointer-intent DnD, which
   * listens for pointer events only and never sees `page.mouse`. Every move and
   * the up go to the element that took the pointerdown — that is what
   * setPointerCapture does for real input, and it is what these UIs assume.
   * The waits run in-page so the gesture has real timing.
   */
  private async pointerDrag(page: Page, from: Point, to: Point, cmd: CmdOf<"drag">): Promise<void> {
    const found = await page.evaluate(
      async (input: {
        from: Point;
        to: Point;
        steps: number;
        holdMs: number;
        stepDelayMs: number;
      }) => {
        const target = document.elementFromPoint(input.from.x, input.from.y);
        if (!target) return false;
        const wait = (ms: number): Promise<void> =>
          new Promise((resolve) => setTimeout(resolve, ms));
        const fire = (type: string, x: number, y: number, buttons: number): void => {
          target.dispatchEvent(
            new PointerEvent(type, {
              pointerId: 1,
              isPrimary: true,
              pointerType: "mouse",
              bubbles: true,
              cancelable: true,
              composed: true,
              clientX: x,
              clientY: y,
              button: 0,
              buttons,
            }),
          );
        };
        fire("pointerdown", input.from.x, input.from.y, 1);
        if (input.holdMs > 0) await wait(input.holdMs);
        for (let i = 1; i <= input.steps; i++) {
          const t = i / input.steps;
          fire(
            "pointermove",
            input.from.x + (input.to.x - input.from.x) * t,
            input.from.y + (input.to.y - input.from.y) * t,
            1,
          );
          if (input.stepDelayMs > 0) await wait(input.stepDelayMs);
        }
        fire("pointerup", input.to.x, input.to.y, 0);
        return true;
      },
      {
        from,
        to,
        steps: cmd.steps ?? 20,
        holdMs: cmd.holdMs ?? 120,
        stepDelayMs: cmd.stepDelayMs ?? 16,
      },
    );
    if (!found) {
      throw {
        code: "target_not_found",
        message: `nothing at ${Math.round(from.x)},${Math.round(from.y)} to start a pointer drag from`,
      };
    }
  }

  async key(cmd: CmdOf<"key">): Promise<ActionResult> {
    return this.runAction(cmd, cmd.tab, async (page) => {
      if (cmd.action === "down") await page.keyboard.down(cmd.key);
      else await page.keyboard.up(cmd.key);
      return { text: `key ${cmd.action} "${cmd.key}"` };
    }, this.settleCap(cmd.settle, true));
  }

  async wheel(cmd: CmdOf<"wheel">): Promise<ActionResult> {
    return this.runAction(cmd, cmd.tab, async (page) => {
      let stable: string | undefined;
      if (cmd.in && cmd.x === undefined && cmd.y === undefined) {
        // G3: `wheel --in <target>` alone scrolls that element into view.
        const resolved = await this.resolveTarget(page, cmd.in);
        step("scroll into view");
        await resolved.locator.scrollIntoViewIfNeeded({ timeout: BUDGET.DEFAULT_TIMEOUT_MS });
        const done = `scrolled "${resolved.stable}" into view`;
        if (cmd.deltaY === 0) return { text: done };
        // Then wheel over it, so a scrollable element scrolls rather than the page.
        const box = await resolved.locator.boundingBox();
        if (box) await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await page.mouse.wheel(0, cmd.deltaY);
        return { text: `${done}, then wheel ${cmd.deltaY}` };
      }
      if (cmd.x !== undefined || cmd.y !== undefined) {
        const origin = await this.resolveOrigin(page, cmd.in);
        await page.mouse.move(origin.x + (cmd.x ?? 0), origin.y + (cmd.y ?? 0));
        stable = origin.stable;
      }
      await page.mouse.wheel(0, cmd.deltaY);
      return { text: `wheel ${cmd.deltaY}` };
    }, this.settleCap(cmd.settle));
  }

  /** A new tab's size, when it isn't Chrome's own. Best effort: the tab may close first. */
  private async startView(page: Page, view: ViewportResult): Promise<void> {
    if (this.chrome || view === DEFAULT_VIEW || this.internal.has(page)) return;
    await this.applyView(page, view).catch(() => undefined);
  }

  /**
   * Playwright sets the size, so its own idea of the page (and a recording's)
   * agrees; the pixel ratio and touch it only takes at launch, so they go over
   * CDP, after it, since the last override wins.
   */
  private async applyView(page: Page, view: ViewportResult): Promise<void> {
    await page.setViewportSize({ width: view.width, height: view.height });
    const cdp = await this.cdpFor(page);
    await cdp.send("Emulation.setDeviceMetricsOverride", {
      width: view.width,
      height: view.height,
      deviceScaleFactor: view.dpr,
      mobile: view.touch,
    });
    await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: view.touch, ...(view.touch ? { maxTouchPoints: 5 } : {}) });
    this.views.set(page, view);
    this.snapPixels.set(page, view.dpr);
  }

  async viewport(cmd: CmdOf<"viewport">): Promise<ViewportResult> {
    const { width, height } = cmd;
    if (this.chrome && width !== undefined) {
      throw { code: "bad_request", message: "bx --chrome shows pages at your window's own size; use a bx profile for a phone or tablet size" };
    }
    const page = await this.pageFor(cmd.tab);
    if (width !== undefined) {
      if (height === undefined) throw { code: "bad_request", message: "viewport needs a height too" };
      step("resize");
      const view: ViewportResult = { width, height, dpr: cmd.dpr ?? 1, touch: cmd.touch === true };
      await this.applyView(page, view);
      if (cmd.tab === undefined) this.view = view;
      const extras = `${view.dpr === 1 ? "" : ` at ${view.dpr}x`}${view.touch ? ", touch" : ""}`;
      this.appendAction(cmd, `set the viewport to ${width}x${height}${extras}`, this.pageId(page));
    }
    step("measure");
    return page.evaluate(() => ({
      width: innerWidth,
      height: innerHeight,
      dpr: devicePixelRatio,
      touch: navigator.maxTouchPoints > 0 && matchMedia("(pointer: coarse)").matches,
    }));
  }

  /** What looks broken on the page, at its own size or at each of `at`. Nothing here takes a picture. */
  async check(cmd: CmdOf<"check">): Promise<CheckResult> {
    const page = await this.pageFor(cmd.tab);
    const sizes: CheckResult["sizes"] = [];
    if (cmd.at === undefined) sizes.push(await this.lookOver(page));
    else {
      if (this.chrome) {
        throw { code: "bad_request", message: "bx --chrome shows pages at your window's own size: leave out --at, or use a bx profile" };
      }
      const set = this.views.get(page);
      const was = set ?? { ...DEFAULT_VIEW, dpr: await page.evaluate(() => devicePixelRatio) };
      try {
        for (const { name, width, height, dpr, touch } of cmd.at) {
          step(`resize to ${width}x${height}`);
          await this.applyView(page, { width, height, dpr: dpr ?? 1, touch: touch === true });
          sizes.push({ ...(name === undefined ? {} : { name }), ...(await this.lookOver(page)), width, height });
        }
      } finally {
        await this.applyView(page, was).catch(() => undefined);
        if (!set) this.views.delete(page);
      }
    }
    const id = this.pageId(page);
    const scope = { tab: id, page: true };
    const problems: CheckProblem[] = [];
    const notes: string[] = [];
    const said = new Map<string, { where: string; n: number }>();
    for (const e of queryConsole(this.buffers, scope).entries) {
      // A resource that failed to load is in the requests below.
      if (e.level === "warn" || e.text.startsWith("Failed to load resource")) continue;
      const text = e.text.split("\n")[0]?.slice(0, 200) ?? "";
      const known = said.get(text);
      if (known) known.n++;
      else said.set(text, { where: e.source ?? page.url(), n: 1 });
    }
    for (const [text, { where, n }] of said) problems.push({ kind: "error", where, text: n === 1 ? text : `${text} (${n} times)` });
    const site = (url: string): string => (URL.canParse(url) ? new URL(url).hostname.split(".").slice(-2).join(".") : url);
    for (const e of queryNet(this.buffers, { ...scope, failed: true, all: true }).entries) {
      if (e.error === "net::ERR_ABORTED" || /\/favicon\.ico(\?|$)/.test(e.url)) continue;
      const line = `${e.method} ${e.status === 0 ? (e.error ?? "failed") : e.status} ${e.url}`;
      const asked = e.resourceType === "xhr" || e.resourceType === "fetch";
      const expected = asked && e.status >= 400 && e.status < 500;
      if (expected || site(e.url) !== site(page.url())) notes.push(line);
      else problems.push({ kind: "request", where: e.url, text: line });
    }
    const ok = problems.length === 0 && sizes.every((s) => s.problems.length === 0);
    return { page: this.pageInfo(page), ok, sizes, problems, notes };
  }

  /** One size of check: once the fonts are in and the layout has stopped changing. */
  private async lookOver(page: Page): Promise<CheckResult["sizes"][number]> {
    step("wait for the layout");
    await page.evaluate(() => Promise.race([document.fonts.ready.then(() => 1), new Promise((r) => setTimeout(r, 1000))])).catch(() => undefined);
    await page.evaluate(domQuiet, { quietMs: 150, capMs: 1500, delta: null }).catch(() => undefined);
    step("look it over");
    const view = this.views.get(page);
    const found = await page.evaluate(pageProblems, { screen: view?.touch === true ? view.width : null, max: BUDGET.CHECK_MAX_PER_KIND });
    const size = await page.evaluate(() => ({ width: innerWidth, height: innerHeight }));
    return { ...size, ...found };
  }

  async tabs(): Promise<TabsResult> {
    const context = await this.ensureContext();
    return { pages: this.userPages(context).map((p) => this.pageInfo(p)) };
  }

  /**
   * A background tab is created without becoming active and without taking
   * focus — the operator keeps whatever tab they were on. Every flow opens its
   * pinned tab this way; a foreground tab is a human asking for a new tab.
   */
  private async newPage(context: BrowserContext, background: boolean): Promise<Page> {
    const stay = this.activePage();
    if (background && this.headless && !this.chrome) {
      const apart = await this.openWindow(context, stay ?? context.pages()[0]).catch(() => null);
      if (apart) {
        this.setActive(stay ?? apart);
        return apart;
      }
    }
    // newPage() pages have no opener, so onNewPage never activates them.
    const page = await this.openTab(context);
    if (!background) {
      this.setActive(page);
      return page;
    }
    // Chrome foregrounds a freshly opened tab regardless of what we track.
    // (--chrome opens its tabs in the background already; never pull Sal's window around.)
    if (!this.chrome && stay && !stay.isClosed()) await stay.bringToFront().catch(() => undefined);
    this.setActive(stay ?? page);
    return page;
  }

  async tabNew(cmd: CmdOf<"tabNew">): Promise<TabsResult> {
    const context = await this.ensureContext();
    const page = await this.newPage(context, cmd.background === true);
    if (cmd.url !== undefined) {
      const url = HAS_SCHEME.test(cmd.url) || OPAQUE_SCHEME.test(cmd.url) ? cmd.url : `https://${cmd.url}`;
      await page.goto(url, { waitUntil: "domcontentloaded", timeout: 15000 });
    }
    const what = cmd.background === true ? "a new background tab" : "a new tab";
    this.appendAction(
      cmd,
      cmd.url === undefined ? `opened ${what}` : `opened ${what} at ${cmd.url}`,
      this.pageId(page),
    );
    // `created` is how a pinning caller learns its tab id without racing
    // whichever tab happens to be active by the time it reads the list.
    const tabs = await this.tabs();
    const status = this.pageLoads.get(page)?.status;
    return { ...tabs, created: this.pageInfo(page), ...(status !== undefined && status > 0 ? { status } : {}) };
  }

  async tabSelect(cmd: CmdOf<"tabSelect">): Promise<TabsResult> {
    const context = await this.ensureContext();
    const page = this.userPages(context)[cmd.index];
    if (!page) throw { code: "bad_request", message: `no tab at index ${cmd.index}` };
    this.setActive(page);
    if (!this.chrome) await page.bringToFront().catch(() => undefined);
    this.appendAction(cmd, `selected tab ${cmd.index}`, this.pageId(page));
    return this.tabs();
  }

  async tabClose(cmd: CmdOf<"tabClose">): Promise<TabsResult> {
    const context = await this.ensureContext();

    // Bulk cleanup. `others` keeps the active tab and nukes the rest; `all`
    // nukes everything and leaves one fresh blank tab so the persistent context
    // (and the daemon) survives instead of the browser closing under us.
    if (cmd.scope !== undefined) {
      const pages = this.userPages(context);
      const keep = cmd.scope === "others" ? (this.activePage() ?? pages[0]) : undefined;
      let closed = 0;
      for (const page of [...pages]) {
        if (page === keep) continue;
        await page.close().catch(() => undefined);
        closed++;
      }
      if (this.userPages(context).length === 0) await this.openTab(context);
      this.setActive(keep ?? this.userPages(context)[0] ?? null);
      const what =
        cmd.scope === "others"
          ? `closed ${closed} other tab${closed === 1 ? "" : "s"}`
          : `closed all ${closed} tab${closed === 1 ? "" : "s"}`;
      this.appendAction(cmd, what, keep ? this.pageId(keep) : undefined);
      return this.tabs();
    }

    const page = await this.pageFor(cmd.tab);
    const closed = this.userPages(context).indexOf(page);
    // Closing another tab leaves the active page alone (it is held by
    // identity); closing the active one falls back via the close handler.
    await page.close();
    this.appendAction(cmd, `closed tab ${closed}`, this.pageId(page));
    return this.tabs();
  }

  async status(): Promise<StatusResult> {
    const pages = this.context
      ? this.userPages().map((p) => this.pageInfo(p))
      : [];
    const active = this.context ? this.activePage() : undefined;
    const view = active ? this.views.get(active) : undefined;
    return {
      profile: this.profile,
      headless: this.headless,
      ...(this.gpu !== undefined
        ? { gpu: { requested: this.gpu, adapter: this.gpuChoice?.adapter.description ?? null, arg: this.gpuChoice?.arg ?? null } }
        : {}),
      ...(this.chromeArgs.length > 0 ? { chromeArgs: this.chromeArgs } : {}),
      ...(this.sound ? { sound: true } : {}),
      ...(this.relay ? { chrome: this.relay.status() } : {}),
      browserRunning: this.browserRunning,
      pages,
      recording: recordingSlug(),
      uptimeMs: Date.now() - this.startedAt,
      relaunches: this.relaunches,
      ...(view === undefined ? {} : { viewport: view }),
    };
  }

  /** Pages with Chrome's counters, plus the sizes of everything this session keeps. */
  /** light: no per-page CDP session or Performance.getMetrics (metrics: null). */
  async debugInfo(opts: { light?: boolean } = {}): Promise<Pick<DebugResult, "pages" | "internals">> {
    const pages = this.userPages();
    const out = await Promise.all(
      pages.map(async (page): Promise<DebugPage> => {
        const info = this.pageInfo(page);
        const metrics = opts.light ? null : await this.pageMetrics(page);
        return {
          tab: info.id,
          url: info.url,
          title: info.title,
          active: info.active,
          metrics,
          refs: refCount(page),
        };
      }),
    );
    const refEntries = pages.reduce((sum, page) => sum + refCount(page), 0);
    return {
      pages: out,
      internals: {
        actionLog: this.actions.size,
        actionLogChars: this.actions.chars,
        actionLogDropped: this.actions.dropped,
        actionLogCap: ACTION_LOG_CAP,
        refPages: pages.filter((page) => refCount(page) > 0).length,
        refEntries,
        consolePushed: this.buffers.console.length,
        netPushed: this.buffers.net.length,
        ringCap: BUDGET.RING_BUFFER_SIZE,
      },
    };
  }

  private async pageMetrics(page: Page): Promise<DebugPageMetrics | null> {
    const context = this.context;
    if (!context || page.isClosed()) return null;
    let pending = this.metricSessions.get(page);
    if (!pending) {
      pending = context.newCDPSession(page).then(async (s) => {
        await s.send("Performance.enable");
        return s;
      });
      this.metricSessions.set(page, pending);
    }
    const read = pending.then((s) => s.send("Performance.getMetrics"));
    const answer = await Promise.race([read, sleep(800).then(() => null)]).catch(() => {
      // The session died with a navigation or crash; open a fresh one next read.
      this.metricSessions.delete(page);
      return null;
    });
    if (!answer) return null;
    const m = new Map(answer.metrics.map((x) => [x.name, x.value]));
    const n = (name: string): number => m.get(name) ?? 0;
    return {
      jsHeapUsed: n("JSHeapUsedSize"),
      jsHeapTotal: n("JSHeapTotalSize"),
      nodes: n("Nodes"),
      documents: n("Documents"),
      listeners: n("JSEventListeners"),
      frames: n("Frames"),
      layoutCount: n("LayoutCount"),
      scriptMs: Math.round(n("ScriptDuration") * 1000),
      taskMs: Math.round(n("TaskDuration") * 1000),
    };
  }

  actionLog(cmd: CmdOf<"actionLog">): ActionLogResult {
    return {
      entries: this.actions.since(cmd.sinceIndex ?? 0),
      nextIndex: this.actions.nextIndex,
    };
  }

  // -------------------------------------------------------------------------
  // Recording support (record.ts)
  // -------------------------------------------------------------------------

  /** The live context, or null when the browser is not running. */
  get liveContext(): BrowserContext | null {
    return this.context;
  }

  /** Wall-clock origin that `ActionLogEntry.t` is measured from. */
  get logTimeOrigin(): number {
    return this.buffers.t0;
  }

  /**
   * K7: a page for bx's own work (recording's distill harness) that callers
   * never see: no tab, index or id, never active or a newTab, no console/net
   * capture. The operator's tab is brought back to the front, since Chrome
   * foregrounds a new tab by itself. Close it with page.close() when done.
   */
  async openInternalPage(): Promise<Page> {
    const context = await this.ensureContext();
    const stay = this.activePage();
    let claimed: Page | null = null;
    const claim = (page: Page): void => {
      claimed = page;
    };
    this.internalClaims.push(claim);
    let page: Page;
    try {
      page = await this.openTab(context);
    } finally {
      const left = this.internalClaims.indexOf(claim);
      if (left >= 0) this.internalClaims.splice(left, 1);
    }
    if (claimed !== page) {
      // Another page (a popup) was announced first and took the claim: give
      // it back, and hide ours, which was adopted as a tab in the meantime.
      if (claimed !== null) {
        this.internal.delete(claimed);
        this.adopt(claimed);
      }
      this.internal.add(page);
      if (this.active === page) this.setActive(stay ?? null);
    }
    if (!this.chrome && stay && !stay.isClosed()) await stay.bringToFront().catch(() => undefined);
    return page;
  }

  /** The context's pages minus internal ones: what tabs, indexes and the active slot see. */
  private userPages(context: BrowserContext | null = this.context): Page[] {
    return context ? context.pages().filter((p) => !this.internal.has(p)) : [];
  }

  /** Read-only view of a page's stable tab id (recording finds its tab by it). */
  tabIdOf(page: Page): number {
    return this.pageId(page);
  }
}
