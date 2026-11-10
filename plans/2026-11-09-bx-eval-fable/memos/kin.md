# kin: memo as delivered (Fable crew, 2026-11-09)

Status: done (2026-11-09). Verbatim from the agent's messages to the lead. Lead corrections are in `../evidence.md`, not here.

kin part 1/4: ranked table of what to adopt, wrap or build next to bx (prior art outside browsers, read 2026-11-09).

Ranking basis: how strongly the prior art supports acting, in my judgment. How much each category costs Sal's own sessions is `sinks`/`usage` territory and is not measured here. Nothing was installed or run. Repo numbers (stars, licence, language, last push) are from api.github.com on 2026-11-09, saved in `W:\junk\bx\eval2\kin\tools-meta.tsv`.

| # | Category | Verdict | The tool | Why |
|---|---|---|---|---|
| 1 | TypeScript type and symbol introspection | **adopt** | Claude Code's built-in `LSP` tool plus a TS language-server plugin | Seven symbol lookups and type errors after every edit, already in the harness. It is inactive on this machine: no TS plugin installed, no server binary on PATH (measured). |
| 2 | Mobile simulator and emulator driver (Expo / RN) | **adopt** | agent-device (Callstack; TypeScript, MIT) | It is bx's shape for phones: CLI + daemon, refs, diffs, replay scripts, a skill. It has a Mac-host proxy and a Limrun provider, which match Sal's two setups. |
| 3 | Test harness for three.js / WebGL games | **build** | An in-app kit plus bx verbs over Playwright's clock | Nothing maintained fits. The one known convention (`render_game_to_text` / `advanceTime`) is no longer in openai/skills main. bx has `drive` and `--win` but no clock control or perf assertions. |
| 4 | UI checks with no vision model | **wrap** | axe-core plus a small geometry rule set, run by bx in the live tab | Rule engines exist. None is documented to run inside a logged-in tab or to budget its output; bx has no such verb. |
| 5 | Friction mining and skill tuning | **build** the miner, **adopt** the eval half | Own per-verb miner over transcript JSONL; `claude plugin eval` and `/skill-doctor` | Existing miners stop at per-tool failures and generic waste. The with/without-skill eval harness now ships in Claude Code. |
| 6 | Postgres / Prisma | **wrap** | `psql` (already installed) behind a budgeted, read-only CLI | No budgeted CLI exists. dbhub is MCP-only; Prisma's MCP is remote and for Prisma Postgres only. |
| 7 | Command-output compression | **adopt** source-level reporters; **do not adopt rtk** | Vitest's `minimal` reporter, Claude Code's 30,000-char inline cap | Two independent paid benchmarks found rtk did not lower the bill (+7.6% / +0.1% and about −5%). Toolchains now budget at the source. |
| 8 | Terminal, TUI and long-running processes | **adopt** | Claude Code background Bash + `Monitor`; agent-tty for real TUIs | Built-ins cover processes; agent-tty (TypeScript) covers TUIs. No gap that needs a build. |
| 9 | Dev-server supervisor (added) | **build**, candidate only | none fits (gob is Go, 76 stars) | I found no daemon with a log cursor and idle auto-stop. Demand is unproven here. |
| 10 | tRPC caller (added) | **adopt** | trpc-cli in-process; `bx js fetch` against a running server | Nothing found that calls a running tRPC server with budgeted output; the existing pieces do until burn is shown. |
| 11 | Native desktop apps (added) | **adopt** | agent-desktop (Rust, Apache-2.0) | Already in this image; 20,535 stars, pushed 2026-11-10 UTC. Not installed here, per Sal's standing note. |

Three findings that cut across the table:

- **bx's image has been cloned for most surfaces in 2026.** agent-device (phones, created 2026-01-30), agent-tty (terminals, 2026-03-19) and agent-desktop (desktop, 2026-02-19) each name agent-browser as their model. The open ground is rows 3, 4 and 5, and possibly 9.
- **The most-starred category has the weakest evidence.** rtk has 86,021 stars and a "60-90%" claim; the two studies that measured the bill found no saving.
- **Almost nobody publishes cost numbers.** Of the tools below, only dbhub (tool-schema tokens) and context-mode (its own bench) publish any. bx's benchmarked trailer (`est=$`) is unusual in this field.

