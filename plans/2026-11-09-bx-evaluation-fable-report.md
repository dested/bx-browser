# bx evaluation, Fable crew: the cost is turns, and bx's short answers are wrong in twelve places

- **Date:** 2026-11-09
- **Status:** done (advice only; no bx source changed)
- **Type:** analysis
- **Page:** https://claude.ai/artifact/JYQVa2MifpoxNj7mW8SqgH (local copy `W:\code\bx\plans\artifacts\bx-evaluation-fable.html`)
- **Evidence:** `W:\code\bx\plans\2026-11-09-bx-eval-fable\evidence.md` (lead measurements, corrections, price table)
- **Memos, as delivered:** `W:\code\bx\plans\2026-11-09-bx-eval-fable\memos\field.md`, `W:\code\bx\plans\2026-11-09-bx-eval-fable\memos\usage.md`, `W:\code\bx\plans\2026-11-09-bx-eval-fable\memos\sinks.md`, `W:\code\bx\plans\2026-11-09-bx-eval-fable\memos\bench.md`, `W:\code\bx\plans\2026-11-09-bx-eval-fable\memos\kin.md`
- **Run plan:** `W:\code\bx\plans\2026-11-09-bx-eval-fable.md`
- **Board:** https://board.localhost/t/677
- **First run (Opus crew), compared in section 7:** `W:\code\bx\plans\2026-11-09-bx-evaluation-report.md`

This is the blind re-run you asked for. Five Fable 5.2 agents at high effort redid the evaluation without seeing the Opus run. The lead read the Opus report only after their memos were in.

## The answer

**bx's design is right and its output is the leanest measured: 9 to 64 times fewer tokens than four rivals over twelve pages, in half the calls. That is no longer the thing to optimise.** Every tool call rides a model turn that re-reads a context of about 220k tokens. That turn costs 6 to 7 cents at list price and about 18 seconds, whatever the tool prints. bx's own text is about 112 tokens of it.

Three things follow.

1. **Count turns, not tokens.** One turn costs what about 3,000 tokens of tool output cost. bx should spend output where it saves the next call.
2. **A short answer has to be right, and bx's is wrong or blind in twelve places.** An agent that trusts them reports a fix as verified when it isn't: 79% of `bx console` lines on a test page came from earlier pages, a cancelled `confirm()` prints `✓ clicked`, a 404 gets a green check, and `bx text` returns 7% of an article as if it were the article.
3. **About 6,000 turns and 40 hours of agent wall-clock in four weeks trace to six causes in and around bx.** The largest needs no change to bx: a screenshot can be read in the turn that takes it.

bx is 4.5% of what your agents spend. Reading, searching and listing files through the shell is 35.5%. The bx work buys trust and reach; the money is in the next tool.

| Number | What it is |
| --- | --- |
| 9–64× | bx's first look at twelve pages against Playwright CLI, Playwright MCP, agent-browser and Chrome DevTools MCP at their defaults: 3,655 tokens against 34,272 to 232,861, in 12 calls against 24 |
| $0.061–0.068, 17.8 s | One model turn carrying a bx call since 2026-10-12, at list price. Mean prompt 223k tokens, 99% of them cache reads |
| 112 | Estimated tokens of bx text per call |
| ~3,000 | Tokens of tool output that cost what one turn costs |
| 2,961 | Screenshot turns followed by a turn that only reads the image (2026-10-12 to 11-08) |
| 7,314 of 14,751 | bx turns that hold a fixed `sleep` or `bx wait <ms>` (2026-10-12 to 11-08); at least 10.5 hours slept |
| 8.0% | bx turns with a failed call. The daemon's own failure rate, 0.40%, is diluted by scripted loops |
| 0.14% | Invocations that are `bx agent`, which the skill calls the default |
| 1.14 | Tool calls per turn across all agents; 90% of turns make exactly one |
| 35.5% | Share of all spend that is reading, searching and listing files through the shell (`sed -n`, `cat`, `grep`, `ls`): 29,600 calls a week |

