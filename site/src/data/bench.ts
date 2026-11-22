// Head-to-head numbers. Source: plans/2026-11-09-bx-eval-fable/memos/bench.md
// (run 2026-11-09). Each tool driven the way its own skill or README teaches,
// at its defaults, scripted, no model in the loop. Tokens = characters / 4.

export type Tool = "bx" | "ab" | "cdt" | "pwcli" | "pwmcp";

export const TOOLS: Record<Tool, { name: string; version: string }> = {
  bx: { name: "bx", version: "0.1.0" },
  ab: { name: "agent-browser", version: "0.42.0" },
  cdt: { name: "Chrome DevTools MCP", version: "1.12.0" },
  pwcli: { name: "Playwright CLI", version: "0.1.24" },
  pwmcp: { name: "Playwright MCP", version: "0.0.85" },
};

export const ORDER: Tool[] = ["bx", "ab", "cdt", "pwcli", "pwmcp"];

/** Tokens the model reads for a first look (navigate, then observe). */
export const FIRST_LOOK: { page: string; tokens: Record<Tool, number> }[] = [
  { page: "Wikipedia article", tokens: { bx: 773, ab: 22097, cdt: 129539, pwcli: 159799, pwmcp: 197964 } },
  { page: "MDN reference page", tokens: { bx: 719, ab: 1423, cdt: 4441, pwcli: 31167, pwmcp: 6640 } },
  { page: "GitHub repository", tokens: { bx: 808, ab: 5952, cdt: 16690, pwcli: 16815, pwmcp: 13052 } },
  { page: "Hacker News front page", tokens: { bx: 759, ab: 3892, cdt: 6885, pwcli: 12414, pwmcp: 12388 } },
  { page: "httpbin form", tokens: { bx: 102, ab: 186, cdt: 326, pwcli: 535, pwmcp: 485 } },
  { page: "Seven local test pages", tokens: { bx: 494, ab: 722, cdt: 1441, pwcli: 2537, pwmcp: 2332 } },
];

/** Five public pages, summed. */
export const PUBLIC_TOTAL: Record<Tool, number> = {
  bx: 3161,
  ab: 33550,
  cdt: 157881,
  pwcli: 220730,
  pwmcp: 230529,
};

/** One printed page: 60 lines of 80 characters, which is 1,200 tokens. */
export const TOKENS_PER_PAGE = 1200;

/**
 * Log in, add a task, verify it is listed. One entry per call the tool needed;
 * `look` marks a call whose only job is to read the page again.
 */
export const TASK_CALLS: { tool: Tool; tokens: number; calls: { verb: string; look?: boolean }[] }[] = [
  {
    tool: "bx",
    tokens: 127,
    calls: [
      { verb: "open" },
      { verb: "fill" },
      { verb: "fill" },
      { verb: "click" },
      { verb: "fill" },
      { verb: "click" },
      { verb: "expect" },
    ],
  },
  {
    tool: "cdt",
    tokens: 467,
    calls: [
      { verb: "navigate" },
      { verb: "snapshot", look: true },
      { verb: "fill_form" },
      { verb: "click" },
      { verb: "fill" },
      { verb: "click" },
    ],
  },
  {
    tool: "pwmcp",
    tokens: 730,
    calls: [
      { verb: "navigate" },
      { verb: "read snapshot", look: true },
      { verb: "fill_form" },
      { verb: "click" },
      { verb: "read snapshot", look: true },
      { verb: "type" },
      { verb: "click" },
      { verb: "read snapshot", look: true },
    ],
  },
  {
    tool: "ab",
    tokens: 221,
    calls: [
      { verb: "open" },
      { verb: "snapshot", look: true },
      { verb: "fill" },
      { verb: "fill" },
      { verb: "click" },
      { verb: "snapshot", look: true },
      { verb: "fill" },
      { verb: "click" },
      { verb: "snapshot", look: true },
    ],
  },
  {
    tool: "pwcli",
    tokens: 822,
    calls: [
      { verb: "goto" },
      { verb: "snapshot", look: true },
      { verb: "fill" },
      { verb: "fill" },
      { verb: "click" },
      { verb: "snapshot", look: true },
      { verb: "fill" },
      { verb: "click" },
      { verb: "snapshot", look: true },
    ],
  },
];

/** One model turn that carries a bx call (14,751 turns, 2026-10-12 to 11-08). */
export const TURN = { contextTokens: 223000, replyTokens: 112, seconds: 17.8, turns: 14751 };
