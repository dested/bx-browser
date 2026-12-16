// `bx chrome install`: builds the bx extension (extension/) into a folder
// Chrome can load unpacked, ~/.bx/extension by default. Bun side only
// (Bun.build); the daemon never imports this.

import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

import { BX_DIR_NAME, EXTENSION_DIR } from "./constants.ts";
import { EXTENSION_ID } from "./daemon/relayWire.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const extensionSrc = path.join(root, "extension");

export interface ExtensionBuild {
  dir: string;
  version: string;
  id: string;
}

export function extensionDir(): string {
  return process.env["BX_EXTENSION_DIR"] ?? path.join(os.homedir(), BX_DIR_NAME, EXTENSION_DIR);
}

/** The version in the repo's manifest: what `bx chrome install` would install. */
export function extensionVersion(): string {
  const manifest: unknown = JSON.parse(fs.readFileSync(path.join(extensionSrc, "manifest.json"), "utf8"));
  if (typeof manifest !== "object" || manifest === null || !("version" in manifest) || typeof manifest.version !== "string") {
    throw new Error("extension/manifest.json has no version");
  }
  return manifest.version;
}

export async function buildExtension(dir: string = extensionDir()): Promise<ExtensionBuild> {
  fs.mkdirSync(dir, { recursive: true });
  const result = await Bun.build({
    entrypoints: [path.join(extensionSrc, "src", "background.ts")],
    target: "browser",
    format: "esm",
    minify: false,
  });
  if (!result.success) {
    throw new Error(`extension build failed: ${result.logs.map((l) => l.message).join("; ")}`);
  }
  const out = result.outputs[0];
  if (!out) throw new Error("extension build produced nothing");
  fs.writeFileSync(path.join(dir, "background.js"), await out.text());
  fs.copyFileSync(path.join(extensionSrc, "manifest.json"), path.join(dir, "manifest.json"));
  fs.cpSync(path.join(extensionSrc, "icons"), path.join(dir, "icons"), { recursive: true });
  return { dir, version: extensionVersion(), id: EXTENSION_ID };
}

export function formatInstall(build: ExtensionBuild): string {
  return [
    `✓ built the bx extension v${build.version} into ${build.dir}`,
    "first time, in each Chrome profile bx may use:",
    "  1. open chrome://extensions and turn on Developer mode",
    `  2. Load unpacked → ${build.dir}`,
    "then click the bx button on a window to turn it on; `bx --chrome <command>` drives it",
    "already installed: from 0.2.0 on it updates itself the next time bx --chrome connects; before that, click reload on bx in chrome://extensions",
  ].join("\n");
}
