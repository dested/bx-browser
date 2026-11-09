# bx evaluation: what to fix, what to add, what to build next

- **Date:** 2026-11-09
- **Status:** done (advice only; no bx source changed)
- **Type:** analysis
- **Evidence:** `W:\code\bx\plans\2026-11-09-bx-eval\evidence.md` (every number below, with its source and script)
- **Run plan:** `W:\code\bx\plans\2026-11-09-bx-eval.md`
- **Board:** https://board.localhost/t/675

## The answer

**bx is the leanest browser tool I could measure, and its shape is the one the field converged on. Don't rebuild it.** Its own text is 1% of what your agents read, so shaving it further buys almost nothing. The wins are around it:

1. **Four defects give wrong or bloated results today**, and one of them reports success for an action that was cancelled.
2. **Agents don't use bx the way the skill teaches.** The real loop is `open → sleep → js (app state) → snap → Read the png`. The tool and the skill serve a different loop.
3. **Screenshots cost about five times bx's text.** bx needs ways to answer a visual question in text.
4. **Gaps send work elsewhere**: 5,176 calls went to hand-rolled Playwright scripts and claude-in-chrome, against 18,130 to bx.
5. **Every call from WSL pays 70 ms and sometimes 10 s** for the trip through `bx.exe`. A direct call takes 2 ms (measured).

The largest efficiency win isn't in bx at all: **74% of tool-result tokens are agents reading code through `sed`, `cat` and `grep`.** That is where the next tool pays.

| Number | What it is |
| --- | --- |
| 9–60× | How much smaller bx's first look at a page is than Playwright CLI, Playwright MCP, agent-browser and Chrome DevTools MCP (3,595 tokens against 32,021–223,825 over 12 pages) |
| 1.0% | bx's share of tool-result tokens across 485,621 tool calls in 5.7 weeks (386K of ~37M tokens a week) |
| 74% | Share spent reading code through the shell and Read (27.5M tokens a week) |
| ~5× | Image tokens from bx screenshots against bx's text since 2026-10-12 (5.7M against 1.11M, estimated) |
| 36% | bx calls that carry a fixed shell `sleep` |
| 28% | bx invocations that are `js` |
| 0.25% | bx invocations that are `bx agent`, which the skill calls the default |
| 0.41% | bx's failure rate in the daemon logs since 2026-10-12 (9.7% before) |
| 2 ms / 73 ms | A `js` call from WSL straight to the daemon, against the same call through `bx.exe` |

## How agents really use bx

- **About 97% of daemon traffic is scripted**: 928,628 daemon commands since 2026-10-12 against 27,649 invocations typed by agents. Flows, shell loops and harness scripts send the rest.
- **`js` is the main verb** (18,425 of 69,917 invocations), ahead of `snap` 8,284, `open` 7,640, `wait <ms>` 7,563, `click` 5,786 and `els` 3,045. Its largest use is reading app state through `window.__*` hooks (2,594 calls since 10-12, under five different names: `__play`, `__make`, `__game`, `__lexemon`, `__lab`).
- **88% of screenshots are read as images** within three calls.
- **38% of invocations throw their output away or filter it** in the same command (`>/dev/null` 6,833, `> file` 2,224, `tail`, `head`, `grep`).
- **Agents already batch**: 83% of Bash calls hold several bx commands. `--then` (115 uses), `do` (271), `els --diff` (0), `--keep-going` (0) and `expect` (92) solve a problem agents solved another way.
- **The distilled element list, the most engineered part, is a small share of use.** bx is mostly a remote control for apps that expose their own state, plus a camera.

## 1. Fix what is wrong