**If you do five things**

1. Fix the twelve wrong answers (section 3).
2. Put `bx` on the WSL PATH, add `bx viewport`, give `open` a ready condition, and teach the same-turn screenshot read (section 2).
3. Stand up the friction miner and `claude plugin eval`, so every later change is measured in turns (sections 4 and 6).
4. Go after code reading in three steps: the TypeScript language-server plugin, then a line in the briefs plus a coach hook, then `cx` for what is left (section 6).
5. Build `look` and `bx check`, so fewer questions need pixels (sections 4 and 6).

## 1. What a turn costs, and what that changes

- **Fleet-wide, 2026-10-01 to 11-08:** 441,512 model turns and 483,468 tool calls in 755 sessions and 131 projects. $30,885 at API list prices: cache reads $17.7k, cache writes $8.9k, output $4.0k. 96% of turns are Opus 5.5 and the average context is 212k tokens, so a turn costs $0.07 whatever it does. Subagents make 77% of the calls.
- **A bx turn:** $0.061 to $0.068 and 17.8 s. bx's text is 0.05% of the prompt that turn re-reads.
- **The exchange rate:** 1,000 tokens of tool output cost about $0.02 over their life in context (written to the cache once, then re-read on about 63 later turns). A turn costs about $0.065. One turn is worth roughly 3,000 tokens of output, before its 18 seconds.
- **Agents make one call per turn.** 90.2% of tool-using turns issue a single tool call. They batch inside it: a Bash call averages 3.8 to 6.2 shell segments, and a bx call 2.83 invocations.

These are list prices. What your subscription is charged for the same turns was not measured. Turn counts and wall-clock don't depend on it.

What this changes in bx's design rules:

| Rule today | Under turn pricing |
| --- | --- |
| Cap every read (800 tokens of elements, 2,000 of text) | Keep the caps: a rival's 130k to 230k-token snapshot of one page would not fit a working context. But every cap must print the total and how to get the rest. A cut with no continuation costs turns (section 3, rows 6 and 7). |
| `open` prints the element list | Keep it. It is why navigate-and-observe is one call for bx and two for every rival. The Opus run proposed dropping it to save tokens; discarded output never reaches the context, and the list costs a quarter of a turn when it does. Add `-q` for chains. |
| Shave latency | Not the lever. The 70 ms trip through `bx.exe` adds up to 49 minutes over 42,277 invocations; the turns carrying them took 70 hours. |
| Keep the skill short | Its 4,551 tokens are loaded once, about one and a half turns' worth. The skill's problem is that agents don't do what it says (section 4, Teaching). |

## 2. Where bx's turns go

Measured over 2026-10-12 to 11-08 (14,751 bx turns). Dollars are left out of this table: the usage agent priced cache reads at twice the list rate (evidence, correction 1).

