// Local file paths as a caller types them → a path this process can open, and
// back. Sal's daemons run on Windows and are driven from WSL, so either side's
// spelling can arrive on either side. node:* only (shared with the daemon).

import { existsSync } from "node:fs";
import * as path from "node:path";

/** The distro a `/home/...` path belongs to when the caller's cwd doesn't say. */
const DEFAULT_DISTRO = "sal";
const WSL_UNC = /^[\\/]{2}wsl(?:\.localhost|\$)[\\/]([^\\/]+)(?=[\\/]|$)/i;

/** `/mnt/c/x` → `C:\x`, `/w/x` → `W:\x`, any other Linux path → `\\wsl.localhost\<distro>\…`. */
export function toWindowsPath(posix: string, distro: string = DEFAULT_DISTRO): string {
  const drive = /^\/(?:mnt\/)?([a-z])(?:\/(.*))?$/i.exec(posix);
  if (drive?.[1] !== undefined) return path.win32.normalize(`${drive[1].toUpperCase()}:\\${drive[2] ?? ""}`);
  return path.win32.normalize(`\\\\wsl.localhost\\${distro}${posix}`);
}

/** `C:\x` → `/mnt/c/x` (`/w/x` for a drive that is itself a folder in this distro), `\\wsl.localhost\<d>\x` → `/x`. */
function toLinuxPath(windows: string, exists: (p: string) => boolean): string {
  const unc = WSL_UNC.exec(windows);
  if (unc) return path.posix.normalize(windows.slice(unc[0].length).replaceAll("\\", "/") || "/");
  const letter = windows.charAt(0).toLowerCase();
  const mount = exists(`/mnt/${letter}`) ? `/mnt/${letter}` : `/${letter}`;
  return path.posix.normalize(`${mount}/${windows.slice(2).replaceAll("\\", "/")}`);
}

/** A folder in a WSL distro, as Windows programs see it: the spelling WSL itself gives them as their cwd. */
export function windowsCwd(posix: string, distro: string): string {
  return /^\/mnt\/[a-z](\/|$)/i.test(posix) ? toWindowsPath(posix) : path.win32.normalize(`\\\\wsl.localhost\\${distro}${posix}`);
}

/**
 * Whether a distro has a drive at /mnt/<letter>, asked from Windows. The mounts
 * themselves don't show in \\wsl.localhost, so it looks for the exception: a
 * drive that is really a folder in the distro (W: is /w).
 */
const drives = new Map<string, boolean>();
function mounted(distro: string): (mount: string) => boolean {
  return (mount) => {
    const folder = `\\\\wsl.localhost\\${distro}\\${mount.slice("/mnt/".length)}`;
    const known = drives.get(folder) ?? existsSync(folder);
    drives.set(folder, known);
    return !known;
  };
}

/** A path this (Windows) process wrote, as a caller inside `distro` opens it. */
export function forCaller(windows: string, distro: string | undefined, exists = mounted(distro ?? DEFAULT_DISTRO)): string {
  if (distro === undefined || !/^([a-z]:[\\/]|[\\/]{2}wsl)/i.test(windows)) return windows;
  return toLinuxPath(windows, exists);
}

const PATH_FIELDS = ["dir", "videoPath", "mp4Path", "transcriptPath", "metaPath", "reportPath"];

/** A result with its file paths spelled for the caller: snaps, and what recordings write. */
export function pathsForCaller<T>(cmd: string, data: T, show: (p: string) => string): T {
  if (typeof data !== "object" || data === null) return data;
  const record = cmd === "recordStop" || cmd === "recordSave" || cmd === "recordDistill";
  const fields = cmd === "snap" ? ["path"] : record ? PATH_FIELDS : [];
  const out: T & object = { ...data };
  for (const field of fields) {
    const value: unknown = Reflect.get(out, field);
    if (typeof value === "string") Reflect.set(out, field, show(value));
  }
  const then: unknown = Reflect.get(out, "then");
  if (typeof then === "object" && then !== null && "snap" in then) {
    Reflect.set(out, "then", { ...then, snap: pathsForCaller("snap", then.snap, show) });
  }
  return out;
}

/** The absolute path on this machine's side; a relative one resolves against the caller's cwd. */
export function localFile(
  raw: string,
  cwd: string,
  platform: NodeJS.Platform = process.platform,
  exists: (p: string) => boolean = existsSync,
): string {
  if (platform === "win32") {
    // One leading slash is a Linux path; two are a UNC share.
    if (/^\/(?!\/)/.test(raw)) return toWindowsPath(raw, WSL_UNC.exec(cwd)?.[1]);
    return path.win32.resolve(cwd, raw);
  }
  if (platform === "linux" && (/^[a-z]:[\\/]/i.test(raw) || WSL_UNC.test(raw))) return toLinuxPath(raw, exists);
  return path.posix.resolve(cwd, raw);
}

/**
 * A file argument that isn't for upload (a screenshot, a script). From WSL
 * `/tmp/x` is the distro's; from a Windows shell it stays the root of the
 * current drive, as it always was.
 */
export function callerFile(raw: string, cwd: string, wsl?: string): string {
  const distro = wsl ?? WSL_UNC.exec(cwd)?.[1];
  return distro !== undefined && /^\/(?!\/)/.test(raw) ? toWindowsPath(raw, distro) : path.resolve(cwd, raw);
}

/** A path this process prints: Linux form when the Linux front door handed it the command (BX_WSL). */
export function shownPath(p: string): string {
  return process.platform === "win32" ? forCaller(p, process.env["BX_WSL"] || undefined) : p;
}