Blind-run check: I opened none of the forbidden files or folders.

---

kin part 2/4: evidence for table rows 1 to 4 (TypeScript, mobile, games, UI checks). Every URL was read on 2026-11-09.

**Row 1. TypeScript introspection: adopt the built-in LSP tool**
- Claude Code `LSP` tool: definition, references, type at a position, symbols in a file, workspace symbol search, implementations, call hierarchy. "After each file edit, it automatically reports type errors and warnings." Inactive until a code-intelligence plugin is installed. https://code.claude.com/docs/en/tools-reference (copy: `W:\junk\bx\eval2\kin\claude-code-tools-reference-2026-11-09.md:355`)
- The official `typescript-lsp` plugin starts `typescript-language-server`. https://code.claude.com/docs/en/plugins/code-intelligence.md
- Measured on this machine: `\\wsl.localhost\sal\home\dested\.claude\plugins\installed_plugins.json` lists only `frontend-design` and `sal-plugins`; `typescript-language-server` and `tsgo` are not on the WSL PATH. So no session here gets TS diagnostics or symbol lookups from it today.
- Open risk: TypeScript 7.0.2 shipped 2026-08-20 and 7.1-beta on 2026-10-20 (api.github.com/repos/microsoft/TypeScript/releases); bx is on `typescript ^7.0.2` (`W:\code\bx\package.json:37`). The typescript-language-server README installs with `typescript@6` and says TS 7's own LSP "will hopefully supersede this project" (https://github.com/typescript-language-server/typescript-language-server). Claude Code accepts a custom `.lsp.json` plugin for any server, so TS 7's native server is reachable either way.
- Others: Serena (https://github.com/oraios/serena; Python, 31,246 stars) does symbol tools over MCP, and its issue #1402 asks for a tsgo backend. ast-grep (Rust, MIT, 16,523 stars) is a structural-search CLI. The tsgo MCP bridges I found have 1 star each (zachsents/ts-mcp, type-picker).
- Lacks against bx's pattern: no documented budget on LSP results.

**Row 2. Mobile driver: adopt agent-device**
- https://github.com/callstack/agent-device (moved from callstackincubator). TypeScript, MIT, 5,316 stars, v0.21.36 on 2026-11-02, 112 open issues.
- What it does well: "a CLI + daemon stack", inspired by agent-browser, "no AI inside" (Callstack blog, 2026-02-17: https://www.callstack.com/blog/agent-device-ai-native-mobile-automation-for-ios-android). `snapshot -i` prints `@e2 [button] "Add"`; `--diff` prints `+`/`-` lines; `-d` depth and `-s` scope bound the tree; truncation at 5,000 nodes (https://agent-device.dev/docs/snapshots). `.ad` replay scripts, `replay --update`, Maestro YAML export; logs, network HAR, perf, React Native render profiling; ships skills.
- Fits Sal's topology: `agent-device proxy` runs on the Mac that owns the simulators and a client elsewhere connects with a bearer token (https://agent-device.dev/docs/remote-proxy). Its docs suggest cloudflared or ngrok tunnels, which Sal's hostname rule forbids; `--host 0.0.0.0` on the LAN is the documented alternative. A Limrun provider exists (`connect limrun`, `LIMRUN_API_KEY`; https://agent-device.dev/docs/limrun). On WSL, Android needs Linux platform-tools (https://agent-device.dev/docs/known-limitations).
- Expo lists it as a controller for Expo Simulators, alongside Argent and Appium (limited preview, waitlist; page modified 2026-11-02: https://docs.expo.dev/preview/eas-simulator/introduction.md).
- Lacks against bx: no character budget (flags only); refs are "valid only in the latest output" where bx refs are identities; no delegate-to-cheap-model verb; no published token or cost numbers.
- Runners-up: Argent (https://github.com/software-mansion/argent; TypeScript, 3,178 stars, 381 open issues; Apache-2.0 source with proprietary binaries). Maestro (Kotlin, Apache-2.0, 16,366 stars; `maestro mcp` ships in the CLI, needs Java 17: https://maestro.dev/mcp). Expo MCP local tools (`automation_tap` / `automation_find_view` by testID; SDK 54+, iOS local only on macOS hosts, one dev server at a time: https://docs.expo.dev/eas/ai/mcp/). mobile-mcp (10,444 stars), getsentry/MobileBuildMCP (was XcodeBuildMCP; 6,557 stars).

**Row 3. Web-game harness: build**
- OpenAI's `develop-web-game` skill sets the only convention I found: the game exposes `window.render_game_to_text` (concise JSON state) and `window.advanceTime(ms)`; a Playwright client runs action bursts; and "You must actually open and visually inspect the latest screenshots", so it still leans on vision. Mirror: https://www.x-cmd.com/skill/openai/.curated/develop-web-game. The openai/skills main tree has no path containing "game" today (tree API, not truncated; `W:\junk\bx\eval2\kin\gh\openai_skills_tree.json`).
- PlayableIntelligence/game-creator (was opusgamelabs): JavaScript, no licence, 360 stars; its game-qa skill shows 1.1K installs (https://skills.sh/opusgamelabs/game-creator/game-qa).
- 3Lens (https://github.com/adriandarian/3Lens; TypeScript, MIT, 0 stars): a three.js probe for frame time, draw calls, triangles and GPU memory, with CI defaults of min 55 FPS, max 500 draw calls, max 250,000 triangles (https://3lens.vercel.app/guide/advanced/ci). SceneProof: TypeScript, MIT, 43 stars.
- The missing piece is already inside bx's dependency: Playwright's clock overrides `requestAnimationFrame`, `performance`, `Date` and timers, with `install`, `pauseAt`, `runFor`, `fastForward` (https://playwright.dev/docs/clock); bx ships `playwright-core ^1.62.1` (`W:\code\bx\package.json:31`).
- bx today: `drive`, `agent --enter / --win / --vision`, canvas verbs and flows; no clock or perf verb (`W:\code\bx\src\argv\usage.ts`).
- Inferred, not measured: draw-call and triangle counts are stable assertions in headless Chrome; frame time is not device truth, which matches Sal's own rule to judge on a real device.

**Row 4. UI checks without vision: wrap inside bx**
- axe-core (https://github.com/dequelabs/axe-core): MPL-2.0, 7,789 stars, v4.14.0 on 2026-10-05. Deque's own 2021 study says automation found 57% of issues by volume (vendor claim: https://www.deque.com/blog/automated-testing-study-identifies-57-percent-of-digital-accessibility-issues).
- impeccable (https://github.com/pbakaus/impeccable): Apache-2.0, 106,916 stars, release skill-v4.8.2 on 2026-11-09. `npx impeccable detect <dir|url>` runs 62 deterministic rules, "No LLM, no API key"; URL scans use the installed Chrome or Edge at 1280×800; `--json`; exit 0 / 2 / 1 (https://impeccable.style/docs/detector). Rule slugs include `hero-eyebrow-chip` and `numbered-section-labels`, which overlap Sal's own no-eyebrows rule. Attaching to an existing browser or passing cookies is not documented.
- viewlint (https://github.com/EvanZhouDev/viewlint): rendered-page lint for clipped content, overflow, low contrast and obscured hit targets. AGPL-3.0, 5 stars, last push 2026-02-16, so licence and health rule it out.
- Google Research, 2024, "AI is Not Enough: A Hybrid Technical Approach to AI Adoption in UI Linting with Heuristics": heuristics plus a model; no numbers on the page (https://research.google/pubs/ai-is-not-enough-a-hybrid-technical-approach-to-ai-adoption-in-ui-linting-with-heuristics/).
- bx today: 0 hits for `axe|a11y|overflow|overlap|contrast` in `W:\code\bx\src\argv\usage.ts` and `W:\code\bx\decisions.md`, so this is neither shipped nor rejected.
- Why wrap and not adopt: bx already holds the logged-in tab and the app state; the rule engines are the commodity part.

---

kin part 3/4: evidence for table rows 5 to 8 (friction mining, Postgres, output compression, terminals). Every URL was read on 2026-11-09.

**Row 5. Friction mining and skill tuning: build the miner, adopt the eval half**
- Built into Claude Code:
  - `/skill-doctor` (v2.1.252+): what each skill costs in context and how often it runs; flags skills never invoked. https://code.claude.com/docs/en/skills.md
  - `claude plugin details`: always-on and on-invoke tokens per component. https://code.claude.com/docs/en/plugins/measure.md
  - `claude plugin eval` (v2.1.269+): cases × runs with a no-plugin baseline arm; graders `regex`, `tool_used`, `tool_order`, `file_exists`, `llm`, `baseline`; a list-price COST column; `--json`; `--max-cost-usd`; and `context.history_file` to continue a saved `.jsonl` transcript. https://code.claude.com/docs/en/plugin-evals.md (copy: `W:\junk\bx\eval2\kin\claude-code-plugin-evals-2026-11-09.md`)
  - `/insights`: I found third-party write-ups only (model-written friction facets over recent sessions); no page for it in https://code.claude.com/docs/llms.txt.
- agentsview (https://github.com/kenn-io/agentsview): Go + Svelte, MIT, 6,415 stars, v0.47.0 on 2026-11-09. SQLite archive with FTS5, Postgres / DuckDB mirrors, `--json` reports. Its Friction Log is rule-based ("Findings come from rules, not a model"): corrections, tool errors, workarounds, and "Tools failing across sessions" (https://www.agentsview.io/docs/quality/). No per-command statistics are documented.
- codeburn (https://github.com/getagentseal/codeburn): TypeScript, MIT, 11,745 stars, v0.9.28 on 2026-11-08. `optimize` reports eight generic waste patterns (repeat file reads, reads into `node_modules`, unused MCP servers and skills, oversized `CLAUDE.md`, and so on); JSON export schema `codeburn.export.v3`.
- ccusage (19,383 stars) reports spend only. sniffly's last push was 2025-08-08. microsoft/waza (Go, MIT, 1,507 stars) scores skill trigger accuracy and task completion.
- Lacks against what bx needs: per-verb numbers for one's own CLI (error rate per verb, retry chains, output tokens per verb, sequences that should be one call), and a loop from finding to skill edit to re-eval. That is what this evaluation's `usage` and `sinks` scripts do by hand.

**Row 6. Postgres / Prisma: wrap psql**
- `psql` is already on the WSL PATH (`/usr/bin/psql`, measured). `schema.prisma` is already a compact schema for each of Sal's repos (inferred from his stack rule; I opened no other repo).
- dbhub (https://github.com/bytebase/dbhub): TypeScript, MIT, 3,818 stars, v1.6.0 on 2026-11-07. MCP only. Two default tools at about 1.4k tokens, against 19.0k for MCP Toolbox and 19.3k for Supabase MCP (the vendor's own comparison). Read-only mode, row limit, query timeout.
- postgres-mcp (https://github.com/crystaldba/postgres-mcp): Python, MIT, 3,467 stars, last push 2026-08-17, 96 open issues. Nine tools, hypopg index advice, PgHero-style health checks.
- Prisma: its MCP server is remote (`https://mcp.prisma.io/mcp`) and manages Prisma Postgres only (https://www.prisma.io/docs/postgres/integrations/mcp-server, dateModified 2026-09-22); github.com/prisma/mcp is archived. The Prisma CLI blocks `prisma migrate reset --force` under a detected agent unless `PRISMA_USER_CONSENT_FOR_DANGEROUS_AI_ACTION` is set (same page).
- agent-first-psql (agentfirstkit): Rust, MIT, 2 stars; read-only by default.
- Lacks: no CLI with capped rows and characters, a read-only default and a statement timeout. Those guard rails are the whole product, which is why this is a wrap and not a build.

**Row 7. Command-output compression: adopt source-level reporters, do not adopt rtk**
- rtk (https://github.com/rtk-ai/rtk): Rust, Apache-2.0, 86,021 stars, v1.2.0 on 2026-11-08, 1,662 open issues. A `PreToolUse` hook rewrites Bash commands (`git status` → `rtk git status`). README claim: "60-90%", with tokens counted as bytes ÷ 4. Its tree has filters for tsc, vitest, bun, pnpm, next, playwright and prisma, and a raw-output tee (`src/cmds/js/`, `src/core/tee.rs`).
- JetBrains, 2026-07-20: 425 billed trials, about $320, Claude Code 2.1.201 with claude-sonnet-5. Median cost per task **+7.6%** at low effort (p=0.004) and **+0.1%** at high effort (p=0.99). rtk reached about one third of Bash calls, carrying just under 20% of tool-result characters. `rtk gain` reported 96.2M tokens saved in the same trials. Pass rate unchanged. The primary post returned 403 to me, so these numbers are from https://www.techtimes.com/articles/321223/20260721/rtk-raises-claude-code-costs-low-effort-jetbrains-benchmark-debunks-6090-claim.htm.
- Quesma, 2026-09-11: Terminal-Bench 2.1, 1,740 attempts, over $1,500, rtk 0.45.0, Claude Code 2.1.220 with Fable 5.0. Total bill about **−5%**, pass rate 84% → 83%; terminal output was about 7% of Fable's input. One rtk bug made one attempt cost about 9× (fixed in 0.46.0, per the authors). https://quesma.com/blog/does-rtk-make-ai-coding-cheaper/
- Fidelity: rtk issue #2176 (opened 2026-05-30, closed) reports duplicated lines and injected markup in hook output on Windows with Git Bash, v0.40.0 (`W:\junk\bx\eval2\kin\gh\rtk_issue_2176.json`).
- tokf (https://github.com/mpecan/tokf): Rust, MIT, 200 stars. TOML filters, raw output kept in SQLite (`tokf raw last`); it measures 24.4% average on its `git status` fixtures.
- context-mode (https://github.com/mksglu/context-mode): JavaScript, Elastic License 2.0, 33,764 stars. A different approach (run in a sandbox, index output, search it). Its own bench on 2026-11-01: a 281,261-byte session reached context as 3,266 bytes.
- Budgeting at the source is arriving in the toolchain: Vitest's `minimal` reporter (alias `agent`) "is enabled automatically when Vitest detects it is running inside an AI coding agent" and prints only failures (https://vitest.dev/guide/reporters, v5.1.0). Claude Code returns about 30,000 characters inline and spills the rest to a file with a 2,000-character preview (tools reference, line 172 of the saved copy).
- Lacks against bx: these proxies trim after the fact by guessing each command's grammar; bx budgets where the data is produced.

**Row 8. Terminal, TUI, long-running processes: adopt**
- Built in: `run_in_background` writes output to a file Claude reads; `Monitor` feeds each output line back as an event (tools reference, saved copy lines 181 and 371).
- agent-tty (https://github.com/coder/agent-tty): TypeScript, Apache-2.0, 31 stars, v0.5.0 on 2026-06-23, pushed 2026-11-09. "It's like agent-browser / Playwright, but for terminal apps." Per-session host process on a Unix socket; `create`, `run`, `type`, `send-keys`, `wait --text` / `--screen-stable-ms`, `snapshot`, `screenshot`, `record export`; `--json` with stable exit codes; ships skills. Node 24+. Windows is tier 2 and untested. No budget or diff.
- agent-tui (https://github.com/pproenca/agent-tui): MIT, 121 stars, pushed 2026-11-01; daemon, snapshot refs, `wait --stable`.
- Stale or unusable: tui-use (270 stars, last push 2026-04-11), andyk/ht (909 stars, 2025-07-25), pilotty (162 stars, no licence, 2026-07-11), headless-terminal (Go, 121 stars, 2026-08-31).
- Health caveat: agent-tty is small. It is TypeScript on node-pty, so it stays inside Sal's stack if it stalls.

---

kin part 4/4: evidence for the three added rows, then what I did not find or verify, background jobs, and scripts and data. Every URL was read on 2026-11-09.

**Row 9 (added). Dev-server supervisor: build, candidate only**
- gob (https://github.com/juanibiapina/gob): Go, MIT, 76 stars, pushed 2026-11-09. Background jobs shared between the person and the agent; `logs`, wait, list.
- mcproc (https://github.com/neptaco/mcproc): Rust, MIT, 10 stars. MCP plus CLI, log search by time window.
- One search found no tool with a "since last read" log cursor or idle auto-stop. Claude Code's built-ins (row 8) cover start, read and stop within a session.
- The case for it is inferred from Sal's own WSL notes about orphaned `bun --watch` servers, not from measurement. `sinks` would have to show the burn.

**Row 10 (added). tRPC caller: adopt what exists**
- trpc-cli (https://github.com/mmkal/trpc-cli): TypeScript, 378 stars, pushed 2026-10-01. Turns a router into a CLI in-process; zod objects become flags; `--json` input "for machine-generated invocations"; detects coding agents. No mode for calling a running server is documented.
- One search found no CLI that calls a running tRPC server with auth and budgeted output. `bx js` can already `fetch` a `/trpc` route with the profile's cookies.

**Row 11 (added). Native desktop apps: adopt**
- agent-desktop (https://github.com/vercel-labs/agent-desktop): Rust, Apache-2.0, 20,535 stars, 205 open issues, pushed 2026-11-10 UTC. Sal's global notes already describe it and say it is not installed; I add only that it is active and widely used.

**Not found / not verified**
- The JetBrains rtk post itself (HTTP 403). Its numbers above come from TechTimes' coverage.
- A quiet agent mode for `bun test`: only mirrored docs (bun-types 1.2.19 and 1.2.22 on unpkg) describe `CLAUDECODE=1`; the bun.com page I read does not mention it.
- Whether the official `typescript-lsp` plugin works on a TypeScript 7 repo, and the exact command that starts TS 7's native language server.
- agent-device from a WSL client against a proxy on the Mac mini; the size of its snapshots in tokens (none published).
- Whether impeccable's URL scan can reach a logged-in page.
- Whether agentsview's database exposes each Bash command's text for SQL (which would turn row 5's miner into a wrap).
- How `/insights` works; no official page found.
- Maestro MCP's tool names; Argent's host requirements.
- What Sal's own `taste` and `limrun` skills drive underneath. I did not open them; they are outside this brief.
- Rows 9 and 10 rest on one search each.

**Not measured**
- None of these tools was installed or run (the brief forbids it), so every capability claim is the project's own documentation, and every "lacks" is absence from the pages I read.
- Stars and push dates show activity, not quality.
- Demand: how many turns, tokens or dollars Sal's sessions spend in each category. That is `sinks` and `usage`; the ranking in part 1 should be re-ordered by their numbers.
- Token cost of any tool's output or schema, except the vendor figures quoted (dbhub, context-mode).

**Background jobs**
- None. I started no bx profile, daemon, browser, server or background process, and opened no ports.

**Scripts and data**
- `W:\junk\bx\eval2\kin\ghmeta.sh` (fetches public repo metadata, unauthenticated)
- `W:\junk\bx\eval2\kin\tools-meta.tsv` (56 repos: stars, licence, language, last push, created, archived, open issues)
- `W:\junk\bx\eval2\kin\meta1.tsv`
- `W:\junk\bx\eval2\kin\meta2.tsv`
- `W:\junk\bx\eval2\kin\meta3.tsv`
- `W:\junk\bx\eval2\kin\gh\` (56 raw JSON responses, including `rtk_issue_2176.json`, `rtk_tree.json`, `openai_skills_tree.json`, `ts_releases.json`)
- `W:\junk\bx\eval2\kin\claude-code-tools-reference-2026-11-09.md`
- `W:\junk\bx\eval2\kin\claude-code-plugin-evals-2026-11-09.md`

No files changed outside `W:\junk\bx\eval2\kin\`. No git writes.

---

