// Profiles that go away on their own. Agents name a profile for a task and never
// come back to it; by 2026-12 there were 834 of them, 86 GB. A profile bx creates
// now carries a stamp (bx.json in its folder), and a stamped one that nobody has
// used for BX_PROFILE_DAYS (default 14; 0 keeps them all) is deleted.
//
// Never: a profile without a stamp (made before there were any: `bx gc` lists
// those), `default`, one marked with `bx profiles keep <name>`, one with a daemon
// or a Chrome on it.
//
// Node runtime (like the rest of src/daemon); the CLI uses it too.

import { appendFile, lstat, mkdir, readFile, readdir, rename, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { CHROME_PROFILE, LOGS_DIR, PROFILES_DIR } from "../constants.ts";
import { liveDaemonPid, profileLocks } from "./orphans.ts";

const DAY_MS = 86_400_000;
export const DEFAULT_PROFILE_DAYS = 14;
const STAMP = "bx.json";
/** Expired profiles are moved here first, then deleted: a move fails while anything has the profile open. */
export const EXPIRED_DIR = "expired";
export const EXPIRED_LOG = "expired-profiles.log"; // in ~/.bx/logs

export interface ProfileStamp {
  v: 1;
  /** When bx created the profile (ISO). Absent on an older profile that was only marked to keep. */
  created?: string;
  keep?: boolean;
}

export function profileDays(raw = process.env["BX_PROFILE_DAYS"]): number {
  if (raw === undefined || raw.trim() === "") return DEFAULT_PROFILE_DAYS;
  const n = Number(raw);
  return Number.isFinite(n) ? n : DEFAULT_PROFILE_DAYS;
}

export async function readStamp(profileDir: string): Promise<ProfileStamp | null> {
  try {
    const v: unknown = JSON.parse(await readFile(path.join(profileDir, STAMP), "utf8"));
    if (typeof v !== "object" || v === null) return null;
    const created: unknown = Reflect.get(v, "created");
    return { v: 1, ...(typeof created === "string" ? { created } : {}), ...(Reflect.get(v, "keep") === true ? { keep: true } : {}) };
  } catch {
    return null;
  }
}

/** Called before the first launch: a profile whose folder doesn't exist yet is bx's to expire. */
export async function stampNewProfile(profileDir: string, now = Date.now()): Promise<void> {
  try {
    await mkdir(profileDir);
  } catch {
    return; // it was there already
  }
  const stamp: ProfileStamp = { v: 1, created: new Date(now).toISOString() };
  await writeFile(path.join(profileDir, STAMP), `${JSON.stringify(stamp)}\n`);
}

/** Marks a profile to keep (or not). False when there is no such profile. */
export async function keepProfile(profileDir: string, keep: boolean): Promise<boolean> {
  if (!(await lstat(profileDir).catch(() => null))?.isDirectory()) return false;
  const { created } = (await readStamp(profileDir)) ?? {};
  const stamp: ProfileStamp = { v: 1, ...(created === undefined ? {} : { created }), ...(keep ? { keep: true } : {}) };
  await writeFile(path.join(profileDir, STAMP), `${JSON.stringify(stamp)}\n`);
  return true;
}

/** Newest of the files a session touches, or the folder's own time. */
export async function lastUsedOf(profileDir: string, logFile: string): Promise<number> {
  const files = [path.join(profileDir, "Default", "Preferences"), path.join(profileDir, "Local State"), logFile];
  const times = await Promise.all(files.map(async (f) => (await stat(f).catch(() => null))?.mtimeMs ?? 0));
  return Math.max(...times) || ((await stat(profileDir).catch(() => null))?.mtimeMs ?? Date.now());
}

export interface Expired {
  name: string;
  lastUsed: number;
}

/**
 * Deletes the stamped profiles nobody has used for `days`, and whatever an
 * earlier sweep moved but didn't finish deleting.
 */
export async function expireProfiles(bxDir: string, opts: { days?: number; now?: number } = {}): Promise<Expired[]> {
  const days = opts.days ?? profileDays();
  const now = opts.now ?? Date.now();
  const gone: Expired[] = [];
  if (days <= 0) return gone;
  const profilesDir = path.join(bxDir, PROFILES_DIR);
  const logsDir = path.join(bxDir, LOGS_DIR);
  const trash = path.join(bxDir, EXPIRED_DIR);
  const entries = await readdir(profilesDir, { withFileTypes: true }).catch(() => []);
  for (const entry of entries) {
    // isDirectory is false for a link or junction: never followed, never moved.
    if (!entry.isDirectory() || entry.name === "default" || entry.name === CHROME_PROFILE) continue;
    const { name } = entry;
    const dir = path.join(profilesDir, name);
    const stamp = await readStamp(dir);
    if (stamp?.created === undefined || stamp.keep === true) continue;
    const lastUsed = await lastUsedOf(dir, path.join(logsDir, `${name}.log`));
    if (now - lastUsed <= days * DAY_MS) continue;
    if ((await liveDaemonPid(name, bxDir)) !== null) continue;
    // Windows refuses to move a folder with an open file in it; elsewhere Chrome's lock says so.
    if (process.platform !== "win32" && (await profileLocks(dir)).length > 0) continue;
    try {
      await mkdir(trash, { recursive: true });
      await rename(dir, path.join(trash, `${name}-${now}`));
    } catch {
      continue; // in use, or another daemon's sweep has it
    }
    gone.push({ name, lastUsed });
    for (const log of [`${name}.log`, `${name}.1.log`]) await rm(path.join(logsDir, log), { force: true }).catch(() => undefined);
  }
  if (gone.length > 0) {
    const lines = gone.map((p) => `${new Date(now).toISOString()} ${p.name} last used ${new Date(p.lastUsed).toISOString().slice(0, 10)}\n`);
    await appendFile(path.join(logsDir, EXPIRED_LOG), lines.join("")).catch(() => undefined);
  }
  for (const left of await readdir(trash).catch(() => [])) {
    await rm(path.join(trash, left), { recursive: true, force: true, maxRetries: 2 }).catch(() => undefined);
  }
  return gone;
}
