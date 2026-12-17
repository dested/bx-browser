// Windows ⇄ WSL path spelling for files handed to a page. No browser.
//
//   bun test tests/paths.test.ts

import { expect, test } from "bun:test";
import { localFile } from "../src/argv/paths.ts";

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