| # | Cause | Measured | Change |
| --- | --- | --- | --- |
| 1 | A screenshot, then a separate turn to Read it | 2,961 turn pairs, 14.6 hours. Each image is then re-read on about 63 later turns. 553 `js` calls measure rects and overflow by hand. | **Works today:** `bx snap <path>` and a Read of that path in one message. Claude Code ran a Bash call and a Read in the order sent (lead test, one sample). The skill should teach it, and bx should print a path the caller can Read (it prints Windows paths to WSL callers). Then `snap --sheet` for several states in one image and `bx check` for layout answers in text. |
| 2 | Fixed sleeps | 7,314 bx turns hold a shell `sleep` or `bx wait <ms>`; 10.5 hours at least. `open` takes only a URL (`W:\code\bx\src\argv\verbs.ts:333`). `wait --js` is the idiom agents kept (887 uses). | `open` and `reload` take `--until` and `--then`. The skill drops its `bx wait 500` example (`W:\code\bx\skill\SKILL.md:171`). `bx wait <ms>` prints one line naming `wait --js`. |
| 3 | Failed calls | 1,178 bx turns (8.0%); 63% of bx errors are retried. Causes: the agent's own `js` TypeError 228, `target_not_found` 319, wait or click timeout 228, `deadline 10000 ms exceeded` 107, an app hook not defined yet 46, shell quoting 68. | Errors that name the fix: wait for the hook, scope a text target to a container (no way to today, `W:\code\bx\src\argv\usage.ts:37`), name `--deadline` in the deadline message (`W:\code\bx\src\daemon\daemon.ts:191`) and stop capping async `js` at 10 s. |
| 4 | No viewport or device | At least 979 turns. 786 shell calls launch their own Playwright or Puppeteer (724 set a viewport, 222 emulate touch), 193 run `--help \| grep viewport`, 149 wrap the app in an iframe at a width. One agent edited the app to do it. | `bx viewport 390x844 [--dpr 3] [--touch]`. bx is fixed at 1280×800 (`W:\code\bx\src\daemon\session.ts:850`). Your own artifact rule needs a 390 px screenshot and bx can't take one. |
| 5 | `--help` reads looking for things that don't exist | 579 turns. 34 guessed verbs: `goto`, `screenshot`, `shot`, `eval`, `type`, `close`, `viewport`, `resize`. | Accept the guesses as aliases. An unknown verb answers with the nearest real one and its usage line. `bx help <topic>`. |
| 6 | `bx: command not found` in WSL | 137 calls in 43 sessions since 2026-10-14; 341 turns. Only `bx.exe` is on the PATH. | A `bx` on the WSL PATH that posts straight to the daemon: 1.6 ms against 75.8 ms through `bx.exe` (lead test), Linux paths in and out, interop only to cold-start the Windows daemon. |

Together: about 6,000 turns, 30 hours of turn time and 10.5 hours of sleep. The causes overlap and failures won't reach zero, so read it as a ceiling.

**Not waste:** batching. Agents already chain 2.83 invocations per Bash call, so `--then` (81 uses) and `bx do` (198) have little left to save. **WSL was the main environment from about 2026-10-21**, not 11-04, so row 6 has been costing turns for three weeks.

## 3. Where bx's output is wrong

Every row was reproduced. Rows 1, 2 and 4 to 10 are the bench agent's probes (`W:\junk\bx\eval2\bench\data\`), row 3 the lead's, row 11 from the daemon logs, row 12 from the code.

