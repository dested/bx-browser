// Local file paths as a caller types them → a path this process can open.
// Sal's bx.exe is a Windows program called from WSL, so either side's spelling
// can arrive on either side. node:* only (shared with the daemon).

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
