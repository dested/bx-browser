// argv → globals + verb. Shared by the Bun CLI and the daemon's /argv route:
// node:* only, no Bun APIs, nothing Node's type stripping can't erase.

import { CHROME_PROFILE, DEFAULT_DEADLINE_MS, OPEN_WAIT_MS } from "../constants.ts";
import type { ClientTag, Cmd } from "../protocol.ts";
import { CliError } from "./errors.ts";

/** The caller's environment variables argv handling reads. */
export interface ArgvEnv {
  BX_TIMING?: string;
  MSYSTEM?: string;
  EXEPATH?: string;
  CLAUDE_CODE_SESSION_ID?: string;
}

export interface Globals {
  profile: string;
  // undefined = the user did not ask; adopt whatever daemon is already running.
  headless: boolean | undefined;
  // --gpu for a daemon this command starts; undefined = BX_GPU or Chrome's own pick.
  gpu: string | undefined;
  // --chrome-arg switches (repeatable) for a daemon this command starts.
  chromeArgs: string[];
  // --sound: a daemon this command starts launches Chrome unmuted (headless mutes it otherwise).
  sound: boolean;
  json: boolean;
  // Per-command daemon deadline (--deadline <ms>); undefined = client default.
  deadlineMs: number | undefined;
  // True while running a `bx -` / `bx do` batch: stdin is the script.
  batch: boolean;
}

// MSYS path conversion: Git Bash rewrites a bare `/foo` argument to
// `<EXEPATH>/foo` before bx ever sees it, corrupting urls, xpath targets and
// filters. Undo it by stripping that exact prefix back off — nothing else.
export function repairMsysArgs(argv: string[], env: ArgvEnv): string[] {
  const msystem = env.MSYSTEM;
  const exePath = env.EXEPATH;
  if (msystem === undefined || msystem === "" || exePath === undefined) return argv;
  const prefix = exePath.replace(/\\/g, "/").replace(/\/+$/, "");
  if (prefix.length === 0) return argv;
  const marker = `${prefix.toLowerCase()}/`;
  return argv.map((arg) => {
    const normalized = arg.replace(/\\/g, "/");
    if (!normalized.toLowerCase().startsWith(marker)) return arg;
    return normalized.slice(prefix.length);
  });
}

export function wantsHelp(argv: string[]): boolean {
  return argv.some((arg) => arg === "--help" || arg === "-h");
}

export function extractGlobals(argv: string[]): { globals: Globals; rest: string[] } {
  const rest: string[] = [];
  let profile = "default";
  let headless: boolean | undefined;
  let gpu: string | undefined;
  const chromeArgs: string[] = [];
  let sound = false;
  let json = false;
  let deadlineMs: number | undefined;

  let chrome = false;
  let named = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === undefined) continue;
    if (arg === "--profile") {
      const value = argv[i + 1];
      if (value === undefined) throw new CliError(2, "--profile needs a name");
      profile = value;
      named = true;
      i++;
      continue;
    }
    if (arg === "--chrome") {
      chrome = true;
      continue;
    }
    if (arg === "--headless") {
      headless = true;
      continue;
    }
    if (arg === "--sound") {
      sound = true;
      continue;
    }
    if (arg === "--json") {
      json = true;
      continue;
    }
    if (arg === "--gpu") {
      const value = argv[i + 1];
      if (value === undefined || value.trim() === "") {
        throw new CliError(2, "--gpu takes high-performance, low-power, or part of an adapter name (nvidia, 4090, intel)");
      }
      gpu = value;
      i++;
      continue;
    }
    if (arg === "--chrome-arg") {
      const value = argv[i + 1];
      if (value === undefined || !value.startsWith("--")) {
        throw new CliError(2, "--chrome-arg takes one Chrome switch, e.g. --chrome-arg --use-angle=d3d11");
      }
      chromeArgs.push(value);
      i++;
      continue;
    }
    if (arg === "--deadline") {
      const ms = Number(argv[i + 1]);
      if (!Number.isInteger(ms) || ms < 1000) {
        throw new CliError(2, "--deadline takes a whole number of milliseconds, 1000 or more");
      }
      deadlineMs = ms;
      i++;
      continue;
    }
    rest.push(arg);
  }
  if (chrome) {
    // --chrome drives Sal's own Chrome: there is no bx profile, mode or launch switch to pick.
    if (named && profile !== CHROME_PROFILE) throw new CliError(2, "--chrome drives your own Chrome; drop --profile");
    if (headless === true || gpu !== undefined || chromeArgs.length > 0 || sound) {
      throw new CliError(2, "--chrome attaches to your own Chrome; --headless, --gpu, --chrome-arg and --sound don't apply");
    }
    profile = CHROME_PROFILE;
  }
  return { globals: { profile, headless, gpu, chromeArgs, sound, json, deadlineMs, batch: false }, rest };
}

