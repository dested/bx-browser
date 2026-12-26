// The daemon's POST /argv: a whole bx command line in, the bytes the Bun CLI
// would have printed out. bx.exe (dotnet/bx) posts here so a single command
// costs one native process start instead of a Bun one. Runs under Node inside
// the daemon: node:* only, no Bun APIs.

import type { ArgvRequest, ArgvResponse, Cmd, CmdResult } from "../protocol.ts";
import { toEnvelope, isRecord } from "./envelope.ts";
import { forCaller, pathsForCaller, windowsCwd } from "./paths.ts";
import {
  type ArgvEnv,
  type Globals,
  deadlineFor,
  encodeClientTag,
  extractGlobals,
  modeNoteText,
  repairMsysArgs,
  wantsHelp,
} from "./parse.ts";
import { isServed, reportFailure, reportTiming, runVerb, type VerbIO } from "./verbs.ts";

export interface ArgvDeps {
  profile: string;
  headless: boolean;
  gpu?: string | undefined; // the --gpu the daemon was started with
  sound?: boolean | undefined; // it was started with --sound
  /**
   * Runs one /cmd body exactly as POST /cmd does (schema check, journal,
   * deadline, log line) and returns its envelope.
   */
  runCmd(body: unknown, clientHeader: string, deadlineHeader: string): Promise<CmdResult>;
}

const FALLBACK: ArgvResponse = { fallback: true };

/** `js -` is only the caller's to read; anything longer than this isn't a script. */
const STDIN_MAX = 5_000_000;

const ENV_KEYS = ["BX_TIMING", "MSYSTEM", "EXEPATH", "CLAUDE_CODE_SESSION_ID"] as const;

function toArgvRequest(v: unknown): ArgvRequest | null {
  if (!isRecord(v)) return null;
  const { argv, cwd, pid, env, stdin, wsl } = v;
  if (!Array.isArray(argv) || !argv.every((a): a is string => typeof a === "string")) return null;
  if (typeof cwd !== "string" || cwd === "") return null;
  if (pid !== undefined && (typeof pid !== "number" || !Number.isInteger(pid))) return null;
  if (stdin !== undefined && (typeof stdin !== "string" || stdin.length > STDIN_MAX)) return null;
  // It goes into a \\wsl.localhost\<distro> path.
  if (wsl !== undefined && (typeof wsl !== "string" || !/^[\w.-]+$/.test(wsl))) return null;
  const cleanEnv: ArgvEnv = {};
  if (env !== undefined) {
    if (!isRecord(env)) return null;
    for (const key of ENV_KEYS) {
      const value = env[key];
      if (typeof value === "string") cleanEnv[key] = value;
    }
  }
  return {
    argv,
    cwd,
    ...(pid === undefined ? {} : { pid }),
    ...(stdin === undefined ? {} : { stdin }),
    ...(wsl === undefined ? {} : { wsl }),
    env: cleanEnv,
  };
}

export async function serveArgv(body: unknown, deps: ArgvDeps): Promise<ArgvResponse> {
  const req = toArgvRequest(body);
  if (req === null) return FALLBACK;
  const argv = repairMsysArgs(req.argv, req.env);
  // Usage errors in the globals, help and a bare `bx` all print from the CLI.
  if (wantsHelp(argv)) return FALLBACK;
  let parsed: { globals: Globals; rest: string[] };
  try {
    parsed = extractGlobals(argv);
  } catch {
    return FALLBACK;
  }
  const g = parsed.globals;
  const [command, ...args] = parsed.rest;
  if (command === undefined) return FALLBACK;
  const { stdin } = req;
  if (g.profile !== deps.profile || !isServed(command, args, stdin !== undefined)) return FALLBACK;
  // Only a daemon on Windows has two spellings to translate between.
  const wsl = process.platform === "win32" ? req.wsl : undefined;
  const cwd = wsl === undefined ? req.cwd : windowsCwd(req.cwd, wsl);

  const startedAt = performance.now();
  let stdout = "";
  let stderr = "";
  const io: VerbIO = {
    cwd,
    ...(wsl === undefined ? {} : { wsl }),
    ...(stdin === undefined ? {} : { readStdin: () => Promise.resolve(stdin) }),
    env: req.env,
    stdout: (chunk) => {
      stdout += chunk;
    },
    stderr: (chunk) => {
      stderr += chunk;
    },
    elapsedMs: () => Math.round(performance.now() - startedAt),
    send: async <T>(c: Cmd, globals: Globals): Promise<CmdResult<T>> => {
      const note = modeNoteText(
        { profile: deps.profile, headless: deps.headless, gpu: deps.gpu, sound: deps.sound },
        { headless: globals.headless ?? false, explicit: globals.headless !== undefined, gpu: globals.gpu, sound: globals.sound },
      );
      if (note !== null) stderr += note;
      const tag = encodeClientTag({
        session: req.env.CLAUDE_CODE_SESSION_ID || undefined,
        cwd,
        pid: req.pid,
        via: command,
      });
      const result = await deps.runCmd(c, tag, String(deadlineFor(c, globals.deadlineMs)));
      // Through JSON and the client's own envelope check, so the payload is
      // exactly what the CLI would have parsed off the wire.
      const envelope = toEnvelope(JSON.parse(JSON.stringify(result)));
      if (envelope === null) throw new Error("unexpected daemon response (HTTP 200)");
      if (!envelope.ok) return { ok: false, error: envelope.error };
      // The envelope is checked; the payload shape is the command's contract in
      // protocol.ts and is trusted here, as in client.ts's post().
      const data = pathsForCaller(c.cmd, envelope.data as T, (p) => forCaller(p, wsl));
      return envelope.relaunched ? { ok: true, data, relaunched: true } : { ok: true, data };
    },
  };

  let exit: number;
  try {
    exit = await runVerb(g, command, args, io);
  } catch (err: unknown) {
    exit = reportFailure(io, err);
  }
  reportTiming(io);
  return { stdout, stderr, exit };
}
