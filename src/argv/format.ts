// Human output for command results, shared by the CLI, the daemon's /argv
// route and the flows. Pure string building: no I/O.

import type {
  ActionResult,
  CheckProblem,
  CheckResult,
  ChromeBridgeStatus,
  ConsoleEntry,
  DialogReport,
  El,
  ElsResult,
  EntriesResult,
  NetEntry,
  PageInfo,
  StatusResult,
  TabsResult,
  TextResult,
  ViewportResult,
} from "../protocol.ts";

const UPLOAD_NAMES_MAX = 10;

function fileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  return bytes < 1_048_576 ? `${Math.round(bytes / 1024)} KB` : `${(bytes / 1_048_576).toFixed(1)} MB`;
}

/** How each kind of caller asks for OK. */
const ANSWER_HINT = {
  cli: { confirm: "--accept presses OK", prompt: '--answer "<text>" fills it in' },
  flow: { confirm: "{ accept: true } presses OK", prompt: '{ answer: "<text>" } fills it in' },
};

/** What became of an alert, confirm or prompt, and how to answer it the other way. */
export function formatDialog(d: DialogReport, caller: keyof typeof ANSWER_HINT = "cli"): string {
  const said = `${d.late === true ? "since the last command: " : ""}${d.type} ${JSON.stringify(d.message)}`;
  if (d.did === "left") return `⚠ ${said} is open on your own tab, waiting for you`;
  if (d.type === "beforeunload") return `${d.late === true ? "since the last command: " : ""}left the page past its "Leave site?" warning`;
  if (d.type === "alert") return `! ${said}`;
  if (d.did === "accepted") return `${said} → ${d.type === "prompt" ? JSON.stringify(d.answer ?? "") : "OK"}`;
  return `⚠ ${said} was cancelled (${ANSWER_HINT[caller][d.type]})`;
}

/** A page that answered with an error is the first thing to know about it. */
export function formatStatus(status: number | undefined): string | null {
  return status !== undefined && status >= 400 ? `⚠ HTTP ${status}` : null;
}

export function formatAction(verb: string, detail: string, r: ActionResult): string {
  const lines = [detail ? `✓ ${verb} ${detail}` : `✓ ${verb}`];
  if (r.upload) {
    const { files, via } = r.upload;
    const shown = files.slice(0, UPLOAD_NAMES_MAX).map((f) => `${f.name} (${fileSize(f.bytes)})`);
    if (files.length > shown.length) shown.push(`…${files.length - shown.length} more`);
    lines.push(`input has ${files.length}: ${shown.join(", ")}`);
    if (via === "chooser") lines.push("through the file chooser it opened");
    if (via === "only_input") lines.push("note: nothing matched that target, so bx used the page's only file input");
  }
  for (const d of r.dialogs ?? []) lines.push(formatDialog(d));
  if (r.navigated) lines.push(`→ ${r.page.url} — ${r.page.title}`);
  const status = formatStatus(r.status);
  if (status !== null) lines.push(status);
  if (r.value !== undefined && r.value !== "true") lines.push(r.value);
  for (const text of r.consoleErrors) lines.push(`⚠ console: ${text}`);
  const d = r.delta;
  if (d) {
    if (!r.navigated && d.url !== undefined) lines.push(`→ ${d.url}`);
    if (!r.navigated && d.title !== undefined) lines.push(`title ${JSON.stringify(d.title)}`);
    if (d.dialog !== undefined) lines.push(`dialog ${d.dialog}`);
    for (const alert of d.alerts ?? []) lines.push(`! ${alert}`);
    if (d.added > 0 || d.removed > 0) lines.push(`dom +${d.added} −${d.removed}`);
    if (d.focused !== undefined) lines.push(`focus ${d.focused}`);
    if (d.newTab !== undefined) {
      const { index, active, url } = d.newTab;
      lines.push(`new tab ${index}${active ? " (now active)" : ` (in the background: bx tab ${index})`}: ${url}`);
    }
  }
  lines.push(...thenLines(r.then));
  return lines.join("\n");
}

