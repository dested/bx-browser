// The command log on disk: one JSON line per finished command, from every bx
// daemon, in ~/.bx/journal/YYYY-MM-DD.jsonl. Sal Widgets' bx panel reads it
// (plans/2026-12-16-bx-widget.md, contract 1), so fields are only ever added.
//
// A flow that polls four times a second would fill it with one command, so a
// daemon writes a command it repeats within a minute once, then once more with
// how many there were. Sal's own Chrome is the exception: every command there
// is a line of its own, whatever the size of the log.
//
// Typed values never reach it (debug.ts summarizeCmd leaves them out), and
// URLs lose their query and hash: those carry tokens.
//
// Node runtime (like the rest of src/daemon): node:* only, no Bun.*.

import { appendFileSync, mkdirSync, readdirSync, statSync, unlinkSync } from "node:fs";
import path from "node:path";
import type { ClientTag, DebugCmdDone } from "../protocol.ts";
import { CHROME_PROFILE } from "../constants.ts";
import type { ChromeTabRef } from "./relay.ts";

export const JOURNAL_DAYS = 30;
/** Past this, a day's file takes only failures and Sal's own Chrome. */
export const JOURNAL_DAY_BYTES = 50 * 1024 * 1024;
/** Past this in all, the oldest days go. Never today's. */
export const JOURNAL_TOTAL_BYTES = 500 * 1024 * 1024;
/** The same command again within this long is counted, not written. */
export const REPEAT_MS = 60_000;
/** Other daemons grow the file too, so its size is read again every so many lines. */
const SIZE_EVERY = 25;

export interface JournalLine {
  v: 1;
  at: number; // started, epoch ms
  ms: number;
  ok: boolean;
  error?: string;
  profile: string;
  run: string; // one daemon's life; (run, id) is unique
  id: number;
  cmd: string;
  summary: string;
  /** This line stands for so many runs of the same command (the last of them; absent: 1). */
  count?: number;
  cwd?: string;
  session?: string;
  page?: { url: string; title: string };
  chrome?: ChromeTabRef;
}