| # | Defect | Evidence | Change |
| --- | --- | --- | --- |
| 1 | `bx console` and `bx net --failed` are not scoped to the page being checked | On a page with six planted problems, 22 of 28 console lines and 8 of 10 failed requests belonged to pages visited earlier, one of them GitHub's. Both Playwright tools and Chrome DevTools MCP scope to the navigation. | Default to "since the last navigation"; keep `--all`; print a marker line at each navigation. This changes what `console` and `net` print (decision 1). |
| 2 | Console lines carry no source, and `net` can contradict them | `[error] Failed to load resource: … 404` names no URL; on a fresh daemon it was the favicon and `net --failed` said `(none)`. A request to `127.0.0.1:1` printed as a bare path. | Print the URL on the line. Keep the origin when only the port differs. |
| 3 | A native `confirm()` is cancelled and the click reports success | `✓ clicked "Delete project"`, exit 0, and the page shows `kept`. `prompt()` returns null, `alert()` vanishes. `bx help` has no dialog verb. | Report every dialog in the action result (`dialog confirm "Delete the project?" → dismissed`). `--accept` on the action; `bx dialog accept\|dismiss` as a standing policy. |
| 4 | An open dialog's words are invisible | bx says `dialog opened` and lists `Cancel` and `Delete`. Neither `els` nor `text` shows "Delete Alpha? This permanently deletes the project and its files". `text` prints the page behind it. | Print the dialog's text with `dialog opened`. `text` reads the top-layer dialog first. |
| 5 | `bx open` prints a green check on HTTP 404 | `✓ (untitled) — …/nope.html`, exit 0. | Print the status; warn and exit non-zero at 400 and above. |
| 6 | `bx text` stops at 8,000 characters with no size and no way to continue | Wikipedia's article is 111,747 characters; bx returned 8,014 (3 of 40 probes found). `js` is capped at 4,000, so no bx call returns the rest. Cap: `W:\code\bx\src\protocol.ts:112`. | Print `8,000 of 111,747`. `--from <offset>` and `--out <file>`. Main content before page chrome. |
| 7 | `els --all` does not list all | Hacker News: 226 elements, 107 shown, and the hint that sent the agent to `--all` now says `--filter`. No paging. | `--page <n>`, `els --in <target>`, and a hint that is true. |
| 8 | Repeated controls have no context | Four rows print `button "Delete"` four times; the `ambiguous` error offers the same four. | Add the row or section: `button "Delete" · row "Alpha"`. |
| 9 | A `<select>` shows neither its options nor its value | `combobox "Country"` before and after `✓ selected "Canada"`. | Print the value; list options on request. |
| 10 | The new-tab number in the delta is not the number `bx tab` takes | `new tab 2 (now active)`, then `bx tab 2` answers `no tab at index 2`. The delta prints a page id (`W:\code\bx\src\argv\format.ts:28`). | One numbering. |
| 11 | `deadline 10000 ms exceeded` on calls that were not slow to fail | 107 since 10-12: `js` 52, navigation 25, click 10, and 8 "during measure" on `snap`. | Reproduce the `snap` case; see section 2, row 3. |
| 12 | `bx agent` prices cache reads at twice the list rate | `CACHE_READ_RATE = 0.1` in `W:\code\bx\src\agent\pricing.ts`, checked 2026-10-12. Opus 5.5 and Sonnet 5.5 bill 0.05×. The `est=$` line and the budget cap both overstate. | Per-model cache-read rates and a dated check. |

Smaller: a stale title in the delta after a client-side navigation; a refused connection reported as `internal`, exit 3, with raw ANSI codes; `console` and `net` keep the newest 30 with no line saying older entries were dropped (`W:\code\bx\src\daemon\observe.ts:303`).

The Opus run found four more that this crew did not meet and nobody re-tested: headed screenshots saved at device pixels (`W:\code\bx\src\daemon\session.ts:1684`), the skill's Opus "12/12" claim against 0/12 in the results file, a 10 s interop stall, and exit code 144 on Windows.

**What bx gets right that rivals get wrong:** it is the only tool that says what an action changed. agent-browser answers `✓ Done` to everything, including a click that navigated. Playwright MCP's click and eval sit on a fixed 500 ms settle; bx's adaptive settle took 144 ms.

## 4. What to change in bx, in order

**First, trust:** section 3. A verifier that reports other pages' errors and cancelled actions as success costs more than any token it saves.

**Second, turns:** section 2.

**Third, reach.** Ranked by measured demand.