/** What `--then` asked to see of the page. */
export function thenLines(then: ActionResult["then"]): string[] {
  const lines: string[] = [];
  if (then?.els) lines.push("", renderEls(then.els));
  if (then?.text) lines.push("", renderText(then.text));
  if (then?.snap) lines.push(`saved ${then.snap.path} (${then.snap.width}x${then.snap.height})`);
  return lines;
}

/** bx check: a line per size, then what is wrong at it. */
export function formatCheck(r: CheckResult): string {
  const list = (problems: CheckProblem[]): string[] => problems.map((p) => `  ${p.kind.padEnd(8)}${p.text}`);
  const lines = [`${r.ok ? "✓" : "✗"} ${r.page.title || "(untitled)"} — ${r.page.url}`];
  for (const s of r.sizes) {
    const n = s.problems.length + s.more;
    lines.push(`${s.name === undefined ? "" : `${s.name} `}${s.width}x${s.height}: ${n === 0 ? "nothing looks broken" : `${n} problem${n === 1 ? "" : "s"}`}`);
    lines.push(...list(s.problems), ...(s.more > 0 ? [`  (+${s.more} more of the same kinds)`] : []));
  }
  if (r.problems.length > 0) lines.push("at any size:", ...list(r.problems));
  if (r.notes.length > 0) lines.push(`not counted: ${r.notes.slice(0, 5).join("; ")}${r.notes.length > 5 ? `; ${r.notes.length - 5} more` : ""}`);
  return lines.join("\n");
}

function count(n: number): string {
  return n.toLocaleString("en-US");
}

/** The line that closes a cut-off text: how much of it that was, and how to get the rest. */
export function moreText(part: { truncated: boolean; from?: number; total?: number }, length: number): string {
  if (!part.truncated) return "";
  // A daemon from before 2026-12-25 doesn't say how long the whole is.
  if (part.total === undefined) return "\n…(cut off)";
  const next = (part.from ?? 0) + length;
  return `\n…(cut at ${count(next)} of ${count(part.total)} characters: --from ${next} for the rest)`;
}

export function renderText(r: TextResult): string {
  return `${r.text}${moreText(r, r.text.length)}`;
}

function seconds(ms: number): string {
  return `+${(ms / 1000).toFixed(1)}s`;
}

export function formatConsoleEntry(e: ConsoleEntry): string {
  const source = e.source === undefined ? "" : ` (${shortUrl(e.source)})`;
  return `[${e.level}] ${seconds(e.t)} ${e.text}${source}${e.earlier === true ? ` [earlier page ${shortUrl(e.url)}]` : ""}`;
}

// Loopback URLs are shown path-only; anything off-host keeps its origin so a
// stray third-party request is obvious.
function shortUrl(url: string): string {
  try {
    const u = new URL(url);
    if (u.hostname === "127.0.0.1" || u.hostname === "localhost" || u.hostname === "[::1]") {
      return u.pathname + u.search;
    }
    return url;
  } catch {
    return url;
  }
}

export function formatNetEntry(e: NetEntry): string {
  const status = e.status === 0 ? "ERR" : String(e.status);
  const id = e.id === undefined ? "" : `#${e.id} `;
  return `${id}${e.method} ${status} ${Math.round(e.ms)}ms ${shortUrl(e.url)}${e.earlier === true ? " [earlier page]" : ""}`;
}

/** One element, everywhere bx lists one: `[7] button "Edit" in "Alpha" (focused)`, `[4] combobox "Size" = "Medium"`. */
export function renderEl(el: El): string {
  const label = el.name ? `"${el.name}"` : el.testid ? `{${el.testid}}` : el.id ? `#${el.id}` : `<${el.tag}>`;
  const marks = [...el.state];
  if (el.dialog) marks.push("dialog");
  if (el.frame !== undefined) marks.push(`frame "${el.frame}"`);
  return (
    `[${el.ref}] ${el.role || el.tag} ${label}` +
    (el.within === undefined ? "" : ` in "${el.within}"`) +
    (el.value === undefined ? "" : ` = "${el.value}"`) +
    (marks.length > 0 ? ` (${marks.join(", ")})` : "")
  );
}