/** Every URL in a line of text, cut at its query or hash. */
export function stripUrls(text: string): string {
  return text.replace(/(\b(?:https?|wss?|file):\/\/[^\s?#"'`)]*)[?#][^\s"'`)]*/gi, "$1");
}

/** A page's URL as the log keeps it: no query, no hash, no inline document. */
export function logUrl(url: string): string {
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(url)?.[1]?.toLowerCase();
  if (scheme === "data" || scheme === "blob" || scheme === "javascript") return `${scheme}:`;
  const cut = url.search(/[?#]/);
  return cut < 0 ? url : url.slice(0, cut);
}

/** The local day's file name: the day Sal would call it. */
export function journalName(at: number): string {
  const d = new Date(at);
  const two = (n: number): string => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}.jsonl`;
}

/** What makes two lines the same command: all but when, how long and which run. */
function sameness(line: JournalLine): string {
  return JSON.stringify([line.cmd, line.summary, line.ok, line.error, line.cwd, line.session, line.page?.url]);
}

interface Repeated {
  /** When a line for it was last written. */
  writtenAt: number;
  /** The latest run since then, and how many there were. */
  held?: { line: JournalLine; count: number };
}

export class JournalFile {
  private readonly dir: string;
  private readonly profile: string;
  private readonly run: string;
  private readonly dayBytes: number;
  private readonly onError: (err: unknown) => void;
  private failed = false;
  private readonly recent = new Map<string, Repeated>();
  private timer: NodeJS.Timeout | null = null;
  private day = { name: "", bytes: 0, lines: 0 };

  constructor(opts: { dir: string; profile: string; run: string; onError: (err: unknown) => void; dayBytes?: number }) {
    this.dir = opts.dir;
    this.profile = opts.profile;
    this.run = opts.run;
    this.onError = opts.onError;
    this.dayBytes = opts.dayBytes ?? JOURNAL_DAY_BYTES;
  }

  write(done: DebugCmdDone, more: { client: ClientTag | null; page?: { url: string; title: string }; chrome?: ChromeTabRef }): void {
    const line: JournalLine = {
      v: 1,
      at: done.startedAt,
      ms: done.ms,
      ok: done.ok,
      ...(done.error === undefined ? {} : { error: stripUrls(done.error) }),
      profile: this.profile,
      run: this.run,
      id: done.id,
      cmd: done.cmd,
      summary: stripUrls(done.summary),
      ...(more.client?.cwd === undefined ? {} : { cwd: more.client.cwd }),
      ...(more.client?.session === undefined ? {} : { session: more.client.session }),
      ...(more.page === undefined ? {} : { page: { url: logUrl(more.page.url), title: more.page.title.slice(0, 200) } }),
      ...(more.chrome === undefined ? {} : { chrome: more.chrome }),
    };
    if (this.profile === CHROME_PROFILE) {
      this.append(line);
      return;
    }
    const now = line.at + line.ms;
    const key = sameness(line);
    const known = this.recent.get(key);
    if (known !== undefined && now - known.writtenAt < REPEAT_MS) {
      known.held = { line, count: (known.held?.count ?? 0) + 1 };
      this.timer ??= setTimeout(() => this.flush(), REPEAT_MS).unref();
      return;
    }
    // What was counted ran before this did.
    this.flush(now);
    this.append(line);
    this.recent.set(key, { writtenAt: now });
  }

  /** Writes the repeats counted so far, in the order they last ran. Call before exiting. */
  flush(now = Date.now()): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
    const held = [...this.recent.values()].flatMap((r) => (r.held === undefined ? [] : [{ r, ...r.held }]));
    held.sort((a, b) => a.line.at - b.line.at);
    for (const { r, line, count } of held) {
      this.append(count === 1 ? line : { ...line, count });
      r.writtenAt = now;
      delete r.held;
    }
    for (const [key, r] of this.recent) if (now - r.writtenAt >= REPEAT_MS) this.recent.delete(key);
  }

  private append(line: JournalLine): void {
    const name = journalName(line.at + line.ms);
    const file = path.join(this.dir, name);
    const text = `${JSON.stringify(line)}\n`;
    try {
      if (this.day.name !== name || this.day.lines % SIZE_EVERY === 0) {
        this.day = { name, bytes: statSync(file, { throwIfNoEntry: false })?.size ?? 0, lines: 0 };
      }
      this.day.lines++;
      if (this.day.bytes + text.length > this.dayBytes && line.ok && this.profile !== CHROME_PROFILE) return;
      // Sync: a short line to a local disk, in order, and nothing is lost when the daemon exits.
      // O_APPEND keeps whole lines from daemons that share the file.
      appendFileSync(file, text);
      this.day.bytes += text.length;
      this.failed = false;
    } catch (err) {
      // A full disk must not break the command, nor fill the daemon's own log.
      if (!this.failed) this.onError(err);
      this.failed = true;
    }
  }
}

/** Makes the folder; deletes files older than JOURNAL_DAYS, then the oldest while there is more than `totalBytes`. Returns how many went. */
export function openJournalDir(dir: string, now = Date.now(), totalBytes = JOURNAL_TOTAL_BYTES): number {
  mkdirSync(dir, { recursive: true });
  const oldest = journalName(now - JOURNAL_DAYS * 86_400_000);
  const today = journalName(now);
  let removed = 0;
  let kept = 0;
  // Newest first: the days that fit are kept, whatever comes before them goes.
  const names = readdirSync(dir).filter((name) => /^\d{4}-\d{2}-\d{2}\.jsonl$/.test(name));
  for (const name of names.sort().reverse()) {
    const file = path.join(dir, name);
    kept += statSync(file, { throwIfNoEntry: false })?.size ?? 0;
    if (name >= today || (name >= oldest && kept <= totalBytes)) continue;
    try {
      unlinkSync(file);
      removed++;
    } catch {
      // Another daemon pruned it, or a reader holds it: next start.
    }
  }
  return removed;
}
