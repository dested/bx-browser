// The command log on disk: one JSON line per finished command, from every bx
// daemon, in ~/.bx/journal/YYYY-MM-DD.jsonl. Sal Widgets' bx panel reads it
// (plans/2026-12-16-bx-widget.md, contract 1), so fields are only ever added.
//
// Typed values never reach it (debug.ts summarizeCmd leaves them out), and
// URLs lose their query and hash: those carry tokens.
//
// Node runtime (like the rest of src/daemon): node:* only, no Bun.*.

import { appendFileSync, mkdirSync, readdirSync, unlinkSync } from "node:fs";
import path from "node:path";
import type { ClientTag, DebugCmdDone } from "../protocol.ts";
import type { ChromeTabRef } from "./relay.ts";

export const JOURNAL_DAYS = 30;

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

export class JournalFile {
  private readonly dir: string;
  private readonly profile: string;
  private readonly run: string;
  private failed = false;
  private readonly onError: (err: unknown) => void;

  constructor(opts: { dir: string; profile: string; run: string; onError: (err: unknown) => void }) {
    this.dir = opts.dir;
    this.profile = opts.profile;
    this.run = opts.run;
    this.onError = opts.onError;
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
    try {
      // Sync: a short line to a local disk, in order, and nothing is lost when the daemon exits.
      // O_APPEND keeps whole lines from daemons that share the file.
      appendFileSync(path.join(this.dir, journalName(done.startedAt + done.ms)), `${JSON.stringify(line)}\n`);
      this.failed = false;
    } catch (err) {
      // A full disk must not break the command, nor fill the daemon's own log.
      if (!this.failed) this.onError(err);
      this.failed = true;
    }
  }
}

/** Makes the folder and deletes files older than JOURNAL_DAYS. Returns how many went. */
export function openJournalDir(dir: string, now = Date.now()): number {
  mkdirSync(dir, { recursive: true });
  const oldest = journalName(now - JOURNAL_DAYS * 86_400_000);
  let removed = 0;
  for (const name of readdirSync(dir)) {
    if (!/^\d{4}-\d{2}-\d{2}\.jsonl$/.test(name) || name >= oldest) continue;
    try {
      unlinkSync(path.join(dir, name));
      removed++;
    } catch {
      // Another daemon pruned it, or a reader holds it: next start.
    }
  }
  return removed;
}