| # | Change | Evidence | Risk or limit |
| --- | --- | --- | --- |
| 1 | **Attach to your signed-in Chrome** through Chrome's own remote-debugging toggle (Chrome 144+, an Allow prompt) | Shipped this year by Chrome DevTools MCP, Playwright CLI, agent-browser and browser-use. The resolver is already in bx's playwright-core (`W:\code\bx\node_modules\playwright-core\lib\coreBundle.js:42696`). It replaces the playwright-crx plan (`W:\code\bx\decisions.md:305`). Two recent sessions fell back to claude-in-chrome for 547 calls and 321 inline screenshots. | It reads every tab and cookie. Needs an origin allowlist, fenced page text, and self-heal and `tab close --all` switched off. The prompt on Windows was not tested. Decision 3. |
| 2 | **Sessions and checkpoints**: `--session <name>` is an isolated context in one shared browser; `bx state save\|load <name>` restores a login | A context costs 54 MB against 335 MB for a profile, and opens in 94 ms. A saved login restored in 224 ms (lead tests). 259 profile names for 388 contexts; 75% of daemon starts are headed. | Two users in one flow becomes possible. Device emulation (DPR, touch) is per context, so this and `viewport` share plumbing. |
| 3 | **One app contract**: `window.__app` with `ready`, `state()`, `act()`; `bx state`, `bx act`, and `open` waits on `ready` by default | 42% of 11,464 `js` calls read or drive an app hook the project invented. The working loop is: set state through the hook, sleep, read state or screenshot, repeat. | Lands in sal-starter and the game template. Decision 5. |
| 4 | **Script mode**: `bx run -` takes inline TypeScript on the flow API, and steps return data | 87% of daemon operations come from scripted loops. 975 scratch scripts drive bx and 1,431 calls go through sourced shell helpers. Public numbers agree: step-at-a-time CLIs took 40 to 50 calls where a scripted run took 14 to 17. The flow API returns void today (`W:\code\bx\src\flows\api.ts:187`). | None found. |
| 5 | **`bx src <target>`**: from an element to its component and file line | A vendor benchmark on 331 tasks: 20.7 s and 96% against 45.1 s and 86%. It attacks code reading from the UI side. | React dev builds only. Vendor number. |
| 6 | **`bx clock`**: step a game's time deterministically, plus `snap --strip` | Playwright's clock ran 5,000 ms of game time in 1,290 ms and repeated exactly (lead test). Agents probe sims with sleeps and hit the hook before it exists. | GPU rendering stays on Windows: 1.3 ms a frame there against 28 to 43 ms in software on Linux. |
| 7 | **Missing verbs**, in the order agents reach for them: `upload`, `route` (mock an error, an empty list, a slow reply), `hover`, `storage` | Field survey: every rival has them. Own-Playwright scripts are bx being bypassed in 51 projects. | None found. |
| 8 | **`bx check`**: overflow, clipped text, overlap, tap targets, axe-core, and your house rules as text | 553 `js` calls measure layout by hand. axe-core finds about 57% of accessibility issues. impeccable ships 62 deterministic rules, including an eyebrow chip above a heading and numbered section labels. | impeccable on a signed-in page was not tested. |
| 9 | **Run where Chrome isn't**: fall back to Playwright's Chromium | A two-line change passed bx's smoke suite on Linux, 21 of 21 (lead test). Flows can then run in CI on the mini. | No GPU there. |

**Teaching**

- **Rewrite the skill around what agents do.** It calls `bx agent` the default; agents used it for 0.14% of invocations. 48% of the skill is `bx agent`, canvas, games and recording. Lead with: open with a ready condition, act, read state, look only when the question is visual. Move the rest to `bx help <topic>`.
- **Put the advice in the output.** The skill has not moved behaviour: `--until` 237 uses against 7,314 sleep turns, `expect` 122, `els --diff` 10. One line at the moment of misuse, once per session, will be read.
- **Measure with `claude plugin eval`** (Claude Code 2.1.269+): cases × runs against a no-plugin baseline, with graders and a cost column. The fixture benchmark is saturated, and the bench agent's harness (`W:\junk\bx\eval2\bench\run.mjs`) belongs in the repo as a size gate.

## 5. Ideas from outside the brief

