// bx agent runs on the Claude Code login, whatever the folder's .env holds.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import path from "node:path";

import { claudeEnv } from "../src/agent/env.ts";

describe("claudeEnv", () => {
  test("drops everything that bills outside the login", () => {
    const env = claudeEnv({
      PATH: "/bin",
      ANTHROPIC_API_KEY: "k",
      Anthropic_Api_Key: "k", // Windows spells env names any way it likes
      ANTHROPIC_AUTH_TOKEN: "t",
      ANTHROPIC_BASE_URL: "https://proxy.test",
      CLAUDE_CODE_USE_BEDROCK: "1",
      CLAUDE_CODE_USE_VERTEX: "1",
    });
    expect(env).toEqual({ PATH: "/bin" });
  });

  test("keeps the login token and the rest of the environment", () => {
    const env = { HOME: "/home/x", CLAUDE_CODE_OAUTH_TOKEN: "t", BX_IDLE_MINUTES: "5" };
    expect(claudeEnv(env)).toEqual(env);
  });

  // The helper only helps if every query() gets it.
  test("the driver hands it to every Agent SDK run", () => {
    const driver = readFileSync(path.join(import.meta.dir, "../src/agent/driver.ts"), "utf8");
    expect(driver.match(/\bquery\(\{/g)).toHaveLength(1);
    expect(driver).toContain("env: claudeEnv(process.env)");
  });
});