export function renderPage(p: PageInfo): string {
  return `[${p.index}] ${p.active ? "*" : " "} ${p.title || "(untitled)"} — ${p.url}`;
}

// The tab verbs answer with the whole tab list, so confirm the change and then
// show the new state — that is what the next command needs to act on.
export function renderTabChange(verb: string, detail: string): (data: TabsResult) => string {
  return (data) => {
    const head = `✓ ${verb} ${detail}`.trimEnd();
    return data.pages.length === 0 ? head : `${head}\n${data.pages.map(renderPage).join("\n")}`;
  };
}

export function renderEls(data: ElsResult): string {
  return data.rendered.trim() || "(no interactive elements)";
}

/** Console or net entries, and what the listing left out. */
export function renderEntries<T>(found: EntriesResult<T>, format: (entry: T) => string): string {
  const { entries, older, elsewhere } = found;
  const others = `${elsewhere} on earlier pages or other tabs: --all`;
  if (entries.length === 0) return elsewhere > 0 ? `(none on this page; ${others})` : "(none)";
  return [
    ...(older > 0 ? [`(${older} older not shown: --filter <text>)`] : []),
    ...entries.map(format),
    ...(elsewhere > 0 ? [`(${others})`] : []),
  ].join("\n");
}

function renderBridge(c: ChromeBridgeStatus): string[] {
  if (c.extensions.length === 0) return [`extension not connected (relay on :${c.port}): click the bx button on a Chrome window`];
  const windows = c.extensions.reduce((sum, e) => sum + e.windows, 0);
  const versions = [...new Set(c.extensions.map((e) => `v${e.version}`))].join(", ");
  const stuck = c.tabs.filter((t) => t.state === "stuck");
  return [
    `extension ${c.extensions.length} profile${c.extensions.length === 1 ? "" : "s"} (${versions}), ${windows} lent window${windows === 1 ? "" : "s"}`,
    ...(stuck.length > 0
      ? [
          `stuck     ${stuck.length} lent tab${stuck.length === 1 ? "" : "s"} not answering (an alert left open, or a hung page); bx works without ${stuck.length === 1 ? "it" : "them"}`,
          ...stuck.map((t) => `  ${t.title || "(untitled)"} — ${t.url}`),
        ]
      : []),
  ];
}

function fmtDuration(ms: number): string {
  const total = Math.round(ms / 1000);
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return minutes > 0 ? `${minutes}m${seconds}s` : `${seconds}s`;
}

export function renderViewport(v: ViewportResult): string {
  // Chrome works its pixel ratio out in floats: 3 reads back as 3.0000000298.
  const dpr = Math.round(v.dpr * 100) / 100;
  return `${v.width}x${v.height}${dpr === 1 ? "" : ` at ${dpr}x`}${v.touch ? ", touch" : ""}`;
}

export function renderStatus(s: StatusResult): string {
  const lines = [
    `profile   ${s.profile}${s.chrome ? " (your Chrome, lent windows only)" : s.headless ? " (headless)" : ""}`,
    `browser   ${s.browserRunning ? `${s.chrome ? "attached" : "running"}, up ${fmtDuration(s.uptimeMs)}` : s.chrome ? "not attached" : "not running"}`,
    ...(s.chrome ? renderBridge(s.chrome) : []),
    ...(s.gpu ? [`gpu       ${s.gpu.requested} → ${s.gpu.adapter === null ? "resolved at launch" : `${s.gpu.adapter} (${s.gpu.arg ?? ""})`}`] : []),
    ...(s.sound ? ["sound     on"] : []),
    ...(s.chromeArgs ? [`chrome    ${s.chromeArgs.join(" ")}`] : []),
    `recording ${s.recording ?? "none"}`,
    ...(s.relaunches > 0 ? [`relaunched ${s.relaunches}× after the browser closed`] : []),
    ...(s.viewport ? [`viewport  ${renderViewport(s.viewport)}`] : []),
    `tabs      ${s.pages.length}`,
  ];
  for (const page of s.pages) lines.push(`  ${renderPage(page)}`);
  return lines.join("\n");
}