/** Removes `name` from args; true when it was there. */
export function takeFlag(args: string[], name: string): boolean {
  const i = args.indexOf(name);
  if (i === -1) return false;
  args.splice(i, 1);
  return true;
}

/** Removes `name <value>` from args and returns the value. */
export function takeOption(args: string[], name: string): string | undefined {
  const i = args.indexOf(name);
  if (i === -1) return undefined;
  const value = args[i + 1];
  if (value === undefined) throw new CliError(2, `${name} needs a value`);
  args.splice(i, 2);
  return value;
}

/**
 * Verbs only the Bun CLI runs: they read stdin, spawn processes, sweep the
 * disk or manage daemons. dotnet/bx/Program.cs keeps the same list.
 */
export const LOCAL_VERBS: ReadonlySet<string> = new Set([
  "run",
  "agent",
  "bench",
  "-",
  "do",
  "install-skill",
  "chrome",
  "profiles",
  "stop",
  "doctor",
  "gc",
  "help",
  "-h",
  "--help",
]);

/**
 * The daemon-side deadline for a command: an explicit one wins; otherwise a
 * command with its own timeoutMs gets that plus 5 s of headroom, so a long
 * `--timeout` is never cut short by the default.
 */
export function deadlineFor(c: Cmd, explicit?: number): number {
  if (explicit !== undefined) return explicit;
  const own = "timeoutMs" in c && typeof c.timeoutMs === "number" ? c.timeoutMs + 5000 : 0;
  return Math.max(DEFAULT_DEADLINE_MS, own, openWaitMs(c));
}

/** open with something to wait for: the wait comes after a page load that has its own 10 s. */
export function openWaitMs(c: Cmd): number {
  if (c.cmd !== "open" || (c.until === undefined && c.js === undefined && c.idle !== true)) return 0;
  return (c.timeoutMs ?? OPEN_WAIT_MS) + DEFAULT_DEADLINE_MS;
}

/**
 * The stderr note for a caller that asked for a mode the running daemon isn't
 * in, or null. Without `explicit` an ordinary command adopts whatever daemon
 * is up, silently.
 */
export function modeNoteText(
  run: { profile: string; headless: boolean; gpu?: string | undefined; sound?: boolean | undefined },
  opts: { headless: boolean; explicit?: boolean; gpu?: string | undefined; sound?: boolean | undefined },
): string | null {
  const stop = `\`bx --profile ${run.profile} stop\` first`;
  let note = "";
  if (opts.explicit === true && run.headless !== opts.headless) {
    note += `note: reusing the running ${run.headless ? "headless" : "headed"} daemon for "${run.profile}" — ${stop} to change mode\n`;
  }
  if (opts.gpu !== undefined && opts.gpu !== run.gpu) {
    const current = run.gpu === undefined ? "with no --gpu" : `with --gpu ${run.gpu}`;
    note += `note: the running daemon for "${run.profile}" started ${current} — ${stop} to change GPU\n`;
  }
  // A headed Chrome plays sound anyway.
  if (opts.sound === true && run.sound !== true && run.headless) {
    note += `note: the running daemon for "${run.profile}" started without --sound, so its Chrome is muted — ${stop} to change it\n`;
  }
  return note === "" ? null : note;
}

/** The CLIENT_HEADER value: who is driving the daemon, for /debug. */
export function encodeClientTag(tag: ClientTag): string {
  return encodeURIComponent(JSON.stringify(tag));
}