| Defect | Evidence | Change |
| --- | --- | --- |
| A click on a button guarded by `confirm()` prints `✓ clicked` while the dialog was cancelled. `alert()` vanishes. | Lead test, `W:\junk\bx\eval\lead\confirm.html`: the page reads `cancelled`. Nothing in `W:\code\bx\src` handles dialogs. | Report every dialog in the action result (`dialog confirm "Delete invoice?" → dismissed`). `--accept` on the action; `bx dialog accept\|dismiss` as a standing policy. |
| Headed screenshots are saved at device pixels, not at the 1,024 px budget. | 5,341 headed snaps wider than 1,600 px against 278 at ≤ 1,024; headless 4 of 462. `W:\code\bx\src\daemon\session.ts:1684` scales by CSS width only. | Divide the clip scale by `devicePixelRatio`. About 0.65M image tokens a week (estimate). |
| `console` and `net` return the tab's whole life with no source URL. | On the fixture, 11 console entries, 2 from the current page; `net --failed` listed a github.com 404. | Default to "since the last navigation", print the source, keep `--all`. |
| A checkbox click reports `focus`, not the new state. The delta can carry a stale title after a client-side navigation. | Bench T2, T3. | Print `checked`/`unchecked` (and a select's new value) in the delta; read the title after settle. |
| The skill claims "Opus 5.5 12/12 at ~$0.09". | `W:\code\bx\bench-agent-results.json` has the Opus tier at 0/12, `endedBy: error`. `--opus` is "~2.5× Sonnet" in the skill and "~2× Sonnet" in `W:\code\bx\src\argv\usage.ts`. | Rerun the tier or remove the claim. |
| `bx.exe` from WSL sometimes dies in interop after 10 s. | 1 of 36 bench calls (`UtilAcceptVsock … accept4 failed 110`); 1 of 5 cold starts took 10,045 ms. | Section 5. |
| Exit code 144 from `stop`, `tab`, `open` and `run` on Windows. | 98 calls from 10-12 to 11-04. Not reproduced in WSL (a stop with no daemon exits 0). | Reproduce on Windows before guessing. |

## 2. Serve the loop agents actually run

| Waste | Evidence | Change |
| --- | --- | --- |
| Fixed sleeps | Shell `sleep` in 5,802 of 16,261 bx calls; about 15 h slept inside bx commands in 5.7 weeks. 45% of failed calls retry the same verb, mostly because the page wasn't ready (481 `target_not_found`, 438 reads of a null `contentWindow`). | `open`/`reload --ready "<js>"`, defaulting to the app's own ready signal (section 6). The skill teaches `wait --js` and drops its `bx wait 500` example (`W:\code\bx\skill\SKILL.md:171`). |
| Getting data out of `js` | `js > file` 1,510 times to pass the 4,000-char cap; one agent pulled an 823 KB buffer out in 100K slices. | `js --out <file>`: the value goes to disk and the reply is the path and size. |
| Iframes | 793 calls reach through `contentWindow`. | `--frame <target>` on `js`, `wait --js`, `text` and `snap`. |
| Layout, scroll and storage through `js` | Computed style or rect 507, scroll 407, storage or cookies 232. | `bx box <target>` (rect + the computed styles that matter), `bx scroll`, `bx storage get\|set`. |
| Output nobody reads | `open`'s element list is discarded in 56% of opens and followed by an action on a printed ref in 39 of 397. `reload` 93%, `wait` 81%, `fill` 60% discarded. | `open` prints title, URL, errors and a count line; the list comes from `els` or `--then els` (a contract change, decision 1). `snap` prints only the path. `-q` for chains. |
| Reading a slice of a page | Agents pipe `text` and `els` through `sed`, `head` and `grep`; `text` leads with ~25 lines of page chrome and hard-cuts at 8,000 chars with no paging. | `text --outline`, `--section "<heading>"`, `--grep <pattern>`, `--from <offset>`; main content first. `bx find "<text>"` returns matches with refs and context (Playwright CLI's `find` does T3 in 676 tokens against bx's 894). |
| Redundant guards and guesses | 1,998 calls wrap bx in `timeout N`; 142 `js` calls hit the 10 s deadline; 23 guessed verbs. | One skill line on deadlines and `--deadline`; aliases for `screenshot`, `eval`, `goto`. |

## 3. Give bx eyes that return text

Fleet-wide, agents read 8,717 images a week (~9.7M tokens, estimated). 20,009 image reads directly follow another image read.

| Change | What it does |
| --- | --- |
| Fix the headed scale (section 1) | Halves the cost of most bx screenshots. |
| `bx audit [--at 1280,390]` | Zero-vision checks, text out: overflow, clipped or truncated text, overlap, tap targets under 44 px, axe-core violations (it finds ~57% of WCAG issues). Add your own visual rules as checks: a heading that ends in a period, an eyebrow above a heading, `dark:` classes or `prefers-color-scheme`. Agents currently check these by reading screenshots. |
| `bx snap --ask "<question>"` | A Haiku-class model answers; the image never enters the lead's context. For checks ("is the modal open", "does the header overlap the table"), not for judging how something looks. |
| `bx snap --sheet` | Several states or viewports in one image. |
| `bx snap --diff <baseline>` | Text when under 5% changed, a crop of the changed region otherwise, a full image above 80%. |
| State text for games | `window.render_game_to_text()` instead of pixels (section 6). Golden frames only hold per rendering backend. |

## 4. Close the gaps that send agents elsewhere

| Missing | Evidence | Verb |
| --- | --- | --- |
| Viewport and device | 832 hand-rolled Playwright calls set a viewport and 208 emulate a phone. bx is fixed at 1,280 × 800 (`W:\code\bx\src\daemon\session.ts:850`). Your artifact rule requires a 390 px screenshot. | `bx viewport 390x844 [--dpr 3] [--touch]`, `bx device "<name>"`, `snap --at 390`. |
| GPU for WebGL | 381 calls pass GPU launch args. | A `--gpu` launch option per profile. |
| Frame time | 124 `js` perf probes; your games rule wants frame-time telemetry. | `bx perf [--cpu 4x] [--for 5s]`: frame-time percentiles as text. |
| Upload and download | A file input lists as `[3] textbox #f`; no verb exists. | `bx upload <target> <file>`; downloads reported in the delta with their path. |
| Your real Chrome | claude-in-chrome: 1,773 calls and 764 images, and it isn't supported in WSL. | `bx --attach`: Chrome 144+ lets a tool attach to the running browser after an Allow prompt. This replaces the playwright-crx plan (`W:\code\bx\decisions.md:305`); that library last shipped 2025-06-11. |
| Loops over pages | 295 hand-rolled scripts loop over URLs. | Code mode (section 6). |

WebKit (40 calls) isn't worth adding: Playwright's WebKit is not iOS Safari. The mini's simulator is.

## 5. Make WSL a first-class caller

Every session has run in WSL since 2026-11-04, and bx still answers as a Windows program.

| Measured from WSL | Through `bx.exe` | Straight to the daemon over localhost |
| --- | --- | --- |
| `js 1+1`, p50 | 73.4 ms | 1.9 ms |
| `els`, p50 | 67.8 ms | 1.8 ms |

- `bx` isn't on the WSL PATH; only `bx.exe` is.
- bx printed a Windows path 465 times since the move and a Linux path never. All 418 Reads of a printed image were translated by hand.
- Fallback verbs (`do`, `-`, `help`) run Windows Bun over `\\wsl.localhost`: 114–130 ms.

**Change:** a Linux `bx` on the PATH. It reads the daemon's run file, posts to `/argv` on 127.0.0.1, accepts and prints `/w/...` paths, and uses interop only to cold-start the Windows daemon. The existing front door is C#; building the same source for linux-x64 keeps one front door.

## 6. Make bx stack-aware

Every rival treats a page as a black box because it has to. You have one stack, so bx doesn't.

| Idea | Why | Evidence |
| --- | --- | --- |
| **One app contract** in sal-starter and the game template: `window.__app` with `ready`, `state(path?)`, `routes`, `act(name, args)`, and for games `advanceTime(ms)` and `renderText()` | Replaces five ad-hoc hook names and most sleeps. bx gains `bx state [path]`, `bx act`, and a ready signal it can wait on by default. Registering the same functions as WebMCP tools lets any agent find them (`bx tools`). | 2,594 `js` calls read `window.__*` hooks; the `render_game_to_text` / `advanceTime` contract is widely copied; `page.clock` already ships in bx's playwright-core. |
| **tRPC in the action delta**: `→ tasks.create ✓ 41 ms`, `✗ invoices.delete 409` | "Did my click do the thing" becomes one line of text, not a screenshot. | bx already prints console errors in the delta; your API layer is tRPC everywhere. |
| **`bx src <ref>`**: `InvoiceRow (…\InvoiceRow.tsx:42) ← InvoiceTable ← BillingPage` | Goes from a thing on screen to its source without a search. It attacks the largest sink (code reading) from the UI side. | react-grab's benchmark: 96% against 86% correct, 20.7 s against 45.1 s on 331 tasks (vendor). Engines: bippy, or React's `react-devtools-cdt-mcp`. |
| **Code mode**: `bx run -` takes inline TypeScript on the typed flow API | Loops and conditions in one call. Agents already chain commands in one Bash call; this gives that types and control flow. | browser-harness's matched eval: same score at 2.1M median input tokens against 3.3–6.7M for the tool-call designs. |
| **`bx.json` per repo**: base URL, profile, login recipe, viewports, ready expression; `bx open /settings` | The next agent doesn't rediscover ports and logins. | Orientation repeated per agent costs 1.5–2.5M tokens a week fleet-wide (estimate). |
| **`bx run --heal`** | A failed flow step goes to `bx agent`, which patches the flow and shows the diff. | 36 of 150 flow files on disk are ever run by name. Stagehand reports ~50K tokens on a first run and 0 from cache. |
| **Cross-layer delta**: UI change + tRPC calls + rows changed | One action, three layers, one reply. Needs the `db` tool below. | No tool has "rows changed since a mark". |
| **Origin allowlist for `bx agent`** | An agent in a signed-in profile reads untrusted page text. The newest row in `C:\Users\dested\.bx\agent-log.jsonl` is a run inside App Store Connect. | The daemon's HTTP surface is fine (token on everything but `/health`); prompt injection is the real exposure. |
| **QA bridge** | `bx agent` pre-runs each `qa` flow and marks it machine-checked before you click through it. | An idea; no data. |

## 7. Trim the element list where it misleads

These matter for correct targeting on real pages, not for fleet tokens.

- **Repeated controls have no context.** A three-row table lists `button "Edit"` three times, and `click Edit` answers `ambiguous` with the same three bare lines. Add the row or section: `button "Edit" · row "INV-1042 Globex"`, `button "Save" · in "Billing settings"`.
- **No values.** After a fill the line still reads `textbox "Search" (focused)`. Print the value, a select's choice, a checkbox's state. Rivals do.
- **List pages overflow the cap.** Hacker News shows 100 of 225 elements, about 14 of 30 stories, with 13 slots spent on unnamed vote arrows. Collapse a repeated structure to its template plus the first rows, drop unnamed junk, and summarise what is off-screen in one line (agent-device does).
- **About 15% is format overhead**: the role `link` on 79–100 of 100 rows, two truncation lines, names that repeat their count.
- **`els --in <target>`** for a scoped list. Every rival has one.

## 8. Teach what is true, and measure it

- **Rewrite the skill around the real loop**: open with a ready condition, read state, look only when the question is visual. Cut `els --diff`, `--keep-going` and the verify trio. Add iframes, `js --out`, deadlines, headed against headless snaps. It is 4,551 tokens loaded whole; split it into a core plus `bx help games|flows|recording|agent`.
- **Stop calling `bx agent` the default.** Real runs since 10-12: Haiku passed 30 of 32 for $0.28 in total; Sonnet passed 45 of 88, with 15 ended by budget, for $15.10. Point it at third-party sites and long chores with a checkable outcome, and find out why the Sonnet rung runs out of budget.
- **Pin effort per rung.** `W:\code\bx\src\agent\driver.ts` sets none. On BU Bench, Haiku 5.5 scores 45.6 at low effort and 69.5 at xhigh.
- **The benchmark can't see an improvement.** Haiku, Sonnet and the ladder all score 12/12 on the fixture suite. Two replacements:
  - a **size gate**: the bench agent's harness (`W:\junk\bx\eval\bench\scripts\run.ts`, 12 pages, 6 tasks) moved into the repo, failing when a first look or a task grows;
  - a **real-task suite** drawn from the 120 real rows in the agent log and the five struggling sessions.
- **`W:\code\bx\bench-results.json` dates from 2026-08-07** (click median 188 ms; today about 4 ms). Refresh or delete it.

## 9. One registry for verbs

A verb is defined in about ten files: `protocol.ts`, `session.ts`, `argv/verbs.ts`, `argv/usage.ts`, `agent/tools.ts`, `flows/api.ts`, `flows/synthesize.ts`, the skill, the README and the site. Sections 2–6 add about fifteen verbs and flags. Build the registry first and generate the usage text, the skill's reference table, the agent tools and the flow API from it.

## What to build besides bx

Ranked by the sink each one addresses.

| # | Tool | Sink it addresses | Verdict |
| --- | --- | --- | --- |
| 1 | TS language server plugin for Claude Code | Code reading, 27.5M tokens a week | **Adopt.** Not installed here (`rust-analyzer-lsp` is). Definition, references, hover types and diagnostics after every edit. |
| 2 | `look` | Images, ~9.7M tokens a week; sources are render scripts 11,988, `bx snap` 5,424, ffmpeg frames 4,549, cel renders 1,882 | **Build**, standalone, with bx's `snap --ask/--sheet/--diff` on top. |
| 3 | A repo card (`cliffnotes card`) | Orientation repeated per agent, 1.5–2.5M a week; git output 0.3–0.5M | **Build** inside the cliffnotes CLI: one budgeted card (map digest, ports, env keys present, git state), cached per commit, pasted into every crew brief. |
| 4 | `cx` | Code reading: whole-file `cat` (p90 14.8K chars), same-agent re-reads 1.75M, files another agent already read 2.38M | **Trial before building out.** Outline-first reads, symbol slices, capped grep. The risk is adoption: bx's own data shows agents keep their habits whatever a skill says. Try it on one crew run with telemetry on. |
| 5 | Friction report | Everything above was found by one pass over the transcripts | **Build** on Claude Code's OpenTelemetry events (`tool_result` carries tool, success, duration, sizes and the full command): a local sink plus a weekly report that proposes skill and CLI patches. This run's scripts are the prototype. |
| 6 | agent-device (Callstack) | Phone verification | **Adopt on the mini; don't build a mobile twin.** It is bx's pattern for simulators: refs, scoped snapshots, settle deltas, replay, Limrun built in. MIT, TypeScript, 669,888 downloads a week. Its docs tunnel through ngrok; use `ssh -L` (untested). |
| 7 | An agent-CLI kit | board CLI fails 14.3% of calls (142 JSON parse errors, 107 "not reachable"); `cliffnotes --help` throws in WSL; bx prints Windows paths | **Build.** bx's real invention is a grammar: budgets, deltas, deadlines, errors that say what to do next. Extract it for `board`, `qa`, `cliffnotes`, `sal`, `keys`, with a size test per CLI. |
| 8 | `db` | prisma/psql is 0.6% of tokens; nothing offers mark, diff or reset | **Build thin, later**, when the cross-layer delta needs it. |
| 9 | tuistory | Dev servers and long processes; ~67 h slept in 5.7 weeks | **Trial.** `wait <pattern>`, output since last read, reattach on rerun. |

**One skill line, no tool:** agents edit through python heredocs twice as often as through Edit (26,578 against 12,351), and Edit failed 400 times with "File has not been read yet", because they read with `sed`.

## What not to do

- **Don't chase latency or snapshot size for their own sake.** `js` is 2 ms and `els` 5 ms daemon-side; bx's text is 1% of the total.
- **Don't adopt rtk or headroom.** An independent replay of 500 sessions found rtk cut spend 0.5%; it only sees Bash.
- **Don't build a mobile twin.** agent-device exists.
- **Don't continue the playwright-crx bridge.** Chrome's own attach replaces it.
- **Don't move to MCP.** The field moved toward CLI plus skill; bx is already there.
- **Don't add more diffing.** `els --diff` has zero uses, and Playwright MCP walked its incremental snapshots back.
- **Don't invest further in `bx agent` until a benchmark can show the result.**

## Decisions I need from you

| # | Decision | My pick |
| --- | --- | --- |
| 1 | `open` stops printing the element list by default (a change to what agents and the skill see; flows and `bx agent` are unaffected) | Yes, with `--els` to get it back |
| 2 | Install the TS language server plugin (global Claude setup) and agent-device (on the mini) | Yes to both |
| 3 | A Haiku-class model answers screenshot questions for `snap --ask` | Yes, for checks only; anything you will look at stays with the lead |
| 4 | `bx --attach` to your real Chrome | Yes, opt-in per run, with an origin allowlist |
| 5 | Turn on Claude Code telemetry to a local sink, including full Bash commands | Yes, local only |
| 6 | `window.__app` as the contract in sal-starter and the game template | Yes; start with sal-starter and one game |
| 7 | Order of work | Section 1 and 5 first, then the registry, then 2, 4, 3, 6 |

I can size any of these in agent-hours with `/scope`.

## What this doesn't prove

- Tokens are chars/4 (o200k for the bench's second column); image tokens are estimated from dimensions. No Claude tokenizer was run.
- Savings per tool are the agents' estimates, not measurements.
- The bench ran scripted tasks with no model in the loop, one sample per public page, bx on Windows Chrome and rivals on Linux Chrome.
- The WSL-era sample is small: 564 calls in 13 sessions.
- Vendor numbers are marked as such in the evidence file.
- Untested: agent-device over `ssh -L`, the TS plugin on `tsgo`, WebMCP in today's Chrome.

## How the run went

- Five research agents ran on Opus 5.5 at high effort, not Fable: the `agent-guard` hook denies Fable subagents. The Fable lead read the code, ran its own tests and wrote this.
- There was no sample gate: the agents produced memos for the lead, not output for you.
- A hook stops subagents writing report files, so each returned its findings as text and the lead wrote the evidence file.
- The lead corrected two agent claims: sleep time (167 h fleet-wide was really ~67 h; a regex read `sleep 250ms` as minutes) and the exit-144 cause.
- Scratch left on disk: `W:\junk\bx\eval\` (830 MB: scripts, results, and transcript extracts in `W:\junk\bx\eval\sinks\` at 451 MB and `W:\junk\bx\eval\usage\` at 366 MB). The bench agent's `node_modules` was removed.