1. **Verification that costs no turn.** A PostToolUse hook on Edit and Write asks the bx daemon for console errors and failed requests that are new since the edit, and adds them beside the tool result. Nothing new, nothing printed. The mechanism exists (`additionalContext`, capped at 10,000 characters). It needs row 1 of section 3 first. Designed, not built.
2. **A coach hook.** One rule file: a command pattern and a one-line tip, shown once per session per rule, with a counter. `sleep` beside bx → `--until`. `sleep 100; cat <task>.output` → Monitor (615 Monitor calls against 10,013 sleeps). `sed -n` on a `.ts` file after `grep` → the language server. Eight single-read turns in a row → several Reads in one message. The counters tell the miner whether a tip changed anything.
3. **Bookkeeping from hooks, not turns.** `sal card` is 575 calls a week and each spends a full turn ($46 a week at list). The card can be written by a hook from the transcript. `board` fails 14.1% of calls (133 JSON parse errors, 107 "not reachable") and 62% of those are retried.
4. **One image, every viewport.** `bx snap --sheet --at 1280,390`: the desktop and phone check your artifact rule asks for, in one Read.
5. **bx pre-runs the QA flows.** Each `qa` flow is machine-checked before you click through it. No data; the same idea as the Opus run.

## 6. What to build besides bx

Ranked by the sink each addresses. Weekly figures are the 39-day total divided by 5.57; savings are arithmetic at list price, not tested.

