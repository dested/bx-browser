// Windows ⇄ WSL path spelling for files handed to a page. No browser.
//
//   bun test tests/paths.test.ts

import { expect, test } from "bun:test";
import { callerFile, forCaller, localFile, pathsForCaller, windowsCwd } from "../src/argv/paths.ts";

const win = (raw: string, cwd = "W:\\code\\studio"): string => localFile(raw, cwd, "win32");
const linux = (raw: string): string => localFile(raw, "/w/code/studio", "linux", (p) => p === "/mnt/c");

test("bx.exe opens what a WSL caller names", () => {
  expect(win("W:\\junk\\studio\\exports\\x.mp4")).toBe("W:\\junk\\studio\\exports\\x.mp4");
  expect(win("W:/junk/x.mp4")).toBe("W:\\junk\\x.mp4");
  expect(win("/w/junk/studio/a b.mp4")).toBe("W:\\junk\\studio\\a b.mp4");
  expect(win("/mnt/c/code/x.png")).toBe("C:\\code\\x.png");
  expect(win("/home/dested/x.png")).toBe("\\\\wsl.localhost\\sal\\home\\dested\\x.png");
  expect(win("/tmp/x.png", "\\\\wsl.localhost\\Ubuntu\\home\\me")).toBe("\\\\wsl.localhost\\Ubuntu\\tmp\\x.png");
  expect(win("//wsl.localhost/sal/tmp/x.png")).toBe("\\\\wsl.localhost\\sal\\tmp\\x.png");
  expect(win("exports/x.mp4")).toBe("W:\\code\\studio\\exports\\x.mp4");
});

test("bx in WSL opens what a Windows caller names", () => {
  expect(linux("C:\\code\\x.png")).toBe("/mnt/c/code/x.png");
  expect(linux("W:\\junk\\x.mp4")).toBe("/w/junk/x.mp4");
  expect(linux("\\\\wsl.localhost\\sal\\home\\dested\\x.png")).toBe("/home/dested/x.png");
  expect(linux("/w/junk/x.mp4")).toBe("/w/junk/x.mp4");
  expect(linux("exports/x.mp4")).toBe("/w/code/studio/exports/x.mp4");
});

// W: is the folder /w in the distro; every other drive is under /mnt.
const show = (p: string): string => forCaller(p, "sal", (mount) => mount !== "/mnt/w");

test("a WSL caller gets paths it can open", () => {
  expect(show("C:\\Users\\me\\.bx\\snaps\\a.png")).toBe("/mnt/c/Users/me/.bx/snaps/a.png");
  expect(show("W:\\junk\\a.png")).toBe("/w/junk/a.png");
  expect(show("\\\\wsl.localhost\\sal\\tmp\\a.png")).toBe("/tmp/a.png");
  expect(show("/already/linux")).toBe("/already/linux");
  expect(forCaller("C:\\x", undefined)).toBe("C:\\x"); // a Windows caller
});

test("its cwd reaches the daemon the way WSL itself spells it", () => {
  expect(windowsCwd("/w/code/bx", "sal")).toBe("\\\\wsl.localhost\\sal\\w\\code\\bx");
  expect(windowsCwd("/mnt/c/code/x", "sal")).toBe("C:\\code\\x");
});

test("a / path is the distro's from WSL, and nobody else's", () => {
  expect(callerFile("/tmp/a.js", "C:\\code", "sal")).toBe("\\\\wsl.localhost\\sal\\tmp\\a.js");
  expect(callerFile("/tmp/a.js", "\\\\wsl.localhost\\sal\\w\\code")).toBe("\\\\wsl.localhost\\sal\\tmp\\a.js");
  if (process.platform !== "win32") expect(callerFile("/tmp/a.js", "/w/code")).toBe("/tmp/a.js");
});

test("snap and recording paths are translated wherever a result carries them", () => {
  const png = "C:\\s\\a.png";
  expect(pathsForCaller("snap", { path: png, width: 1 }, show)).toEqual({ path: "/mnt/c/s/a.png", width: 1 });
  expect(pathsForCaller("click", { then: { snap: { path: png } }, navigated: false }, show)).toEqual({
    then: { snap: { path: "/mnt/c/s/a.png" } },
    navigated: false,
  });
  expect(pathsForCaller("recordStop", { dir: "W:\\r", frames: 3 }, show)).toEqual({ dir: "/w/r", frames: 3 });
  // A page's own data is never touched.
  expect(pathsForCaller("js", { value: png, path: png }, show)).toEqual({ value: png, path: png });
});
