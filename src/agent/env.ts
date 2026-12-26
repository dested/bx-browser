// The environment `bx agent` gives Claude Code.

// Each of these moves Claude Code off the login it already has: onto a
// per-token key, another cloud's bill, or another server.
const BILLED_ELSEWHERE = [
  "ANTHROPIC_API_KEY",
  "ANTHROPIC_AUTH_TOKEN",
  "ANTHROPIC_BASE_URL",
  "ANTHROPIC_CUSTOM_HEADERS",
  "CLAUDE_CODE_USE_BEDROCK",
  "CLAUDE_CODE_USE_VERTEX",
  "CLAUDE_CODE_USE_FOUNDRY",
];

/**
 * `env` without anything that would bill a run outside the Claude Code login.
 * Bun loads the `.env` of the folder bx runs in, so a project's own key would
 * otherwise pay for the agent (or fail it, when the key is stale). A
 * CLAUDE_CODE_OAUTH_TOKEN is the login, so it stays.
 *
 * Compared without case: Windows env names are case-insensitive.
 */
export function claudeEnv(env: Record<string, string | undefined>): Record<string, string | undefined> {
  return Object.fromEntries(Object.entries(env).filter(([name]) => !BILLED_ELSEWHERE.includes(name.toUpperCase())));
}
