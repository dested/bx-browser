// `bx upload`, the parts that don't need the session: checking the files,
// finding the <input type=file> behind a target (hidden ones included), and
// handing it the paths. Chrome opens the files itself (DOM.setFileInputFiles),
// so size doesn't matter and no bytes pass through bx.
// Node runtime rules (see cliffnotes "Runtime split").

import { stat } from "node:fs/promises";
import path from "node:path";
import type { ElementHandle, Frame, Page } from "playwright-core";
import type { Target, UploadedFile } from "../protocol.ts";

const FILE_INPUT = 'input[type="file" i]';
/** What a flow replays when the page's only file input was used. */
export const ONLY_INPUT = `css=input[type="file"]`;
/** A frame that doesn't answer (a hung cross-site iframe) is skipped after this long. */
const FRAME_MS = 500;

export interface LocalFile {
  path: string;
  bytes: number;
}

/** Every path must be a readable file; names all the ones that aren't. */
export async function checkFiles(paths: string[]): Promise<LocalFile[]> {
  const files: LocalFile[] = [];
  const bad: string[] = [];
  for (const p of paths) {
    if (!path.isAbsolute(p)) throw { code: "bad_request", message: `upload takes absolute paths, not "${p}"` };
    const full = path.resolve(p);
    const info = await stat(full).catch(() => null);
    if (info === null) bad.push(`${full} doesn't exist`);
    else if (!info.isFile()) bad.push(`${full} is not a file`);
    else files.push({ path: full, bytes: info.size });
  }
  if (bad.length > 0) throw { code: "file_not_found", message: bad.join("; ") };
  return files;
}

export interface FileInput {
  handle: ElementHandle<Node>;
  stable: string;
  testid: string;
  labels: string[]; // aria-label and <label> text
  others: string[]; // id, name, title
}

/** Every file input on the page, hidden ones, open shadow roots and iframes included. */
export async function fileInputs(page: Page): Promise<FileInput[]> {
  const perFrame = await Promise.all(page.frames().map(inputsIn));
  return perFrame.flat();
}

async function inputsIn(frame: Frame): Promise<FileInput[]> {
  const read = async (): Promise<FileInput[]> => {
    const out: FileInput[] = [];
    for (const handle of await frame.$$(FILE_INPUT)) {
      const names = await handle.evaluate((el) => {
        const attr = (name: string): string => (el.getAttribute(name) ?? "").trim();
        const labels = el instanceof HTMLInputElement ? [...(el.labels ?? [])] : [];
        return {
          testid: attr("data-testid"),
          labels: [attr("aria-label"), ...labels.map((l) => (l.textContent ?? "").replace(/\s+/g, " ").trim())].filter((s) => s !== ""),
          others: [el.id, attr("name"), attr("title")].filter((s) => s !== ""),
        };
      });
      out.push({ handle, ...names, stable: names.testid || names.labels[0] || names.others[0] || ONLY_INPUT });
    }
    return out;
  };
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<FileInput[]>((resolve) => {
    timer = setTimeout(() => resolve([]), FRAME_MS);
  });
  // A frame that navigates away mid-read has no input to offer.
  return Promise.race([read().catch(() => []), late]).finally(() => clearTimeout(timer));
}

/** The file inputs a target names, exact matches before partial ones. The ranked resolver only sees visible elements. */
export function namedInputs(inputs: FileInput[], target: Target): FileInput[] {
  let want: string;
  let namesOf: (i: FileInput) => string[];
  if ("text" in target) {
    want = target.text;
    namesOf = (i) => [i.testid, ...i.labels, ...i.others];
  } else if ("testid" in target) {
    want = target.testid;
    namesOf = (i) => [i.testid];
  } else if ("label" in target) {
    want = target.label;
    namesOf = (i) => i.labels;
  } else {
    return [];
  }
  const needle = want.trim().toLowerCase();
  const hits = (test: (name: string) => boolean): FileInput[] => inputs.filter((i) => namesOf(i).some((n) => test(n.toLowerCase())));
  const exact = hits((n) => n === needle);
  return exact.length > 0 || target.exact === true ? exact : hits((n) => n.includes(needle));
}

/** The file input an element stands for: itself, its label's control, or the one it holds. Null: click it. */
export async function inputFor(el: ElementHandle<Node>, stable: string): Promise<ElementHandle<Node> | null> {
  const own = await el.evaluateHandle((node, selector) => {
    if (!(node instanceof Element)) return null;
    if (node.matches(selector)) return node;
    const label = node.closest("label");
    const control = label instanceof HTMLLabelElement ? label.control : null;
    return control !== null && control.matches(selector) ? control : null;
  }, FILE_INPUT);
  const self = own.asElement();
  if (self !== null) return self;
  const inside = await el.$$(FILE_INPUT);
  if (inside.length > 1) {
    throw { code: "target_not_found", message: `"${stable}" holds ${inside.length} file inputs — target one directly` };
  }
  return inside[0] ?? null;
}

/** Hands the files to the input and returns what it received, as the page saw it. */
export async function giveFiles(input: ElementHandle<Node>, files: LocalFile[], timeout: number): Promise<UploadedFile[]> {
  const takes = await input.evaluate((el) =>
    el instanceof HTMLInputElement ? { multiple: el.multiple, folder: el.webkitdirectory } : { multiple: false, folder: false },
  );
  if (takes.folder) throw { code: "bad_request", message: "that input takes a folder, and bx upload sends files" };
  if (files.length > 1 && !takes.multiple) {
    throw { code: "bad_request", message: `that input takes one file, got ${files.length}` };
  }
  // Read at the change event: a page often empties its input as soon as it has the files.
  const seen = await input.evaluateHandle((el) => {
    const record: { files: Array<{ name: string; bytes: number }> | null } = { files: null };
    el.addEventListener(
      "change",
      () => {
        if (el instanceof HTMLInputElement) record.files = [...(el.files ?? [])].map((f) => ({ name: f.name, bytes: f.size }));
      },
      { once: true, capture: true },
    );
    return record;
  });
  await input.setInputFiles(files.map((f) => f.path), { timeout });
  let got: UploadedFile[] | null;
  try {
    // No change event when the input already held these very files.
    got =
      (await seen.evaluate((r) => r.files)) ??
      (await input.evaluate((el) =>
        el instanceof HTMLInputElement ? [...(el.files ?? [])].map((f) => ({ name: f.name, bytes: f.size })) : [],
      ));
  } catch {
    // The page navigated on change: it took them, and there is nothing left to ask.
    return files.map((f) => ({ name: path.basename(f.path), bytes: f.bytes }));
  }
  if (got.length !== files.length) {
    throw { code: "internal", message: `the input holds ${got.length} of the ${files.length} files` };
  }
  const unread = files.filter((f, i) => f.bytes > 0 && got[i]?.bytes === 0);
  if (unread.length > 0) {
    throw { code: "internal", message: `Chrome can't read ${unread.map((f) => f.path).join(", ")}` };
  }
  return got;
}
