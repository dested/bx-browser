# bx evaluation: evidence

- **Date:** 2026-11-09
- **Status:** active
- **Type:** analysis (appendix to `W:\code\bx\plans\2026-11-09-bx-evaluation-report.md`)
- **What:** the measurements and sources behind the report, as returned by the five research agents and checked by the lead

A hook stops subagents from writing report files, so each agent returned its findings as text and the lead condensed them here. Raw data and scripts are in `W:\junk\bx\eval\<agent>\`. Tokens are estimated as chars/4 unless a line says otherwise. Savings are estimates and are labelled.

## sinks: where tool tokens go across every project

Coverage: 485,621 tool calls, 764 sessions, 176 project folders, 2026-10-01 → 2026-11-09 (5.7 weeks), no sampling. WSL tree in full (2,629 transcripts, 47.6 GB) plus the 1,101 Windows-only transcripts. Deduped by `tool_use_id`. Subagents made 374,452 of the calls (77%). Lead check: the totals match `W:\junk\bx\eval\sinks\results\analyze.out`.

Totals per week: tool-result text ~37M tokens; images 8,717 (~9.7M tokens, estimated from PNG dimensions); model-written tool inputs ~17.7M tokens (billed as output).

| Family | Calls | Tokens/wk | Share of result text | p50 / p90 / max chars | Error % |
| --- | --- | --- | --- | --- | --- |
| Bash `sed` | 60.2k | 8.9M | 23.9% | 2,255 / 7,633 / 30,000 | 0.6 |
| Bash `cat` | 19.1k | 5.2M | 14.0% | 3,802 / 16,039 / 29,977 | 1.4 |
| Bash `grep` | 65.0k | 4.5M | 12.2% | 934 / 3,589 / 29,862 | 0.5 |
| Read (all) | 58.4k | 6.7M text + 48,219 images | 17.9% | – / 4,346 / 4.86M | 0.4 |
| Bash `git` | 22.1k | 1.67M | 4.5% | 618 / 4,524 / 29,957 | 2.0 |
| Bash one-off scripts | 40.0k | 1.23M | 3.3% | 218 / 1,633 | 2.3 |
| WebSearch | 4.5k | 647K | 1.7% | 3,063 / 4,594 | 0.2 |
| **Bash `bx`** | **18.1k** | **386K** | **1.0%** | 218 / 1,040 / 23,240 | 3.5 |
| Artifact | 883 | 324K | 0.9% | 2,095 / 37,021 | 4.4 |
| handback MCP | 522 | 292K | 0.8% | 1,352 / 39,381 / 145,244 | 3.6 |
| prisma / psql | 2.2k | 219K | 0.6% | 1,036 / 5,672 | 2.1 |
| test + typecheck + lint + build | 8.8k | 220K | 0.6% | ≤ 264 p50 | ≤ 1.4 |
| sleep / poll | 3.1k | 67K | 0.2% | | 12.5 |
| ssh mini / mac | 1.0k / 0.5k | 43K / 16K | 0.2% | 400 / 2,367 | 4.3 / 7.3 |

Ranked sinks:

| # | Sink | Measured per week | Waste mechanism | Tool idea | Estimated saving/wk |
| --- | --- | --- | --- | --- | --- |
| 1 | Code reading through the shell and Read | 29.2k shell reads + 10.2k Read; 27.5M tokens (74% of result text) | Whole-file `cat` (p90 14.8k chars); results over 10k chars are 11.8M tokens; same-agent re-reads 1.75M; files another agent in the session already read 2.38M (lower bound) | `cx`: outline-first reads, symbol slices, capped grouped grep, a per-session read ledger | 5–6M |
| 2 | Images read as images | 8.7k images; ~9.7M tokens | 20,009 image reads directly follow another image read; 13,040 re-read the same path in a session; 34% of PNGs over 1,568 px | `look`: contact sheets, text-first diffs, crops, blank-frame checks | 3–4M |
| 3 | Orientation repeated per agent | cliffnotes/ui reads 930K, git log/status 612K, package.json 402K, .env/DATABASE_URL 178K, port hunts 74K, `--help` 139K; plus plans over 10k chars 947K and kit docs 521K | The same discovery in 150–270 sessions and 62–86 projects per pattern; every crew agent re-reads plan and kit | `orient`: one budgeted repo card, plus a brief-section reader for crews | 1.5–2.5M |
| 4 | Oversize results read back in full | 743 reads of persisted tool results, 1.72M tokens; 162 results at the ~30k cap | Overflow saved to disk, then read whole | `run --budget`: head, tail, error lines; full log behind a handle | 0.8–1.2M |
| 5 | Edits through python heredocs | 4.5k/wk against 2.2k Edit calls; 3.2M tokens of model-written input; Edit failed 400 times with "File has not been read yet" | Agents read with `sed`, so Edit's read-first rule rejects them (inferred) | A skill line, not a tool | reliability |
| 6 | Polling with sleep | 2,931 calls/wk; **~67 h slept in 5.7 weeks, ~15 h of it inside bx commands** (lead recount; the agent's 167 h and 78 h read `sleep 250ms` inside grep patterns and flow source as 250 minutes) | Fixed sleeps, then a re-check | `waitfor` (port, HTTP 200, log regex, file, pid exit) | wall time |
| 7 | Browser automation outside bx | Hand-rolled Playwright/Puppeteer 597 calls/wk (3,403 total); claude-in-chrome 1,773 calls and 764 images | Scripts set a viewport (832), GPU launch args for WebGL (381), loop over pages (295), mobile emulation (208), WebKit (40) | bx gaps: viewport/device, GPU flags | bx coverage |
| 8 | git output | 3,879 calls/wk, 1.67M tokens; 912 log/show/diff results over 8k | Long logs at session start | Fold into `orient` | 0.3–0.5M |
| 9 | Fat or broken results from Sal's own tools | handback `get_walkthrough` p50 19.7k chars, max 145k; Artifact p90 37k; board CLI 14.3% errors (142 "JSON Parse error: Unrecognized token '<'" on heredoc `--body -`, 107 "board is not reachable"); `cliffnotes --help` throws a SyntaxError in WSL | No budget; defects | Fix the tools | 0.3–0.5M |

Who reads code: Opus subagents made 138.8k shell reads against 7.5k Read calls; Opus main sessions 25.8k against 2.4k. `sed` ranges: p50 44 lines, p90 139. Concentration: the top 10 sessions carry 40% of all result tokens and the top 50 carry 74%; they are crew runs (scenebeans, celworld, gamecreatorsclub, frozenropes-next) with 24–105 agent transcripts each, spending 63–76% of their tokens on shell reads. Weekly text tokens from Oct 1: 46M, 37M, 24M, 68M, 30M, 7M (partial).

What precedes a run of image reads: other render or project scripts 11,988; `bx snap` 5,424; ffmpeg frame extracts 4,549; cel renders 1,882; browsing existing files 1,418; Playwright scripts 631; simulator screenshots 288. PNG long edge p50 1,300 px, p90 1,938.

Hand-rolled scripts (54,996 calls): file edits through python 26,578 (84 projects); `cat > file` heredocs 9,973; JSON inspection 2,691 (68 projects); image inspection with PIL/numpy 1,211 (53 projects); audio/video 879; transcript mining 752 (55 projects).

Errors: 2.1% of Bash calls failed (7,441 of 346,167): 793 hook denials, 451 quoting or heredoc errors, ~300 auto-mode classifier denials, 33 `bx: command not found`, 17 psql not found, 16 "Python was not found".

Mobile and games, per week: `bx snap` 1,303 calls; `bx js` into `window.__*` game hooks 1,093 (`__play` 1,652 total, `__make` 1,087, `__game` 903, `__lexemon` 545, `__lab` 451); hand-rolled Playwright 597; cel render 166; expo/metro 163; ssh mini gradle/adb 74; simulator screenshots 47; xcodebuild 25; lim 23; taste 15. Phone verification is a small slice; games and assets are verified mostly by image.

Not measured: image tokens are estimated (w·h/750, cap 1,600); the cache re-read cost of large results that stay in context; whether read content was used.

Scripts: `W:\junk\bx\eval\sinks\extract.ts`, `W:\junk\bx\eval\sinks\classify.ts`, `W:\junk\bx\eval\sinks\analyze.ts`, `W:\junk\bx\eval\sinks\dig.ts` … `W:\junk\bx\eval\sinks\dig6.ts`. Data: `W:\junk\bx\eval\sinks\calls-wsl.jsonl` (412 MB, private), `W:\junk\bx\eval\sinks\calls-win.jsonl`, `W:\junk\bx\eval\sinks\results\`.

## field: the browser-agent field in November 2026

Every URL read 2026-11-09. Stars and release dates from the GitHub API (`W:\junk\bx\eval\field\repos.txt`). Lead checks: the browser-harness table and the WSL note in the Claude Code docs were re-fetched and match; the fixed viewport (`W:\code\bx\src\daemon\session.ts:850`) and `ariaSnapshot({mode:"ai"})` in playwright-core 1.62.1 are in the tree.

| Tool | Observation | Replay | Who drives | Real-Chrome attach | Health |
| --- | --- | --- | --- | --- | --- |
| bx | Distilled DOM, ≤ 100 elements, action deltas | Typed flows with assertions; `drive` | Main model, or `bx agent` ladder | No (crx bridge planned) | Private |
| Playwright CLI v0.1.23 | Accessibility snapshot as YAML, to a file or stdout; `snapshot <ref>`, `--depth` | `run-code`, tracing | Main model | `attach --cdp=chrome`, extension; `--device` | 15.1k stars, Apache-2.0 |
| Playwright MCP v0.0.85 | Accessibility snapshot after each action | Planner/generator/healer agents | Main model | Extension bridge | 39.4k |
| agent-browser v0.41.2 | Accessibility snapshot with scope, depth, diff; annotated screenshots | `flow`, `batch` | Main model | `--auto-connect` (Chrome 144 Allow prompt); iOS Safari through Appium on macOS | 48.4k, Rust, several releases a week |
| Chrome DevTools MCP v1.12.0 | Accessibility snapshot; 61 tools; `--slim`; a CLI | None | Main model | `--autoConnect` (Chrome 144+) | 55.0k |
| browser-use / browser-harness | The agent writes Python against the browser | Cloud skills | Main model writing code | CDP attach to real Chrome | 120.4k / 19.0k, MIT |
| Stagehand v4 | Accessibility tree; `act`, `extract`, `observe` | Action cache, `selfHeal` | One LLM call per action | Browserbase | 26.0k, MIT |
| Skyvern v1.0.57 | Vision + DOM | Code cache with AI fallback | Agent | Cloud | 23.4k, AGPL |
| Claude in Chrome | Extension tools | None | Main model | Real Chrome; **not supported in WSL** | Paid plans |
| Anthropic `browser_toolset_20260801` | `read_page` accessibility tree, `find`, screenshots | None | API model (Haiku 5.5 supported) | Client-side | ~6,600 input tokens of overhead per request |

Ideas bx lacks, ranked by the agent:

| # | Idea | Evidence | Mapping onto bx |
| --- | --- | --- | --- |
| 1 | Upload, dialog, download, viewport/device | None exist in bx; Playwright auto-dismisses unhandled dialogs; rivals ship them | `bx upload`, `bx dialog accept\|dismiss`, downloads in the delta, `bx viewport` |
| 2 | Code mode: inline flows | browser-harness matched eval (2026-10-14, 100 tasks, Codex + GPT-6 Luna): same score, median input 2.1M tokens against 3.3M (agent-browser), 4.4M (Playwright MCP), 6.7M (Chrome DevTools MCP); cost $0.042 / $0.056 / $0.066 / $0.097 (https://github.com/browser-use/browser-harness). Programmatic tool calling cut tokens 37% (https://www.anthropic.com/engineering/advanced-tool-use) | `bx run --eval "<ts>"` or `bx run -` on the typed flow API |
| 3 | `bx src <ref>` | react-grab: 96% against 86% correct, 20.7 s against 45.1 s on 331 tasks (https://react-grab.com/benchmarks, vendor). LocatorJS v2.0.0 (2026-11-01) supports React 19 | Inject bippy with `addInitScript`; element → fiber → `getSource`; print `Component (path:line)` and three owners |
| 4 | `--attach chrome` | Chrome 144+ toggle at `chrome://inspect/#remote-debugging` with an Allow prompt (https://developer.chrome.com/blog/chrome-devtools-mcp-debug-your-browser-session); playwright-crx last release 2025-06-11, last push 2025-09-03 | `connectOverCDP` through DevToolsActivePort; supersedes the crx plan in `W:\code\bx\decisions.md:305` |
| 5 | Self-healing `bx run` | Stagehand: ~50K tokens and 20–30 s first run, 0 tokens and 2–3 s from cache (https://docs.stagehand.dev/v3/best-practices/deterministic-agent); Playwright 1.56 healer agent | `bx run flow.ts --heal`: a failed step goes to `bx agent`, which patches the flow and shows the diff |
| 6 | Scoped and structural snapshots | agent-browser `-s/-d`, Playwright CLI `snapshot <ref>/--depth`, Anthropic `read_page ref/depth`; no controlled study shows an accessibility tree beating a DOM distill | `bx els --in <target>`, `bx els --tree` |
| 7 | Per-project site memory | Agent Workflow Memory: +24.6% relative on Mind2Web, +51.1% on WebArena (https://arxiv.org/html/2409.07429v1) | `bx agent` reads and appends `<repo>/.bx/site.md` |
| 8 | Pin effort per `bx agent` rung | BU Bench v2.1, Haiku 5.5: low 45.6 at 2.7¢, medium 53.4, high 64.3, xhigh 69.5 at 46¢ (https://browser-use.com/benchmarks/agents, 2026-10-29) | Set and log effort per rung; measure on bx's own bench |
| 9 | Network → direct call | Vendor claims only | `bx net replay <id> [--patch json]` as an in-page fetch |
| 10 | WebMCP and DevTools tool discovery | Chrome origin trial 149–156, ship target 157; `devtoolstooldiscovery` adopted by Angular | `bx tools`, `bx tool <name> <json>`; register Sal's `window.__` hooks through it |
| 11 | A/B Anthropic's browser toolset inside `bx agent` | Stable; no evidence it beats custom tools | Implement its handlers on the daemon and compare |
| 12 | `bx snap --marks` | Small gains in papers | Ref numbers overlaid on screenshots |

Checked and rejected: more snapshot diffing (Playwright MCP added incremental diffs in v0.0.43, made them default in v0.0.51, and its README now lists only `full` and `none`); trace viewers (no evidence they help agents); Playwright WebKit as an iOS check (it is not iOS Safari). MCP's schema weight no longer argues against MCP: Claude Code defers MCP tool schemas by default and caps MCP results at 25K tokens (https://code.claude.com/docs/en/mcp).

Other numbers: outpost.ranger (2026-04-03, one 10-step task, Sonnet 4.6): MCP ~14 calls and 92 s; Playwright CLI ~40 calls and 240 s; agent-browser ~29 calls and 179 s (https://outpost.ranger.net/post/the-hidden-cost-of-fewer-tokens/), low to medium trust. BU Bench v2.1: Opus 5.5 high 75.0 at $2.35; Sonnet 5.5 high 72.7 at $1.53. dev-browser: 13 ms empty script warm, 18 ms snapshot (vendor).

Verdict: bx is **ahead** on inline budgeted output with action deltas, refs that survive re-renders, a cheap delegated agent with a cost trailer, typed zero-token flows that keep their assertions, `drive`, and ring-buffer recording. **Level** on the daemon + CLI + skill shape, batch, console/net, sessions. **Behind** on upload, dialogs, downloads, viewport/device, real-Chrome attach, scoped snapshots, source mapping, code mode. agent-browser's verbs are a superset of bx's hand-driving, but it is Rust (outside the stack) and lacks `bx agent`, typed flows, `drive` and stable refs: copy its verbs, don't wrap it.

## bench: bx against the rivals, measured

Scripted tasks, no model in the loop. bx 0.1.0 at 4298970 through `bx.exe` from WSL (Chrome 157 headless on Windows). Rivals on Linux, headless Chrome for Testing 158: `@playwright/cli` 0.1.23 (pwcli), `@playwright/mcp` 0.0.85 (pwmcp), `agent-browser` 0.41.2 (ab), `chrome-devtools-mcp` 1.12.0 (cdm). Each cell: calls / estimated tokens (chars/4) / ms. Latency is indicative only (different OS). Lead check: the T1 and T4 rows match `W:\junk\bx\eval\bench\out\results.jsonl`.

| Task | bx as taught | bx with `do` | pwcli | ab | pwmcp | cdm |
| --- | --- | --- | --- | --- | --- | --- |
| T1 open + first look, 12 pages summed | 12 / 3,595 / 6,428 | same | 24 / 223,825 / 12,708 | 24 / 32,021 / 6,767 | 24 / 193,394 / 4,378 | 24 / 153,461 / 15,946 |
| T2 fixture: log in, add a task, verify | 7 / 122 / 1,152 | 1 / 187 / 731 | 9 / 813 / 4,537 | 9 / 266 / 374 | 9 / 795 / 1,606 | 9 / 465 / 1,668 |
| T3 click "Issues" on a GitHub repo page | 2 / 894 / 2,291 | 1 / 920 / 1,642 | 3 / 17,220 / 8,776 (with `find`: 3 / 676 / 4,346) | 3 / 5,704 / 1,176 | 3 / 13,156 / 8,198 | 3 / 16,558 / 3,065 |
| T4 read a Wikipedia article | 2 / 2,776 / 963 (truncated) | 1 / 2,004 / 388 | 2 / 159,406 / 2,285 | 2 / 32,556 / 513 | 2 / 160,110 / 1,769 | 2 / 128,898 / 2,174 |
| T5 httpbin form: fill, submit, verify | 4 / 142 / 1,114 | 1 / 160 / 732 | 5 / 933 / 2,900 | 5 / 193 / 530 | 5 / 924 / 985 | 5 / 700 / 877 |
| T6 console errors + failed requests | 3 / 270 / 350 | 1 / 385 / 259 | 3 / 206 / 1,872 | 4 / 15,635 / 187 | 3 / 237 / 1,056 | 3 / 190 / 264 |

First observation per page (estimated tokens): fixture 27 / 175 / 42 / 155 / 100 (bx / pwcli / ab / pwmcp / cdm); MDN docs 706 / 31,073 / 1,413 / 6,640 / 4,441; Wikipedia 773 / 158,377 / 21,909 / 158,565 / 128,898; GitHub repo 805 / 18,970 / 3,966 / 13,051 / 11,494; Hacker News 770 / 12,350 / 3,899 / 12,324 / 6,865; httpbin form 102 / 535 / 186 / 485 / 326.

Fixed context cost (gpt-tokenizer tokens): bx 130 always + SKILL.md 4,551 on use; pwcli 48 + 3,760; ab 218 + 676 stub + 3,311 core skill; pwmcp 25 tool schemas 4,568 (unless the host defers them); cdm 32 tools 6,443 (`--slim`: 3 tools, 234).

Latency p50 / p90 (ms): bx.exe from WSL cold 1,379 / 10,045, `els` 83 / 143, `js` 77 / 91; pwcli 1,065 cold, observe 390, eval 892; ab 949 cold, observe 53, js 47; pwmcp in-process 736 cold, observe 8; cdm in-process 1,027 cold, observe 5. Interop costs 70–90 ms per bx call from WSL.

Findings, ranked by the agent:

1. **bx's first look at a real page is 9–60× smaller than a rival's** (3,595 tokens against 32,021–223,825 over 12 pages). Keep it.
2. **`console` and `net` cover the tab's whole life, not the current page.** On the fixture, `bx console` returned 11 entries and 2 came from the current action; the rest were GitHub and bench-page 404s from minutes earlier, with no source URL. `net --failed` listed a github.com 404 while on the fixture. Playwright's tools default to "since the last navigation" and print the source.
3. **`open` always prints up to 100 elements** (~800 tokens on any real page). T4 drops from 2,776 to 2,004 tokens when the page is opened another way; T3 through `open` costs 894 against 676 for pwcli's goto + `find "Issues"` + click.
4. **`els` drops input values and hrefs.** After a fill: `[18] textbox "What needs doing?" (focused)`. pwcli prints `textbox "Email" [ref=f17e6]: demo@taskbox.test`; cdm prints `link "jobs" url="…"`.
5. **`text` leads with page chrome and hard-cuts with no paging.** Wikipedia: ~25 UI lines, then `…(truncated)` at 8,000 of ~100K chars. No offset, outline or section flag. ab has `read --outline` and `read --filter`.
6. **The 100-element cap hides most of a list page.** Hacker News: 100 of 225 elements, about 14 of 30 stories, 13 slots spent on unnamed vote arrows (`[356] link #up_50431058`).
7. **About 15% of `els` is format overhead**: `link` as the role on 79–100 of 100 rows, two truncation lines, names that repeat their counts (`"Issues35 (35)"`). Trimming them cuts 12,213 chars to 10,333 with nothing lost.
8. **bx.exe from WSL sometimes stalls 10 s in interop**: 1 of 36 task calls failed before reaching the daemon (`WSL … ERROR: UtilAcceptVsock:281: accept4 failed 110`, 10,013 ms), and 1 of 5 cold starts took 10,045 ms.
9. Fixed context cost is about level with the rivals.

Also fatter: `do` echoes every command (~170 of 748 chars in T2); the delta repeats long titles and once printed a stale one after a client-side navigation; clicking a checkbox reports only `focus checkbox "Dark mode"`, not the new state.

Leaner than every rival: action results (~60 chars against ~300 for Playwright's tools); clicking by visible text with no snapshot first (T2 in 7 calls against 9; 1 with `do`); console errors inside the action result; budgets that hold (ab's `network requests` returned 38–62K chars on the fixture).

One call for a rival, several for bx: pwmcp `browser_fill_form` (many fields), pwcli `fill --submit`, pwcli `find "<text>"` (matches with context and refs, no snapshot), ab `read <url>` (page text without launching Chrome).

Formats differ in kind: Playwright's ARIA YAML is a nested tree with hrefs, input values, levels and text nodes, and every action prints its Playwright code; ab's `snapshot -i` is flat but gives table cells context (`cell "263 points by … | 126 comments"`); cdm is a nested tree with `description=` for unnamed elements. bx is a flat list of role + name + state, visible elements only.

Not measured: Claude's tokenizer (chars/4 and o200k used); variance on public pages (one sample each); runs with a model in the loop; bx latency natively on Windows.

Scripts and data: `W:\junk\bx\eval\bench\scripts\run.ts`, `W:\junk\bx\eval\bench\scripts\latency.ts`, `W:\junk\bx\eval\bench\scripts\fixed.ts`, `W:\junk\bx\eval\bench\out\results.jsonl`, `W:\junk\bx\eval\bench\out\latency.json`, raw outputs per call under `W:\junk\bx\eval\bench\out\`. Leftover to delete: `W:\junk\bx\eval\bench\node_modules` (228 MB).

## kin: prior art for tools that could follow bx

All URLs read 2026-11-09. Stars, licences and last-push dates from the GitHub API (`W:\junk\bx\eval\kin\gh-health.tsv`); npm versions and weekly downloads for 2026-11-02 to 2026-11-08 (`W:\junk\bx\eval\kin\npm-versions.txt`, `W:\junk\bx\eval\kin\npm-downloads.txt`). Lead check: the stats, the hooks `updatedToolOutput` passage, the OTel `tool_result` attributes, the missing TS LSP plugin and the absent `~/.claude/usage-data` all match the saved sources.

| # | Category | Verdict | Tool | Why |
| --- | --- | --- | --- | --- |
| 1 | Mobile simulator/emulator driver | Adopt | agent-device (Callstack) | bx's pattern for phones already: `@eN` refs, scope/depth/diff snapshots, `--settle` deltas, `.ad` replay with Maestro export, Limrun built in, remote proxy. MIT, TypeScript, 5,316 stars, 669,888 downloads/wk. Expo's docs recommend it. |
| 2 | TS type and symbol lookup | Adopt | Claude Code `typescript-lsp` plugin | Diagnostics arrive after every edit; the LSP tool does definition, references, hover type, symbols, implementations, call hierarchy. Not installed here (`rust-analyzer-lsp` is). |
| 3 | Telemetry and friction mining | Build on Claude Code OTel | Bun OTLP sink + report | `claude_code.tool_result` carries tool_name, success, error_type, duration_ms, input and result bytes, and the full Bash command with `OTEL_LOG_TOOL_DETAILS=1`. Nothing existing maps friction onto a specific skill file. `/insights` has never been run here. |
| 4 | Zero-vision UI checks | Build inside bx (`bx audit`) | axe-core + a small layout script | axe-core: MPL-2.0, 110.9M/wk, finds ~57% of WCAG issues. Layout checks (overflow, clipped, truncated, tap target < 44 px) exist only in 2-to-22-star projects (agnt's `checkTextFragility`): copy the checks. |
| 5 | Game harness (three.js) | Build as a bx convention + skill | `render_game_to_text()` / `advanceTime(ms)` contract + Playwright's clock | The contract is widely copied. `page.clock.install/runFor` already ships in the playwright-core bx embeds. Nothing has deterministic stepping and frame-time capture together. |
| 6 | Terminal and long-running processes | Trial | tuistory | MIT (npm), TypeScript, 17,877/wk. Auto-starting daemon, `wait <pattern>`, `read` (output since last read), reattaches on rerun instead of "port in use". None of these tools caps output the way bx does. |
| 7 | Database (Postgres, Prisma) | Build a thin `db` CLI | borrow from DBHub and crystaldba/postgres-mcp | Nothing has "rows changed since a mark" or an instant reset. prisma/mcp is archived. |
| 8 | Command-output compression | Don't adopt rtk | rtk and headroom as references | An independent replay of 500 Claude Code sessions ($926 baseline; codepointer.dev, 2026-06-18): rtk cut spend 0.5%, headroom 2.8%, all three tools 3.7%. rtk touched 22% of tool-output tokens; the rest went through Read. PostToolUse `updatedToolOutput` replaces any tool's output, Read included. |

Details that change a decision:

- **agent-device.** `snapshot -i` prints `@e2 [button] "Add"`; `-d <depth>`, `-s <label|@ref>` scope; `diff snapshot`; off-screen items collapse to one line (`[off-screen below] 3 interactive items: "Privacy", …`); refs pinned to a generation (`@e12~s42`). Replay reports `divergence.kind: selector-miss`; no self-healing. The remote proxy binds 127.0.0.1 with a bearer token; its docs tunnel through cloudflared or ngrok (banned here), so `ssh -L` to the mini is the fit (inferred, not tested). `--save-script` is rejected against a remote daemon. React Native: `react-devtools profile` reports commits over 16 ms. Vendor numbers: a session went from 150K tokens to 69.2K; 12 snapshots cost about 5K tokens, the same as 3 screenshots. Alternatives: mobile-mcp (10,440 stars, 34 MCP tools), Maestro (keep for CI flows), MobileBuildMCP (optional: `ssh mini` and `signing` already cover builds).
- **TS LSP.** Install is `npm i -g typescript-language-server typescript` plus `/plugin install typescript-lsp@claude-plugins-official`. TypeScript 7 (`tsgo --lsp`) went GA 2026-07-08; pointing the plugin at it is untested.
- **Telemetry.** A local OTLP sink keeps this run's counts live without re-parsing 77 GB of JSONL, and (inferred) records output size before any hook rewrite. Skill auto-tuning exists (GEPA gskill: 55→82% and 24→93% pass rates on generated tasks, vendor numbers) but learns from generated tasks, not transcripts.
- **Game harness.** OpenAI's develop-web-game contract: `window.render_game_to_text()` returns concise JSON state, `window.advanceTime(ms)` steps deterministically. Compare state text, not pixels (golden frames only hold per rendering backend).
- **Database.** DBHub's `search_objects` discloses schema progressively (~1.4K tokens default, vendor figure); crystaldba's restricted mode is a READ ONLY transaction plus a parser that rejects COMMIT/ROLLBACK plus a timeout. Postgres 18 `file_copy_method=clone` clones 6 GB in ~212 ms but needs XFS/ZFS/btrfs/APFS; on ext4 `CREATE DATABASE … TEMPLATE` is a full copy, fine for small dev databases. Mark-and-diff is an audit trigger plus "rows since a txid".
- **Compression.** Claude Code already caps Bash output (over ~30K chars becomes a path plus a 2K preview). If anything is built, it is a Bun PostToolUse budgeter covering Bash and Read that never trims failure lines and stashes the full output with its path, not command rewriting.
- **For `bx src <ref>`**: React's `react-devtools-cdt-mcp` (MIT, 0.1.0, 2026-09-09, experimental) adds `react_get_component_source` and `react_get_component_by_dom_element` to chrome-devtools-mcp.

Not tested: agent-device's proxy over `ssh -L`; typescript-lsp on `tsgo`; `updatedToolOutput` on Read; whether transcripts store the original or the replaced output. No independent token benchmarks exist for the mobile, terminal or database tools.

Saved sources: `W:\junk\bx\eval\kin\notes.md`, `W:\junk\bx\eval\kin\hooks-doc.md`, `W:\junk\bx\eval\kin\otel-doc.md`, `W:\junk\bx\eval\kin\ad-docs\snapshots.md`, `W:\junk\bx\eval\kin\ad-docs\remote-proxy.md`, `W:\junk\bx\eval\kin\ad-docs\replay-e2e.md`, `W:\junk\bx\eval\kin\ad-docs\limrun.md`.

## usage: what agents actually do with bx

Coverage: 1,759 transcript files from both trees, deduped by session and `tool_use_id`; 1,122 sessions or subagents; 32,829 Bash calls that run bx (18,101 before 2026-10-12, 14,163 from 10-12 to 11-04, 564 since the WSL move on 11-04); 69,917 bx invocations. Daemon logs: 1,184,293 command records, 2026-08-07 → 11-09. `C:\Users\dested\.bx\agent-log.jsonl`: 387 rows. Numbers are since 2026-10-12 unless a line says otherwise. Lead checks: counts match `W:\junk\bx\eval\usage\analysis.json`; the snap scale code is at `W:\code\bx\src\daemon\session.ts:1684`; the sleep total was recounted from the extracts (12.3 h for 10-12 → 11-03 by the lead's count against the agent's 15.0 h; same order).

| # | Pattern | Count | Cost | Fix |
| --- | --- | --- | --- | --- |
| 1 | Fixed sleeps around bx | Shell `sleep` in 5,802 of 16,261 bx calls (36%): after `open` 1,671, after `click` 1,427, after `reload` 281; plus 1,645 `bx wait <ms>` | ~15 h of shell sleep in 28 days; `wait --js/--idle/--url` appears in 851 calls | `open`/`reload --ready <js>`; the skill teaches `wait --js` and drops `bx wait 500` from its canvas example |
| 2 | Headed snaps are saved at device pixels | Headed snaps wider than 1,600 px: 4,114 viewport + 847 `--el` + 380 `--full`, against 278 at ≤ 1,024. Headless: 4 of 462 | ~1,500 against ~740 image tokens per Read; ~0.65M tokens a week (estimate) | Divide the clip scale by `devicePixelRatio` (`W:\code\bx\src\daemon\session.ts:1684`) |
| 3 | Screenshots read as images | 88% of snaps are Read within 3 calls (6,268 of 7,150, all eras); 4,092 image Reads trace to bx snaps, with 16,920 more from other sources in the same sessions | ~5.7M image tokens against 1.11M tokens of bx text (estimate) | Fix 2 first; then a text answer about a snap; the skill says when a snap is needed |
| 4 | `js` as the general-purpose verb | 7,510 calls (28% of invocations; 52% of daemon commands); `js > file` 1,510 times to get past the 4,000-char cap | Quoting (1,023 `js @file`), helper preludes, chunked exports (one agent pulled an 823 KB buffer out in 100K slices) | `js --out <file>`; `box <target>` (rect + computed style, 507); `scroll` (407); `storage` (232) |
| 5 | Iframes reached through `contentWindow` | 793 calls; 438 logged failures reading `contentWindow` of null | A prelude in every call, plus races | `--frame <target>` on `js`, `wait --js`, `text`, `snap` |
| 6 | Output thrown away or filtered in the same command | 10,556 of 27,649 invocations (38%): `>/dev/null` 6,833, `> file` 2,224, `tail` 840, `head` 499, `grep` 192 | `open`'s element list is discarded in 56% of opens (1,563 of 2,794) and followed by an action on a printed ref in 39 of 397 lone opens | `open` prints title, URL and counts; `snap` prints only the path; `-q` for chains |
| 7 | Long in-page scripts hit the 10 s deadline | 142 failures; 1,220 calls set `--deadline` or `--timeout` | Retries | Skill: `--deadline`, `drive` |
| 8 | bx wrapped in `timeout N` | 1,998 calls (12.3%) | Duplicates bx's own deadlines | One skill line |
| 9 | Same verb retried right after a failure | 388 of 861 failed calls (45%, all eras) | Turns; most are the page not being ready | Readiness waits |
| 10 | Delegation is rare | `bx agent` is 69 of ~27K invocations (0.25%); 18 of 114 bx sessions delegate. Real runs: Haiku 30 of 32 pass ($0.28 total); Sonnet 45 of 88 pass, 15 ended by budget ($15.10, 98% of delegated spend) | "agent is the default" doesn't match use | Reframe the skill; find out why Sonnet runs out of budget |
| 11 | Features nobody uses | `els --diff` 0, `--keep-going` 0, `expect` 92, `net body` 7, `--then` 115, `do`/`-` 271 | None: 83% of calls already hold several bx commands; only 8 lone actions were followed by a lone look | Cut them from the skill |
| 12 | Exit code 144 on Windows | 58 `stop` calls plus `tab`, `open`, `run` (98 in all) | Reads as a failure | Unexplained: the agent attributed it to "no daemon", but a stop with no daemon exits 0 in WSL (lead test) |
| 13 | Help lookups and guessed verbs | 296 help calls (31K tokens); 23 guessed verbs (`screenshot`, `eval`, `goto`) | Small | Alias the guesses |
| 14 | Snap paths in WSL | All 418 Reads of a bx-printed image since 11-04 were hand-translated to `/w/...`; 1 failed | One step per Read | Print the Linux path to a WSL caller |

Volume and shape:

- **About 97% of daemon traffic is scripted**: 928,628 daemon commands against 27,649 invocations in transcripts. Flows, shell loops and harness scripts send the rest (`gcc-online` alone: 126K `js`, 63K `wait`).
- **Verb mix in transcripts (all eras)**: js 18,425 · snap 8,284 · open 7,640 · `wait <ms>` 7,563 · click 5,786 · els 3,045 · console 2,832 · text 2,595 · run 1,368 · stop 1,239.
- **What `js` is for**: app state through `window.__*` hooks 2,594 · other 1,770 · DOM query or text 1,162 · computed style or layout 507 · scroll 407 · location or title 304 · storage or cookies 232 · timers 161 · JS click 150 · perf 124 · fetch 76 · canvas pixels 18.
- **The real "verify a fix" loop** is `open → sleep → js (app state) → snap → Read png`. Top 2-grams: js>js 6,599 · js>snap 2,956 · wait>js 2,705 · snap>js 2,449 · open>wait 2,110 · click>wait 1,968. `expect` is 0.3% of invocations.
- **Daemon-side latency p50 / p90 (ms)**: js 2 / 19 · els 5 / 16 · text 7 / 34 · click 149 / 712 · fill 96 / 238 · open 824 / 2,017 · snap 257 / 2,126 · reload 1,233 / 2,765.
- **Failure rate in logs**: 0.41% since 10-12 (3,825 of 928,628), from 9.7% before (11,617 of those from one loop on a dead browser). Top classes: click target_not_found 481 · js `contentWindow` of null 438 · click timeout 173 · js deadline 142 · wait text not visible 78 · js Target crashed 70. `ambiguous` 30 and `stale_ref` 30.
- **Lifecycle**: 2,604 daemon starts over 75 active days; 99 browser relaunches; 326 profile folders on disk today (lead count).
- **bx text per session**: p50 1,582 tokens, p90 6,182 (10-12 → 11-04).
- **Output post-processed, by verb**: reload 93% · key 88% · wait 81% · mouse 72% · press 68% · fill 60% · open 56% · click 40% · js 37% · snap 26% · text 17% · els 7%.
- **Flows**: 36 of the 150 `.flow.ts` files on disk are ever named in a `bx run` (24%); 1,182 runs.
- **The WSL move didn't push agents off bx**: 13 of 33 sessions since 11-04 use it (39%), against 85 of 513 in Oct 13–31.
- **`bx agent` before 10-12**: Sonnet passed 14 of 105.

Five struggling sessions (tool timelines only): sim-80k `play` (295 calls, 18 errors: js before the app was ready, async probes past the deadline, audio exported in chunks); gamecreatorsclub `stage` (223 calls: waits on testids not yet visible, heredoc quoting); gamecreatorsclub `make2` (597 calls, 1 error, ~364 image Reads: the cost was volume, `els | head -30` 313 times); tooth-and-tribe `tribe4` (the game runs in an iframe, every probe through `contentWindow`); mobile-game-2 `consoles` (third-party consoles read with `els --clickables | sed -n 28,60p` and `text … | sed`).

Skill against behaviour (`W:\code\bx\skill\SKILL.md`): line 14 says `bx agent` is the default (0.25% of use); the snap row says to Read it only if needed (88% are Read); line 171 teaches `bx wait 500`; the verify trio at line 223 goes unused. Not taught: iframes in `js`, getting more than 4,000 chars out, `--deadline`, that headed snaps come out double size, that every verb has a deadline, that bx prints Windows paths in WSL.

Not measured: tokens are chars/4 and image tokens (w·h)/750; transcript failure counts are a floor (redirects hide exit codes); logs rotate, which distorts volumes before 10-12; the sample since 11-04 is small (564 calls in 13 sessions); `js` clusters come from keyword regexes.

Scripts and results: `W:\junk\bx\eval\usage\analyze.ts`, `W:\junk\bx\eval\usage\logstats.ts`, `W:\junk\bx\eval\usage\postproc.ts`, `W:\junk\bx\eval\usage\snapw.ts`, `W:\junk\bx\eval\usage\imgsrc.ts`, `W:\junk\bx\eval\usage\analysis.json`, `W:\junk\bx\eval\usage\logstats.json`, `W:\junk\bx\eval\usage\samples\js-examples.txt`.
