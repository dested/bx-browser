// The flow runner's pure parts and the "bx/flow" import alias. No daemon, no browser.
//
//   bun test tests/flows.test.ts

import { afterAll, expect, test } from "bun:test";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { pathToFileURL } from "node:url";

import { aliasFlowImport, failureBase } from "../src/flows/runner.ts";

const tmpFiles: string[] = [];
afterAll(() => {
  for (const file of tmpFiles) fs.rmSync(file, { force: true });
});

test(`"bx/flow" resolves from a flow file outside the repo`, async () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "bx-flow-")), "x.flow.ts");
  tmpFiles.push(file);
  fs.writeFileSync(
    file,
    [
      `import { flow } from "bx/flow";`,
      ``,
      `export default flow("outside", async (b) => {`,
      `  await b.open("about:blank");`,
      `});`,
      ``,
    ].join("\n"),
  );

  // What runFlow does before importing — runFlow itself needs a live daemon.
  aliasFlowImport(file);
  const mod: unknown = await import(pathToFileURL(file).href);
  const def = typeof mod === "object" && mod !== null ? Reflect.get(mod, "default") : undefined;
  expect(typeof def === "object" && def !== null).toBe(true);
  expect(Reflect.get(Object(def), "name")).toBe("outside");
  expect(typeof Reflect.get(Object(def), "fn")).toBe("function");
});

test("failureBase puts fail artifacts beside the flow file", () => {
  const dir = path.join(os.tmpdir(), "flows");
  expect(failureBase(path.join(dir, "login.flow.ts"))).toBe(path.join(dir, "login"));
  expect(failureBase(path.join(dir, "checkout.ts"))).toBe(path.join(dir, "checkout"));
});
