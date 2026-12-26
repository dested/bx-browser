// The command log on disk: repeats counted, sizes capped. No daemon, no browser.
//
//   bun test tests/journal.test.ts

import { afterAll, expect, test } from "bun:test";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import type { Cmd } from "../src/protocol.ts";
import { JournalFile, type JournalLine, journalName, openJournalDir, REPEAT_MS } from "../src/daemon/journalFile.ts";

const T0 = new Date(2026, 11, 25, 12).getTime();
const root = fs.mkdtempSync(path.join(os.tmpdir(), "bx-journal-"));
afterAll(() => fs.rmSync(root, { recursive: true, force: true }));

let dirs = 0;
function journal(profile = "app", dayBytes?: number) {
  const dir = path.join(root, String(dirs++));
  fs.mkdirSync(dir);
  const file = new JournalFile({
    dir,
    profile,
    run: "1-1",
    onError: (err) => {
      throw err;
    },
    ...(dayBytes === undefined ? {} : { dayBytes }),
  });
  let id = 0;
  return {
    dir,
    file,
    /** One finished command, `at` ms after T0. */
    ran: (at: number, cmd: Cmd["cmd"], args: string, error?: string, session?: string): void =>
      file.write(
        { id: ++id, cmd, summary: `${cmd} ${args}`, startedAt: T0 + at, ms: 5, ok: error === undefined, ...(error === undefined ? {} : { error }) },
        { client: session === undefined ? null : { session } },
      ),
    lines: (): JournalLine[] => {
      const at = path.join(dir, journalName(T0));
      if (!fs.existsSync(at)) return [];
      return fs.readFileSync(at, "utf8").trimEnd().split("\n").map((l): JournalLine => JSON.parse(l));
    },
  };
}
const shown = (lines: JournalLine[]): string[] => lines.map((l) => `${l.id} ${l.summary}${l.count === undefined ? "" : ` x${l.count}`}`);

test("a polling loop is a line for the first of each command and one for the rest", () => {
  const j = journal();
  j.ran(0, "open", "/");
  for (let i = 0; i < 100; i++) {
    j.ran(100 + i * 300, "js", "window.ready");
    j.ran(110 + i * 300, "wait", "250ms");
  }
  expect(shown(j.lines())).toEqual(["1 open /", "2 js window.ready", "3 wait 250ms"]);
  j.ran(40_000, "click", "Go");
  // The counts come before what followed them, and carry the last run's id and time.
  expect(shown(j.lines())).toEqual(["1 open /", "2 js window.ready", "3 wait 250ms", "200 js window.ready x99", "201 wait 250ms x99", "202 click Go"]);
  expect(j.lines()[3]?.at).toBe(T0 + 100 + 99 * 300);
});

test("every command is in the log once: the counts add up", () => {
  const j = journal();
  // Ten minutes of polling, with something else now and then.
  let sent = 0;
  for (let at = 0; at < 600_000; at += 250) {
    j.ran(at, at % 45_000 === 0 ? "click" : "js", at % 45_000 === 0 ? String(at) : "x");
    sent++;
  }
  j.file.flush(T0 + 600_000);
  const lines = j.lines();
  expect(lines.reduce((n, l) => n + (l.count ?? 1), 0)).toBe(sent);
  expect(lines.length).toBeLessThan(45);
});

test("a different outcome or sender is not a repeat, and neither is a minute later", () => {
  const j = journal();
  j.ran(0, "click", "Go");
  j.ran(100, "click", "Go", "timeout: no");
  j.ran(200, "click", "Go", undefined, "someone-else");
  j.ran(300 + REPEAT_MS, "click", "Go");
  expect(j.lines().map((l) => l.ok)).toEqual([true, false, true, true]);
});

test("Sal's own Chrome gets every line, whatever the size", () => {
  const j = journal("chrome", 10);
  for (let i = 0; i < 5; i++) j.ran(i * 10, "js", "1");
  expect(j.lines()).toHaveLength(5);
});

test("a full day takes only failures", () => {
  const j = journal("app", 1000);
  for (let i = 0; i < 50; i++) j.ran(i, "click", String(i));
  j.ran(60, "click", "Go", "timeout: no");
  const lines = j.lines();
  expect(lines.length).toBeLessThan(10);
  expect(lines.at(-1)).toMatchObject({ ok: false, summary: "click Go" });
});

test("old days go by age, then by size, never today's", () => {
  const dir = path.join(root, "days");
  const day = (daysAgo: number, bytes: number): string => {
    const name = journalName(T0 - daysAgo * 86_400_000);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, name), "x".repeat(bytes));
    return name;
  };
  const [today, one, two, , old] = [day(0, 900), day(1, 50), day(2, 40), day(3, 500), day(40, 1)];
  fs.writeFileSync(path.join(dir, "notes.txt"), "mine");
  expect(openJournalDir(dir, T0, 1000)).toBe(2);
  expect(fs.readdirSync(dir).sort()).toEqual([two, one, today, "notes.txt"].sort());
  expect(fs.existsSync(path.join(dir, old))).toBe(false);
  expect(openJournalDir(dir, T0, 10)).toBe(2);
  expect(fs.readdirSync(dir).sort()).toEqual([today, "notes.txt"].sort());
});
