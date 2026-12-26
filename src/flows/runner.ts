// Replays flow files. Zero model tokens: import the module, run its steps in a
// tab of their own, print a one-line verdict; many of them, several at once. On failure, print the near
// matches, save a screenshot and an els dump beside the flow, and surface the
// tab's console errors that most often explain it.

import { plugin } from "bun";
import { readdir, stat } from "node:fs/promises";
import * as path from "node:path";
import { pathToFileURL } from "node:url";
import { callerFile, shownPath } from "../argv/paths.ts";
import { CliError, cmd, formatConsoleEntry, renderEl } from "../client.ts";
import { FlowAssertionError, FlowContext, FlowStepError } from "./api.ts";
import type { Flow } from "./api.ts";
import type { RecordStopResult } from "../protocol.ts";

const FAILURE_CONSOLE_LINES = 5;

// Flow files live in the user's project, where "bx/flow" (this package's
// exports map) does not resolve. Bun's runtime onResolve hook never sees bare
// specifiers (verified on 1.3.10 — only relative ones reach it), so the alias
// is applied when the flow module is loaded: its "bx/flow" import is rewritten
// to this file's sibling api.ts. Bun-only, which is how the CLI always runs.
const FLOW_API_PATH = path.join(import.meta.dir, "api.ts");
const FLOW_SPECIFIER = /(\bfrom\s*|\bimport\s*\(\s*)(["'])bx\/flow\2/g;
const LOADERS: Record<string, "ts" | "tsx" | "js" | "jsx"> = {
  ".ts": "ts", ".mts": "ts", ".cts": "ts", ".tsx": "tsx",
  ".js": "js", ".mjs": "js", ".cjs": "js", ".jsx": "jsx",
};
const aliased = new Set<string>();

function escapeRegExp(s: string): string {
  return s.replace(/[\\^$*+?.()|[\]{}]/g, "\\$&");
}

// Registered per flow file so the hook never intercepts unrelated modules —
// an onLoad hook must return contents for everything its filter matches.
export function aliasFlowImport(abs: string): void {
  if (aliased.has(abs)) return;
  aliased.add(abs);
  const loader = LOADERS[path.extname(abs).toLowerCase()] ?? "ts";
  plugin({
    name: "bx-flow-alias",
    setup(build) {
      build.onLoad({ filter: new RegExp(`^${escapeRegExp(abs)}$`) }, async (args) => {
        const source = await Bun.file(args.path).text();
        const contents = source.replace(
          FLOW_SPECIFIER,
          (_match, lead: string) => `${lead}${JSON.stringify(FLOW_API_PATH)}`,
        );
        return { contents, loader };
      });
    },
  });
}

function isFlow(value: unknown): value is Flow {
  if (typeof value !== "object" || value === null) return false;
  return typeof Reflect.get(value, "name") === "string" &&
    typeof Reflect.get(value, "fn") === "function";
}

function slugify(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug.length > 0 ? slug : "flow";
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/**
 * The step an error came from, also when the flow wrapped it (`new Error(…, { cause })`)
 * or ran more steps before throwing it. Null when the flow made the error itself.
 */
function failedStep(err: unknown): string | null {
  for (let e: unknown = err, i = 0; e instanceof Error && i < 5; e = e.cause, i++) {
    if (e instanceof FlowStepError) return e.label;
  }
  return null;
}

/** Why a flow file didn't load; Bun's own errors know the line. */
function loadError(err: unknown): string {
  const at: unknown = typeof err === "object" && err !== null ? Reflect.get(err, "position") : undefined;
  if (typeof at !== "object" || at === null) return errorMessage(err);
  return `line ${String(Reflect.get(at, "line"))}: ${errorMessage(err)}: ${String(Reflect.get(at, "lineText")).trim().slice(0, 120)}`;
}

/** `<dir>/<name>` of a flow file minus `.flow.ts` (or its extension): failure artifacts sit beside it. */
export function failureBase(abs: string): string {
  const name = path.basename(abs).replace(/\.flow\.[cm]?[jt]sx?$/i, "").replace(/\.[cm]?[jt]sx?$/i, "");
  return path.join(path.dirname(abs), name);
}

export interface RunOptions {
  profile: string;
  headless?: boolean | undefined;
  /** Film the flow (one at a time: a recording follows one tab). */
  record?: boolean;
  /** See FlowContextOptions.strict; an uncaught error on the page fails it too. */
  strict?: boolean;
}

/** One flow's outcome. */
export interface FlowRun {
  /** Its file name without .flow.ts: what `bx run <name>` takes. */
  name: string;
  file: string;
  ok: boolean;
  ms: number;
  steps: number;
  /** Failed: the step it was at, and why. */
  at?: string;
  error?: string;
  /** Failed: near matches, the page's console errors, and the files saved beside the flow. */
  details?: string[];
}

type Print = (line: string) => void;
const toStdout: Print = (line) => {
  process.stdout.write(`${line}\n`);
};

async function loadFlow(abs: string): Promise<Flow> {
  aliasFlowImport(abs);
  const mod: unknown = await import(pathToFileURL(abs).href);
  const flow = typeof mod === "object" && mod !== null ? Reflect.get(mod, "default") : undefined;
  if (!isFlow(flow)) throw new CliError(2, `not a flow file — default-export flow(name, fn): ${abs}`);
  return flow;
}

/** Runs one flow in a tab of its own; `print` gets a line per step and note. */
async function play(flow: Flow, abs: string, opts: RunOptions, print: Print): Promise<FlowRun> {
  const start = opts.headless === undefined ? undefined : { headless: opts.headless };
  const slug = slugify(flow.name);
  if (opts.record === true) {
    // The flow's tab opens on its first step and takes the front; follow moves the capture onto it.
    const res = await cmd(opts.profile, { cmd: "recordStart", slug, follow: true }, start);
    if (!res.ok) throw new CliError(1, `could not start recording: ${res.error.message}`);
  }

  const run: FlowRun = { name: path.basename(failureBase(abs)), file: abs, ok: false, ms: 0, steps: 0 };
  let at = "start";
  const ctx = new FlowContext(
    opts.profile,
    {
      onStep(label, ms) {
        run.steps++;
        at = label;
        print(`  • ${label} (${ms}ms)`);
      },
      onNote: (text) => print(`    ${text}`),
    },
    // A recording captures the tab the flow drives, which must be in front to paint.
    { headless: opts.headless, background: opts.record !== true, strict: opts.strict === true },
  );

  const started = Date.now();
  try {
    await flow.fn(ctx);
    if (opts.strict === true) {
      const thrown = (await ctx.consoleErrors()).filter((e) => e.level === "pageerror");
      if (thrown[0]) throw new FlowAssertionError(`the page threw: ${thrown[0].text.split("\n")[0] ?? ""}`);
    }
    run.ok = true;
    run.ms = Date.now() - started;
  } catch (err) {
    run.ms = Date.now() - started;
    run.at = failedStep(err) ?? at;
    run.error =
      err instanceof FlowAssertionError
        ? err.detail
        : err instanceof FlowStepError
          ? `${err.error.code}: ${err.error.message}`
          : errorMessage(err);
    run.details = await failureDetails(ctx, err, failureBase(abs));
  } finally {
    if (opts.record === true) {
      const outDir = path.resolve(process.cwd(), "recordings", slug);
      const res = await cmd<RecordStopResult>(opts.profile, { cmd: "recordStop", outDir });
      if (!res.ok) process.stderr.write(`✗ recording: ${res.error.message}\n`);
      else {
        const note = res.data.distill === "running" ? " (report.md distills in the background)" : "";
        print(`recording → ${shownPath(outDir)}${note}`);
      }
    }
    // Only after recordStop: closing the recorded tab first ends its capture early.
    await ctx.close();
  }
  return run;
}

async function failureDetails(ctx: FlowContext, err: unknown, base: string): Promise<string[]> {
  const near = err instanceof FlowStepError ? (err.error.nearMatches ?? []) : [];
  return [
    ...(near.length > 0 ? ["near matches:", ...near.map((el) => `  ${renderEl(el)}`)] : []),
    ...(await ctx.captureFailure(base)).map((file) => `saved ${shownPath(file)}`),
    ...(await ctx.consoleErrors()).slice(-FAILURE_CONSOLE_LINES).map(formatConsoleEntry),
  ];
}

/** `bx run <flow>`: every step as it happens, then PASS or FAIL. */
export async function runFlow(file: string, opts: RunOptions): Promise<boolean> {
  const abs = callerFile(file, process.cwd(), process.env["BX_WSL"] || undefined);
  const flow = await loadFlow(abs);
  const run = await play(flow, abs, opts, toStdout);
  if (run.ok) toStdout(`PASS ${flow.name} (${run.ms}ms, ${run.steps} steps)`);
  else {
    toStdout(`FAIL ${flow.name} at ${run.at ?? "start"}: ${run.error ?? ""}`);
    for (const line of run.details ?? []) toStdout(`  ${line}`);
  }
  return run.ok;
}

const FLOW_FILE = /\.flow\.[cm]?[jt]sx?$/i;

/**
 * The flows `args` name, in order and once each: a file, a folder (every
 * *.flow.ts under it), or a flow's bare name, which is flows/<name>.flow.ts.
 */
export async function flowFiles(args: string[], cwd = process.cwd(), wsl = process.env["BX_WSL"] || undefined): Promise<string[]> {
  const found = new Set<string>();
  for (const arg of args) {
    const abs = callerFile(arg, cwd, wsl);
    const kind = await stat(abs).catch(() => null);
    if (kind?.isDirectory()) {
      const inside = (await readdir(abs, { recursive: true }))
        .filter((f) => FLOW_FILE.test(f) && !/(^|[\\/])node_modules[\\/]/.test(f))
        .sort();
      if (inside.length === 0) throw new CliError(2, `no *.flow.ts files in ${shownPath(abs)}`);
      for (const f of inside) found.add(path.join(abs, f));
      continue;
    }
    const named = path.resolve(cwd, "flows", `${arg}.flow.ts`);
    if (kind?.isFile()) found.add(abs);
    else if (/^[\w.-]+$/.test(arg) && (await stat(named).catch(() => null))?.isFile()) found.add(named);
    else throw new CliError(2, `no flow at ${shownPath(abs)}${/^[\w.-]+$/.test(arg) ? `, nor at ${shownPath(named)}` : ""}`);
  }
  return [...found];
}

export interface SuiteOptions extends RunOptions {
  /** How many run at once, each in its own tab of the one browser. */
  parallel?: number;
  /** Print the steps of every flow, not just what failed. */
  verbose?: boolean;
  json?: boolean;
}

/** `bx run <many>`: a line per flow as it finishes, what failed and why, and the count. */
export async function runSuite(files: string[], opts: SuiteOptions): Promise<boolean> {
  const print: Print = opts.json === true ? () => undefined : toStdout;
  // A flow's own console.log would land in the middle of the JSON.
  const log = console.log;
  if (opts.json === true) console.log = console.error;
  const began = Date.now();
  const width = Math.min(40, Math.max(...files.map((f) => path.basename(failureBase(f)).length)));
  const runs: FlowRun[] = [];
  const queue = [...files];
  const worker = async (): Promise<void> => {
    for (let abs = queue.shift(); abs !== undefined; abs = queue.shift()) {
      const steps: string[] = [];
      let run: FlowRun;
      try {
        run = await play(await loadFlow(abs), abs, opts, (line) => steps.push(line));
      } catch (err) {
        // The file itself: a syntax error, a missing import, no flow in it.
        run = { name: path.basename(failureBase(abs)), file: abs, ok: false, ms: 0, steps: 0, at: "load", error: loadError(err) };
      }
      runs.push(run);
      print(`${run.ok ? "✓" : "✗"} ${run.name.padEnd(width)}  ${String(run.ms).padStart(6)}ms  ${run.steps} step${run.steps === 1 ? "" : "s"}`);
      if (opts.verbose === true) for (const line of steps) print(`  ${line}`);
      if (!run.ok) for (const line of [`at ${run.at ?? "start"}: ${run.error ?? ""}`, ...(run.details ?? [])]) print(`    ${line.replaceAll("\n", "\n    ")}`);
    }
  };
  try {
    // Started here, or the first flows would each start a browser of their own.
    const up = await cmd(opts.profile, { cmd: "status" }, opts.headless === undefined ? undefined : { headless: opts.headless });
    if (!up.ok) throw new CliError(3, up.error.message);
    await Promise.all(Array.from({ length: Math.min(opts.parallel ?? 1, files.length) }, worker));
  } finally {
    console.log = log;
  }

  const failed = runs.filter((r) => !r.ok);
  const ms = Date.now() - began;
  if (opts.json === true) {
    const flows = runs.map((r) => ({ ...r, file: shownPath(r.file) }));
    process.stdout.write(`${JSON.stringify({ ok: failed.length === 0, passed: runs.length - failed.length, failed: failed.length, ms, flows })}\n`);
  } else {
    print(`${runs.length - failed.length} passed, ${failed.length} failed (${(ms / 1000).toFixed(1)}s)`);
    // Far up the screen by now, and ready to paste after `bx run`.
    if (failed.length > 0 && runs.length > 5) print(`failed: ${failed.map((r) => r.name).join(" ")}`);
  }
  return failed.length === 0;
}
