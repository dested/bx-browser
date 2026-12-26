// dist/linux/bx, the native front door in WSL, against a real Windows daemon.
// Skipped unless BX_WSL_LIVE names a profile to use:
//
//   BX_WSL_LIVE=bxwsl bun test tests/wsl.test.ts     (after `bun run build:frontdoor`)

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

const PROFILE = process.env.BX_WSL_LIVE;
const BX = path.resolve(import.meta.dir, "../dist/linux/bx");
const TIMEOUT = 60_000;

describe.if(PROFILE !== undefined && process.env.WSL_DISTRO_NAME !== undefined)("bx in WSL", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bx-wsl-"));
  const session = `test-${process.pid}`;
  const bx = (args: string[], input?: string): { out: string; err: string; exit: number | null } => {
    const r = spawnSync(BX, ["--profile", PROFILE ?? "", ...args], {
      cwd: dir,
      encoding: "utf8",
      ...(input === undefined ? {} : { input }),
      env: { ...process.env, CLAUDE_CODE_SESSION_ID: session },
    });
    return { out: r.stdout, err: r.stderr, exit: r.status };
  };

  beforeAll(() => {
    bx(["stop"]);
    // No daemon yet: this one goes through bx.exe, which starts it.
    const first = bx(["--headless", "open", "data:text/html,<title>Hi</title><button>Go</button>"]);
    expect(first).toMatchObject({ exit: 0, err: "" });
    expect(first.out).toContain('button "Go"');
  }, TIMEOUT);

  afterAll(() => {
    bx(["stop"]);
    fs.rmSync(dir, { recursive: true, force: true });
  }, TIMEOUT);

  test("js - reads stdin, js @file a Linux path", () => {
    expect(bx(["js", "-"], "const a = 20;\na + 1\n").out).toBe("21\n");
    const file = path.join(dir, "q.js");
    fs.writeFileSync(file, "document.title");
    for (const name of ["q.js", file]) expect(bx(["js", `@${name}`]).out).toBe('"Hi"\n');
  });

  test("a snap is saved where a Linux path says, and printed as one that opens here", () => {
    for (const args of [["a.png"], [path.join(dir, "b.png")], []]) {
      const saved = /^saved (\/\S+) \(/.exec(bx(["snap", ...args]).out)?.[1] ?? "";
      if (args.length > 0) expect(path.dirname(saved)).toBe(dir);
      expect(fs.statSync(saved).size).toBeGreaterThan(500);
      if (args.length === 0) fs.rmSync(saved);
    }
  });

  test("exit codes and stderr come through, from the daemon and from bx.exe", () => {
    const missed = bx(["click", "Nope", "--timeout", "200"]);
    expect([missed.exit, missed.out]).toEqual([1, ""]);
    expect(missed.err).toContain("target_not_found");
    expect(bx(["viewport", "wide"]).exit).toBe(2);
    expect(bx(["do", "js 1+1; click Nope --timeout 200"]).exit).toBe(1);
    expect(bx(["-"], "js 3+3\n").out).toBe("▸ js 3+3\n6\n");
  }, TIMEOUT);

  test("the command log knows which session sent it, either way", async () => {
    // Failures: a day's log that is full still takes those.
    bx(["js", "throw 7001"]); // straight to the daemon
    bx(["do", "js throw 7002"]); // handed to bx.exe
    const home = fs.readFileSync(path.join(os.homedir(), ".bx", "windows-home"), "utf8").trim();
    await Bun.sleep(300);
    // Named by local day, and bun test runs in UTC: the newest file is today's.
    const journal = path.join(home, ".bx", "journal");
    const today = fs.readdirSync(journal).filter((f) => /^\d{4}-\d\d-\d\d\.jsonl$/.test(f)).sort().at(-1) ?? "";
    const lines = fs.readFileSync(path.join(journal, today), "utf8").trimEnd().split("\n").slice(-3000);
    for (const what of ["throw 7001", "throw 7002"]) {
      const line = lines.findLast((l) => l.includes(`js ${what}`));
      expect(JSON.parse(line ?? "{}")).toMatchObject({ profile: PROFILE, session });
    }
  }, TIMEOUT);
});