| # | Sink, per week | Verdict |
| --- | --- | --- |
| 1 | **Reading code through the shell**: 29,600 calls, $1,970 (35.5% of all spend). 24,004 grep-then-read pairs; 35% of file reads return to a file already read in that thread; agents pass over Read and Grep 13 to 1. | Three steps, each measured before the next. **(a) Adopt** Claude Code's LSP tool with the TypeScript language-server plugin. It isn't installed, and bx is on TypeScript 7 while the server's README installs 6: untested. **(b)** One line in the global instructions and crew briefs (whole files through Read, several per message) plus the coach hook. **(c) Build `cx`** for what is left: `cx outline`, `cx read a.ts:40-140 b.ts#fn` with several targets, and "unchanged since your last read". Only 14% of searches are a bare identifier, so a symbol lookup alone won't carry it. Estimated $240 to $310 and 4,300 to 5,300 turns a week. |
| 2 | **Looking at pixels**: 8,660 image Reads; 22,315 turns that read exactly one image; 1,460 hand-built contact sheets and 931 crops in 39 days. | **Build `look`**: `sheet`, `crop`, `diff` (changed regions as text plus one crop), `probe` (numbers, no image), `frames <video>`. Standalone, with bx's `snap --sheet` on top. |
| 3 | **Nobody is measuring.** Both runs found everything by mining transcripts. | **Build the friction miner**: a weekly per-tool, per-verb report of calls, failures, retries and turns. The prototypes are `W:\junk\bx\eval2\sinks\` (every transcript into SQLite in about two minutes) and `W:\junk\bx\eval2\usage\`. It needs no telemetry switch. |
| 4 | **Phone verification**: Expo apps are verified in a browser 9 to 1 (5,386 bx calls against 686 native-side). One session built its own `./hc ui` and `./hc tap --label`. | **Adopt agent-device** on the mini (Callstack, MIT, TypeScript): bx's pattern for simulators. Its docs suggest ngrok or cloudflared, which your rules forbid; binding to the LAN is the documented alternative. Not tested from WSL. |
| 5 | **Game verification**: three.js projects read 21,746 images in 39 days. Real-device sharpness, which your rules ask for, got 103 calls. | **Build it into bx** (section 4, rows 3 and 6) plus state as text from the game. |
| 6 | **Dev-server lifecycle**: 790 calls; `ps`, `kill` and `lsof` fail 9.2% of the time. | **Build `dev`**: `up` (idempotent, waits for ready), `logs --since`, `down` (only what it started). No more orphaned servers. |
| 7 | **API probes**: 370 scratch tRPC or HTTP scripts, each redoing sign-in. | **A `trpc` script in sal-starter**: call any procedure as a signed-in user, budgeted JSON out. |
| 8 | **Edits by script**: 4,320 python heredocs and 2,600 `sed -i` against 2,210 Edit calls; a read-back follows 34 to 40% of them. | **No tool.** 399 of 533 Edit errors were the read-gate, which is already off inside the working directory in this harness, and several Edit calls fit in one message. One line in the instructions; re-measure. |
| 9 | **Waiting by `sleep` outside bx**: 1,800 calls holding 30 wall-hours. | **No tool.** Background tasks and Monitor exist. A coach rule. |
| 10 | **Postgres probes**: 2,247 in 39 days. | **Wrap `psql`** in a budgeted read-only `db`. Later. |

Adopt as they are: Vitest's agent reporter, and background Bash with Monitor for long processes.

**What not to do**

- **Don't adopt rtk.** JetBrains measured 425 trials: median cost up 7.6% at low effort and 0.1% at high. Quesma measured 1,740 attempts: the bill down about 5%, pass rate 84% to 83%.
- **Don't move bx to MCP**, don't replace it with agent-browser or Playwright CLI, don't build a mobile twin, and don't continue the playwright-crx bridge.
- **Don't trim bx's output further**, and don't add diffing (`els --diff`: 10 uses).
- **Don't invest in `bx agent`** until an eval can show the result.

## 7. Where the two runs differ

**Same answer, measured independently**

| Finding | Opus crew | Fable crew |
| --- | --- | --- |
| bx's first look, 12 pages | 3,595 tokens; rivals 9–60× more | 3,655 tokens; rivals 9–64× more |
| `js` share of invocations | 28% | 28.2% |
| `bx agent` share | 0.25% | 0.14% |
| bx calls carrying a shell `sleep` | 36% | 37% (5,420 of 14,763) |
| A `js` call from WSL, direct against through `bx.exe` | 1.9 ms / 73.4 ms | 1.6 ms / 75.8 ms |
| Screenshots against bx's text | about 5× the tokens | about 4× the carry cost |
| `board` failure rate | 14.3% | 14.1% |

Both also found: the cancelled `confirm()`, unscoped `console` and `net`, no viewport, no row context or values in `els`, attach through Chrome's own toggle, an app contract, `bx src`, script mode, a text-returning layout check, the skill rewrite, the TypeScript plugin, agent-device, `look`, `cx`, a friction report, and the same list of things not to do.

**Where the Fable crew disagrees**

| Topic | Opus run | Fable run |
| --- | --- | --- |
| The unit | Tokens: "bx's text is 1% of tool-result tokens; code reading is 74%" | Turns and dollars: a turn costs the same whatever it reads, so code reading is 35.5% of spend and the fix is fewer turns, not smaller reads |
| `open`'s element list | Drop it by default (its decision 1) | Keep it; it is bx's one-call advantage |
| bx's failure rate | 0.41% | 8.0% of bx turns; the 0.41% counts scripted loops |
| When WSL became the main caller | 2026-11-04 | About 2026-10-21 |
| `cx` | Trial it, fourth in the list | The largest sink, but only after two steps that need no new tool |
| `snap --ask` (a small model answers) | Yes, for checks | Not yet: a same-turn read and `bx check` remove the turn without a model call |
| rtk | 0.5% saving in one replay | Costs more in one study, saves 5% in another |

**Only in the Fable run:** the turn price and the 3,000-token exchange rate; six of the twelve defects in section 3 (rows 4, 5, 7, 10, 11 and 12) and the measured size of the shared ones (79% stale console lines, 7% of an article); `bx: command not found` counted; the same-turn screenshot read; sessions and checkpoints with measured costs; bx running natively on Linux; `claude plugin eval` as the measure; `dev`, `trpc` and the hook ideas; the stale price table in `pricing.ts`.

**Only in the Opus run:** the four defects listed under section 3; `js --out` and `--frame` for iframes (793 calls reach through `contentWindow`); tRPC calls in the action delta; `bx.json` per repo; a repo card; pinning effort per rung in `bx agent`; one registry for verbs (a verb is defined in about ten files). None of these is contradicted here, and the registry still comes before sections 2 to 4 add verbs.

**The crews themselves** (subagent transcripts, list prices; `W:\junk\bx\eval2\lead\scripts\crew.py`)

| | Opus 5.5 crew | Fable 5.2 crew |
| --- | --- | --- |
| Turns | 305 | 209 |
| Tool calls, and per turn | 414, 1.36 | 376, 1.80 |
| Output tokens | 350k | 421k |
| List price | $21.08 | $36.66 |
| Longest agent | 20 min | 32 min |

- The Fable crew cost 1.7× as much in 31% fewer turns, and batched more calls per turn than the fleet does (1.14).
- It probed harder: the bench agent ran each defect to a verbatim reproduction, and the usage and sinks agents priced their findings.
- It also made the run's one material error: the usage agent took its prices from bx's stale table, which the lead caught by checking the published one.
- The Opus crew read the source more closely: the device-pixel screenshot scale and the skill's false benchmark claim are code-reading finds.

## 8. Decisions I need from you

The Opus run's seven are still open. This table replaces them.

| # | Decision | My pick |
| --- | --- | --- |
| 1 | `bx console` and `bx net` default to the current page, and `open` exits non-zero on a 4xx or 5xx. Both change what existing scripts see. | Yes to both, with `--all` for the old `console` and `net` behaviour |
| 2 | `open` keeps printing the element list (Fable) or stops (Opus) | Keep it, add `-q` |
| 3 | Attach to your real Chrome | Yes, opt-in per run, with an origin allowlist |
| 4 | Stop teaching `bx agent` as the default | Yes; keep it for third-party sites and long chores with a checkable end |
| 5 | `window.__app` as the contract in sal-starter and the game template | Yes; sal-starter and one game first |
| 6 | Code reading: install the TypeScript plugin and add the brief line and coach hook now, and build `cx` only for what the miner still shows afterwards | Yes. This touches your global Claude setup |
| 7 | Install agent-device on the mini | Yes |
| 8 | Order | Section 3, then section 2 with the verb registry first, then the miner and `claude plugin eval`, then section 4's table from the top |

I can size any of these in agent-hours with `/scope`.

## 9. What this doesn't prove

- **No model was in the loop for the bench.** Token counts are what each call returns under a scripted sequence, not what an agent would bill. One run per public page.
- **Tokens are characters / 4** (OpenAI's o200k_base as a second column in the bench). No Claude tokenizer was run.
- **Dollars are API list prices**, read 2026-11-09. A subscription may be charged differently.
- **Savings are arithmetic on measured counts**, not tested. Whether a tip, a skill line or a new verb changes what agents do is the open question behind every row, which is why the miner and the eval come early.
- **The same-turn screenshot read is one sample** in one session.
- **Latency is not like for like:** bx ran through WSL interop on Windows Chrome 157, the rivals on Linux Chromium 158.
- **Untested:** the TypeScript plugin on TypeScript 7, agent-device from WSL, Chrome's attach prompt on Windows, impeccable on a signed-in page, the push-verification hook.
- **The blind rule held as far as it can be checked:** no agent tool call named a first-run file (evidence, "The blind rule").

## 10. How the run went

- Five agents on Fable 5.2 at high effort, started together after the plan and briefs were committed (`6b87b2c`). All five memos arrived within 45 minutes and every agent is stopped.
- There was no sample gate, as in the first run: the agents wrote memos for the lead, not output for you.
- A hook stops subagents writing report files, so each sent its memo in parts and the lead saved them verbatim.
- The lead ran its own tests (Linux-native bx, call paths, WebGL, context cost, storage state, the mocked clock, native dialogs, call ordering) and re-priced the usage memo.
- Scratch left on disk: `W:\junk\bx\eval2\` (about 1.5 GB after clean-up). `W:\junk\bx\eval2\sinks\sinks.db` (982 MB) holds command text from your transcripts; delete it once you've read this. The bench's raw outputs named `T5-httpbin-*` under `W:\junk\bx\eval2\bench\out-main\` contain this machine's public IP.
- Nothing was pushed. No bx source changed.
