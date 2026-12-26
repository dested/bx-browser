// Zod-free constants shared by the CLI hot path and the daemon. protocol.ts
// re-exports every one of them; import from here only where load time matters
// (the CLI's per-call startup), so a `bx` call never pays for building the
// protocol's zod schemas.

export const BX_DIR_NAME = ".bx"; // under os.homedir()
export const RUN_DIR = "run"; // ~/.bx/run/<profile>.json
export const PROFILES_DIR = "profiles"; // ~/.bx/profiles/<name> (chrome user-data-dir)
export const SNAPS_DIR = "snaps"; // ~/.bx/snaps/<ts>.png
export const LOGS_DIR = "logs"; // ~/.bx/logs/<profile>.log (daemon stdout/stderr)
export const EXTENSION_DIR = "extension"; // ~/.bx/extension (unpacked; `bx chrome install` builds it)
export const JOURNAL_DIR = "journal"; // ~/.bx/journal/<YYYY-MM-DD>.jsonl (every command, every daemon)

// Who sent a /cmd: see ClientTag in protocol.ts.
export const CLIENT_HEADER = "x-bx-client";

// Per-command deadline, sent as a request header (not part of Cmd): the
// daemon answers `deadline` when a command runs longer. Default 10 s, clamped
// to 1 s..10 min; drive gets its own timeoutMs + 5 s; recordings are exempt.
export const DEADLINE_HEADER = "x-bx-deadline-ms";
export const DEFAULT_DEADLINE_MS = 10_000;
/** open --until, --js and --idle: a page on its way takes longer than one that's there. */
export const OPEN_WAIT_MS = 10_000;

// bx --chrome (daemon/relay.ts, extension/): `--chrome` is `--profile chrome`,
// whose daemon attaches to the windows Sal lends through the bx extension
// instead of launching a Chrome of its own.
export const CHROME_PROFILE = "chrome";
// The relay's fixed port (next to the site's dev port, 7310): the extension
// can't read a run file. BX_CHROME_PORT moves the daemon's; the extension's own
// setting must match.
export const BRIDGE_PORT = 7311;
