# bx evaluation: blind re-run with a Fable crew

- **Date:** 2026-11-09
- **Status:** active
- **Type:** plan (bosun research run)
- **What:** a second, independent evaluation of bx by five Fable 5.2 agents that have not seen the first run's report; the lead compares the two afterwards

Status: done (2026-11-09). Lead: Fable 5.2. Agents: field, usage, sinks, bench, kin (all `fable-high`). Board: #677 (first run: #675)

Sal, 2026-11-09 (verbatim, abridged only by cutting):
- "I need you to evaluate this framework, see how to make improvements, what else you would do to it to make it better. Think outside the box. What other tools like this could we build?"
- "use /bosun with fable 5.2 agents and do deep research and ultrathink and give me read advice and how to make it better/more efficient"

Fable: "use /bosun with fable 5.2 agents" (Sal, 2026-11-09, this session). Covers the five research agents of this run. Effort: "fable-high for all" (Sal's answer in the question dialog, 18:50 MST). Recorded in the session override (`allowFable`).

Sal's other answers in the same dialog (18:50 MST):
- Shape: **"Blind re-run"**: Fable agents redo the whole evaluation without reading the first run's report; the lead diffs the two.
- Deliverable: **"Page + report"**: a one-minute artifact page with a local copy in `plans/artifacts/`, linking to the full markdown report.

The approved sample: none needed. Sal chose a re-run of a pipeline whose output he already has (five research memos to the lead, one report from the lead). Agents produce memos for the lead, not output for Sal.

## Shape

| Phase | Who | What | Ends when |
| --- | --- | --- | --- |
| 0 | Lead | Plan file, briefs, scratch folders, override | This file written |
| 1 | field, usage, sinks, bench, kin | One findings memo each, sent to the lead in parts | Each memo received and spot-checked |
| 1 | Lead | Own read of the source; hands-on tests with profile `eval2-lead-1` | Notes ready for the report |
| 2 | Lead | Synthesis from the Fable memos: report, then the comparison with the first run, then the page | Report and page delivered to Sal |

Cap: 5 agents + board-scribe. Time cap: every agent sends its memo by **20:20 MST** with whatever it has; anything unfinished goes in its "Not measured" section. Checkpoint for Sal: the page and the report. This run changes no bx source.

Stop plan: TaskStop each agent by name; then stop its daemons (`bx.exe --profile <its profile> stop` for each `eval2-<name>-*` profile) and any server or browser pid listed in its memo's "Background jobs" part. Scratch stays in `/w/junk/bx/eval2/<agent>/`.

## Ownership

| Path | Owner |
| --- | --- |
| `/w/junk/bx/eval2/field/` | field |
| `/w/junk/bx/eval2/usage/` | usage |
| `/w/junk/bx/eval2/sinks/` | sinks |
| `/w/junk/bx/eval2/bench/`, local port 7392 | bench |
| `/w/junk/bx/eval2/kin/` | kin |
| This file, the report, the page, the cliffnotes kit, `/w/junk/bx/eval2/lead/`, everything else | Lead |

Agents own nothing inside the repo. A file nobody owns: read-only.

## Rules for every agent

- Re-read your section and Standing answers before each item and before asking.
- **This is a blind re-run.** An earlier evaluation of bx ran today. You must reach your findings without it. Never open, list, grep or cat any of these:
  - `/w/code/bx/plans/2026-11-09-bx-eval.md`, `/w/code/bx/plans/2026-11-09-bx-evaluation-report.md`, the folder `/w/code/bx/plans/2026-11-09-bx-eval/`, and anything under `/w/code/bx/plans/artifacts/`;
  - `/w/junk/bx/eval/` (the earlier run's scratch: scripts, extracts, results);
  - lines 1–11 of `/w/code/bx/updates.md` (read it from line 12: `tail -n +12`);
  - any transcript file under `/home/dested/.claude/projects/-w-code-bx/` modified on 2026-11-09;
  - board task #675.
  If you see any of it by accident, stop reading and say so in your memo. In this file, read "Rules for every agent", "Context every agent needs", your own section and "Standing answers".
- **Data cut-off: 2026-11-08.** Drop every transcript event and every bx log line stamped 2026-11-09T00:00Z or later, and every bx profile or log named `eval-*` or `eval2-*`. Today's activity is the evaluation itself, not usage.
- **Read-only everywhere except your scratch folder.** No edits to bx source, tests, skill or kit. No edits in any other repo. No git writes at all.
- Scratch (scripts, downloads, intermediate data) goes in `/w/junk/bx/eval2/<your name>/`. Not `/tmp` (it is RAM), not `~`. Delete multi-GB intermediates when done; keep scripts and small result files.
- **No remote machines**: no ssh, no `lim`, no cloud CLIs. No `sudo`. No global installs; npm/bun downloads go into your scratch.
- **No agents of your own**, reviewers included. No model calls (`claude -p`, API keys, `bx agent`).
- **bx hygiene.** In this WSL distro `bx` is `bx.exe` (a Windows front door; the daemon and Chrome run on Windows). Use only profiles named `eval2-<your name>-*`, always `--headless`. Never `bx.exe stop --all`, never touch the `default` profile or a daemon you didn't start, never run chrome.exe directly, never open a visible window on Windows. Stop your daemons when done and leave the profiles for `bx gc`.
- **Privacy.** Transcripts and logs are Sal's private data across ~80 projects. Aggregate; quote only short command or output snippets needed to show a pattern; never copy a secret, token, key, password or customer data into your memo (mask it: `sk-…`). Web searches and fetches must not contain Sal's name, email, project names or private repo names.
- **Evidence standard.** Every claim carries a number you measured, a file path with line, or a URL with the date you read it. Label estimates as estimates. Keep "measured" and "inferred" apart. Say what you did not measure and why. Your knowledge of this field may be months stale: search or measure before asserting.
- **Units.** Where the data allows, count in what Sal actually pays and waits for: model turns, billed tokens (transcript assistant events carry `message.usage` with input, cache-read, cache-write and output tokens, plus `message.model`), dollars and wall time. Estimated tokens (chars/4) are a fallback; say which one a number is.
- **Never estimate engineering time** (no hours, days, weeks, "quick win", "big lift"). Rank by measured impact, risk and what breaks.
- Stay inside Sal's stack when proposing things: TypeScript, Bun/Node, React, tRPC, Postgres/Prisma, Expo; C#/.NET only for Windows-native pieces. Measuring a rival written in something else is fine; proposing a port to it is not.
- Paths Sal might click are written in Windows form in the memo: `/w/code/bx/x.ts:42` → `W:\code\bx\x.ts:42`, `/w/junk/...` → `W:\junk\...`, `/mnt/c/Users/dested/...` → `C:\Users\dested\...`.
- **Delivery** (Standing answers 1 and 2): your memo is a series of SendMessage calls to `main`, not a file.
- Work through ordinary obstacles (errors, timeouts, a failing tool). Stop only for a real blocker or a decision that is the lead's; ask with a recommendation.

## Context every agent needs (bx in 10 lines)

- bx = browser automation for coding agents. A per-profile daemon (Node + playwright-core, real Chrome, persistent profile) and a CLI; output is token-budgeted at the source (`els` ≤ 100 elements / 3,200 chars, `text` ≤ 8,000, `js` ≤ 4,000, console/net ≤ 30 entries, screenshots downscaled to 1,024 px).
- Read `W:\code\bx\cliffnotes.md` (map + gotchas), `W:\code\bx\skill\SKILL.md` (what agents are taught), `W:\code\bx\src\argv\usage.ts` (every verb), and skim `W:\code\bx\decisions.md`.
- A 41-item audit and a speed study were implemented on **2026-10-12** (`W:\code\bx\plans\2026-10-12-audit-implementation.md`, `W:\code\bx\plans\2026-10-12-speed-research.md`): identity refs, ranked target resolution with `ambiguous`, action deltas, `--then` / `--until`, adaptive settle, per-command deadlines, batch (`bx do`, `bx -`), CDP-screencast recording, the NativeAOT `bx.exe` front door (~25 ms per call on Windows), `bx doctor` / `bx gc`. **Do not re-propose what those documents already shipped or measured and rejected.** Usage before 2026-10-12 describes the old tool; split on that date.
- Sal moved every repo and session into WSL on **2026-11-04**. `bx` is not on the WSL PATH; only `bx.exe` is (`/home/dested/.local/bin/bx.exe` → `/w/code/bx/dist/bx.exe`), ~70 ms per call through interop.
- bx state lives on Windows: `/mnt/c/Users/dested/.bx/` (`logs/` 773 files; `agent-log.jsonl`; `agent-runs/`; `profiles/` 326; `run/`; `snaps/`).
- Sal's standing rules that shape any recommendation: one fixed stack (above); tRPC everywhere; three.js games and Expo apps alongside web apps; every session runs in WSL; agents (Opus and Sonnet crews, sometimes Fable) do most of the typing, so the reader of bx's output is a model.

## field: fable-high, web research on the browser-agent field

**Sal's pick.** "use /bosun with fable 5.2 agents" (2026-11-09)

**Goal.** The lead can tell Sal, with sources, what browser automation for coding agents looks like in November 2026: where bx is ahead, level and behind; which ideas others have proven that bx lacks; and whether anything should be adopted or wrapped instead of built.

**Read first.** The context block and its files.

**Territory.** The tools an agent could use instead of bx today, and what each shipped in the last 6–9 months. At least: Playwright MCP and Microsoft's Playwright CLI for agents, Vercel `agent-browser`, Chrome DevTools MCP, browser-use, Stagehand / Browserbase, Skyvern, Claude in Chrome and Anthropic's browser and computer-use tools, OpenAI's and Google's browser agents, Amazon Nova Act, Magnitude, and anything newer you find. Axes worth comparing: how the page is shown to the model, how elements are targeted, replay and determinism, which model drives, how the tool reaches a signed-in browser, emulation, files and dialogs, debugging artifacts, concurrency, how the tool is exposed to the agent (MCP, CLI, code execution), what sites themselves can expose to agents, mapping a rendered element back to source code, licence and health. Add axes you find matter.

**Decisions already made.** None about the conclusions: they are yours to reach. Research only: install and run nothing (bench measures).

**Owns.** `/w/junk/bx/eval2/field/` (saved sources, notes, small data).

**Done when.** The memo has: a comparison table (tool × axes); a ranked list of at most 12 ideas for bx, each with its evidence (numbers, benchmarks, a credible write-up; "no evidence it helps" is a valid entry) and a one-line mapping onto bx's daemon + CLI + skill; a table of public numbers on tokens, cost or success per task with source, date and how far to trust each; a list of ideas you checked and rejected, with why; a blunt verdict. Every row has a URL and the date read.

**Don't.** Recommend leaving the stack. Rest a claim on memory alone.

## usage: fable-high, bx's own telemetry

**Sal's pick.** "use /bosun with fable 5.2 agents" (2026-11-09)

**Goal.** The lead can rank fixes to bx and its skill by measured volume rather than taste: how agents actually use bx, and where calls, turns, tokens, dollars and wall time are wasted.

**Read first.** The context block and its files. Confirm each data format on one real file before writing a parser.

**Data (computed by the lead).**
- Daemon logs: `/mnt/c/Users/dested/.bx/logs/*.log` (one per profile, rotated `.1.log`). Lines look like `[2026-11-08T22:04:48.806Z] wait ok 1814ms tab=1 settle=0ms` and `<verb> failed: <code> <message> (172ms tab=3)`; older lines have fewer fields.
- Delegated runs: `/mnt/c/Users/dested/.bx/agent-log.jsonl` and `/mnt/c/Users/dested/.bx/agent-runs/`.
- Claude Code transcripts (JSONL, one event per line, some lines are megabytes: stream them): `/home/dested/.claude/projects/` (86 project folders, 4,017 files, 50 GB) and `/mnt/c/Users/dested/.claude/projects/` (280 project folders, slow 9p mount). Subagent transcripts sit under `<session>/subagents/`. The two trees overlap after the 2026-11-04 move: dedupe by session id and `tool_use_id`. Events carry `timestamp`, `sessionId`, `cwd`; assistant events carry `message.content[]` with `tool_use` items (`name: "Bash"`, `input.command`), `message.usage` and `message.model`; user events carry the matching `tool_result` (`tool_use_id`, `content`, `is_error`). A bx call is a Bash command that runs `bx`, `bx.exe` or `bun …/bx/src/cli.ts` (also inside `&&` chains, loops and heredocs). Prefilter with `rg -l` before parsing.
- Flow files: `find /w/code -maxdepth 4 -name '*.flow.ts' -not -path '*/node_modules/*'`.

**What the memo must answer.** Split every table at 2026-10-12 (old tool against current) and, where it matters, at 2026-11-04 (Windows against WSL).
- Volume, verb mix, latency, failures (and whether each top failure is agent misuse, a tool defect, or the page's truth).
- What bx costs: output per call and per session, turns spent, and anything bx triggers downstream that costs more than bx itself.
- What agents do around bx rather than through it, and which of bx's features they use and ignore, set against what `SKILL.md` teaches.
- The sequences agents really run, and the sessions where bx use went worst (three to five short case studies: what the agent wanted, why it struggled, what would have prevented it).

**Owns.** `/w/junk/bx/eval2/usage/`.

**Done when.** The memo opens with a ranked waste table: pattern, count, what it costs (calls, turns, tokens, dollars, seconds: whichever you measured), the fix, and whether the fix is a tool change or a skill change. Every number names the script that produced it. Coverage (files parsed, sessions, date range) is stated. If the full corpus can't be parsed inside the time cap, parse all sessions since 2026-10-12 first, then widen.

**Don't.** Run bx against live sites. Paste transcript content beyond short sanitized snippets.

## sinks: fable-high, where agents burn effort outside bx

**Sal's pick.** "use /bosun with fable 5.2 agents" (2026-11-09)

**Goal.** The lead can tell Sal which bx-like tool (a daemon or CLI with budgeted output and a teaching skill) would pay for itself next, from where his agents actually spend turns, tokens, dollars and wall time across every project, outside bx.

**Read first.** The context block (bx is the pattern to generalize). The transcript format notes in the `usage` brief; verify them on a real file.

**Data.** The same two transcript trees. Scope: events stamped 2026-10-01 through 2026-11-08 (filter by the event timestamp, not file mtime; WSL mtimes were reset by the move). Dedupe sessions across the trees. If volume forces sampling, stratify by project and state the fraction.

**Sal's existing tools (do not re-propose these; do say where one of them is the sink):** `bx` (browser), `lim` (Limrun cloud iOS simulators), `taste` (persona runs on a simulator), `cel` (celworld 3D assets), `board` / `qa` (kanban, QA flows), `sal` (reminders, status cards), `keys` (API-key vault), `cliffnotes` (doc kit), `jig` (app framework CLI), Drydock (deploys; tRPC at `http://localhost:4400/trpc`), `destedtui` / `review` (TUI, code review, bx monitor), handback (walkthrough MCP), `scope` (agent-hours), `commit-paths.sh`, `memtop` / `tmpprune`, `winpath` / `winopen`, `ssh mini` / `ssh mac` (iOS and Android builds, `onscreen`, `signing`), `wslc` (containers), `powershell.exe` interop.

**What the memo must answer.**
- Where the effort goes: every tool call classified (Bash by command family, the other tools by name), with volume, cost, result size, error and retry rates.
- Which of those are sinks, and by what mechanism the effort is wasted.
- What agents build by hand over and over (one-off scripts and the like): each recurring cluster is a tool or a verb waiting to exist.
- How agents verify Expo apps and three.js games today, reported separately.
- For the top sinks: short sanitized excerpts that show the pattern, the weekly volume you measured, what a purpose-built tool would change, a labelled estimate of what it would save, and which existing tool is closest and why it doesn't already cover it.

**Owns.** `/w/junk/bx/eval2/sinks/`.

**Done when.** The memo opens with a ranked opportunity table: sink, measured weekly volume, waste mechanism, the tool idea in one line, estimated saving (labelled), closest existing tool. Every number names its script. Coverage (sessions parsed / total, date range) is stated.

**Don't.** Open the repos themselves to hunt for tools (transcripts only, plus `--help` of a CLI on PATH when you need to know what it already does). Propose anything outside the stack.

## bench: fable-high, measured head-to-head

**Sal's pick.** "use /bosun with fable 5.2 agents" (2026-11-09)

**Goal.** The lead can show Sal, with outputs side by side, what an agent has to read, how many calls it has to make and how long each takes with bx against the tools it would otherwise use, on the same pages and tasks: where bx is leaner, where it is fatter, and where its output is wrong or misleading.

**Read first.** The context block and its files; `W:\code\bx\src\bench\bench.ts` and `W:\code\bx\bench-results.json` (the existing bench); `W:\code\bx\verify.md`.

**Decisions already made** (fixed so the numbers can be compared across runs).
- **Rivals**, installed only inside `/w/junk/bx/eval2/bench/` with Bun or npm, run on Linux in WSL, headless: Microsoft's Playwright CLI for agents (`@playwright/cli`) and `@playwright/mcp`; Vercel `agent-browser`; `chrome-devtools-mcp`. Add one more only if the registries show a serious contender that installs with npm. Check `/home/dested/.cache/ms-playwright` for browsers before downloading any; if a tool insists on its own copy, point it into your scratch. Use each tool the way its own skill or README teaches an agent to use it, then once more with its leanest documented settings.
- **MCP tools** are driven through a small stdio MCP client script you write (`@modelcontextprotocol/sdk`), so you record exact tool-result payloads and the size of the tool schemas they add to a context.
- **bx** runs as agents run it here: `bx.exe --profile eval2-bench-<n> --headless …` (Windows daemon, Windows Chrome). For latency, report bx.exe from WSL and say plainly that the rivals ran on Linux, so latency is indicative only; cold start and warm per-call medians over at least 10 runs.
- **Pages** (12). (a) bx's fixture, served by the bx daemon at `http://127.0.0.1:<port>/fixture/` (port from `/mnt/c/Users/dested/.bx/run/<profile>.json`; WSL shares localhost with Windows), login `demo@taskbox.test` / `hunter2`. (b) The six bench pages under `W:\code\bx\src\bench\pages\`, served by you on port 7392. (c) Five public pages, fetched a handful of times only: `https://developer.mozilla.org/en-US/docs/Web/API/Fetch_API`, `https://en.wikipedia.org/wiki/Alan_Turing`, `https://github.com/microsoft/playwright`, `https://news.ycombinator.com/`, `https://httpbin.org/forms/post`.
- **Tasks**, scripted, no model in the loop: T1 open + first observation (all 12 pages); T2 log in to the fixture, add a task, verify it is listed; T3 find and click "Issues" on the GitHub page; T4 read the Wikipedia article's main text; T5 fill and submit the httpbin form and verify the result; T6 check for console errors and failed requests. For each tool, the shortest idiomatic call sequence an agent following that tool's docs would make.
- **Metrics.** Per task and tool: calls; bytes and estimated tokens of everything the agent must read back (stdout + stderr, or the MCP tool result); wall time. Per tool: fixed context cost (skill file or tool-schema size). Token estimate = chars/4, and say so; add a real tokenizer as a second column if one is an install away.

**Beyond the tables: yours to find.** Read the outputs, don't only count them. Where is bx's output boilerplate, where does it drop something an agent acts on, where does it say something untrue about what happened on the page? How do the rivals' observations differ in kind? What does a rival do in one call that takes bx several, and the reverse? Quote the lines.

**Owns.** `/w/junk/bx/eval2/bench/`, local port 7392.

**Done when.** The memo opens with one table (task × tool: calls, tokens, ms) and one table of fixed context cost; then the "where bx is fatter, leaner, wrong" list with quoted output; the exact versions of every tool; the scripts' paths. Daemons, servers and browsers you started are stopped and listed.

**Don't.** Touch the `default` profile or any daemon you didn't start. Open visible windows. Log in to any real account. Hammer public sites. Edit bx.

## kin: fable-high, what else could be built in bx's image

**Sal's pick.** "use /bosun with fable 5.2 agents" (2026-11-09)

**Goal.** The lead can answer Sal's "what other tools like this could we build?" with prior art in hand: for each kind of agent tool he might build next in bx's image (a daemon or CLI with token-budgeted output and a teaching skill), what already exists in November 2026, how good it is, and whether to adopt it, wrap it or build. `field` covers browsers; you cover everything else.

**Read first.** The context block, and `W:\code\bx\skill\SKILL.md` for what "budgeted output + deltas + cheap-model delegation + replayable flows" looks like in practice.

**Territory.** Start from these categories and add any you find a strong case for, including ones nobody has built:
1. Command-output compression for coding agents (build, test, typecheck, git and log output).
2. Mobile simulator and emulator drivers for agents, for Expo / React Native.
3. Terminal, TUI and long-running-process drivers.
4. Database tools for agents (Postgres, Prisma).
5. Type and symbol introspection for TypeScript agents.
6. UI checks that need no vision model (layout, visual and accessibility questions answered in text).
7. Agent telemetry and friction mining (finding wasted effort in coding-agent transcripts; tuning skills from it).
8. Test harnesses for web games (three.js / WebGL).

**For each category.** The two or three tools that matter (name, URL, licence, language, health); what they do well; what they lack against bx's pattern; published numbers with source and date; and a verdict: **adopt** (use as is), **wrap** (drive it from a thin budgeted CLI in Sal's stack), or **build** (nothing fits), with the reason in one line. A tool written outside Sal's stack can be adopted or wrapped; it cannot be the base of something he maintains.

**Owns.** `/w/junk/bx/eval2/kin/` (saved sources, notes).

**Done when.** One table (category × verdict × the tool × why), then a short evidence section per category with URLs and dates read, then "Not found / not verified".

**Don't.** Install or run anything. Estimate engineering time.

## Standing answers

1. (2026-11-09, lead) **A hook denies subagents writing report files** ("Subagents should return findings as text, not write report files"). Follow it; don't work around it by writing the memo to disk under another name. Scripts and result data (JSON/CSV/TSV, raw tool output samples) go in your scratch and the memo cites them by absolute path. Applies to: all.
2. (2026-11-09, lead) **Delivery truncates long final messages.** Send the memo as several SendMessage calls to `main`, each under 90 lines, labelled `<name> part k/N`. Part 1 is the ranked table. Later parts: evidence, then "Not measured", "Background jobs" (pids and ports, all stopped), "Scripts and data" (absolute paths). Keep the whole memo under about 250 lines; cut prose before numbers. Then end with a one-line final message: `ready <name>: N parts sent`. Applies to: all.
3. (2026-11-09, lead) Time cap 20:20 MST: send the memo with what you have, and list the rest under "Not measured". Applies to: all.

## Ledger (lead, closed 2026-11-09)

Board: #677 · Last pushed: 4298970 (origin/main; local main is 1 docs commit ahead) · Gate: n/a (docs only)

| Agent | Model | Owns | Item now | Last sha / artifact | Status |
| --- | --- | --- | --- | --- | --- |
| field | fable-high | /w/junk/bx/eval2/field/ | done | memo, 5 parts | stopped |
| usage | fable-high | /w/junk/bx/eval2/usage/ | done | memo, 4 parts | stopped 19:25 |
| sinks | fable-high | /w/junk/bx/eval2/sinks/ | done | memo, 4 parts | stopped 19:38 |
| bench | fable-high | /w/junk/bx/eval2/bench/, port 7392 | done | memo, 4 parts | stopped 19:25 |
| kin | fable-high | /w/junk/bx/eval2/kin/ | done | memo, 4 parts | stopped |

Background jobs: none (bench: port 7392 free, no `eval2-bench` run files, checked 19:24)
Waiting on Sal: the eight decisions in section 8 of the report
Escalations: none
Next: nothing. Report `plans/2026-11-09-bx-evaluation-fable-report.md`, evidence `plans/2026-11-09-bx-eval-fable/evidence.md`, page `plans/artifacts/bx-evaluation-fable.html` (https://claude.ai/artifact/JYQVa2MifpoxNj7mW8SqgH, checked at 1280 px and 390 px before publishing). All five agents stopped; no background jobs; nothing pushed. Waiting on Sal: the eight decisions in the report.

## Memo log (lead)

- 19:2x kin: memo complete, 4 parts. Spot-checked by the lead: the installed-plugins list, the missing TS language server on PATH, repo stats in `W:\junk\bx\eval2\kin\tools-meta.tsv`, the LSP passage in its saved tools reference. No background jobs. It reports opening none of the barred files.
- 19:1x field: memo complete, 5 parts; stopped. Spot-checked by the lead: `decisions.md:305` and `:325`, the channel-attach resolver in `node_modules/playwright-core/lib/coreBundle.js:42696`, `src/flows/api.ts:187`, 50 rows in `W:\junk\bx\eval2\field\sources.tsv`, and the Webwright page re-fetched (86.7% / $2.37 / 26.3 steps; 84.7% / $6.09; Odysseys 60.1% against base GPT-5.4 33.5%). One overstatement: the page calls the 33.5% run "base GPT-5.4", not explicitly a screenshot agent. No background jobs. It reports opening none of the barred files.
- 19:25 usage: memo complete, 4 parts; stopped. Re-run by the lead: `python3 /w/junk/bx/eval2/usage/a_cost.py` reproduces its era table (14,270 bx turns since 10-12, 223k mean prompt, 17.8 s mean turn gap). **Its dollars are wrong and are not to be quoted**: it priced with `W:\code\bx\src\agent\pricing.ts` (cache read 0.1x input for every model, 5-minute cache writes). The published table (read 2026-11-09) bills Opus 5.5 and Sonnet 5.5 cache reads at 0.05x and Fable 5.1/5.2 at 0.025x. Re-priced per model by `W:\junk\bx\eval2\lead\scripts\recost.py`: a bx turn since 10-12 is $0.061 to $0.068 at list (5-minute to 1-hour cache writes), not $0.105; the 14,270 bx turns are $870 to $964, not $1,499; cache reads are 65% of that, output 9%. Every dollar figure in its waste table scales by about 0.62. Turn counts, prompt sizes and wall time are unaffected. Side finding: `pricing.ts` itself is stale, so `bx agent`'s `est=$` and budget cap overstate cache reads 2x on Opus and Sonnet. Blind note: its `find` inventory wrote the barred file paths into a listing before filtering; it reports never opening them. No daemons or ports.
- 19:25 bench: memo complete, 4 parts (part 4 corrects two numbers in parts 1 and 2); stopped. Spot-checked by the lead: `W:\junk\bx\eval2\bench\data\summary.tsv` matches Tables 1 and 2; `probe-bx-misc.txt` (green check and exit 0 on a 404; exit 3 with raw ANSI on a refused connection); `probe-bx-favicon-tabs.txt` (delta says tab 2, `bx tab 2` fails, `bx tabs` shows index 1); `t4-coverage.json` (bx 8,014 of 111,747 chars, 3 of 40 probes); the T6 console file (30 lines, earliest stamps from earlier pages); `src/protocol.ts:112`, `src/argv/format.ts:28`, `src/daemon/observe.ts:303,323`. Port 7392 free, no bench processes, no `eval2-bench` run files. Its raw T5 outputs hold this machine's public IP (httpbin echoes it): never publish them. Trial leftovers `W:\junk\bx\eval2\bench\out\` remain (the hook denied its delete).
- 19:38 sinks: memo complete, 4 parts (part 4 corrects three figures in parts 2 and 3); stopped. Spot-checked by the lead: `W:\junk\bx\eval2\sinks\tables.txt` T0_cost and T1 match the memo (441,512 turns, $30,551 on Opus 5.5 of $30,885; cache reads $17,721, writes $8,867, output $3,959); `sinks.db` holds 483,468 calls. Its prices are right for Opus 5.5 and Sonnet 5.5 (cache reads $0.20 and $0.10). Lead queries on its database: 90.2% of tool-using turns make exactly one tool call (mean 1.143); Bash calls average 3.8 to 6.2 shell segments, so agents batch inside one Bash call, not across calls. The Sonnet 5, Haiku 4.5 and Fable 5.1 turns it flagged all date from 2026-10-01 to 10-10; none since. No background jobs. `W:\junk\bx\eval2\sinks\sinks.db` (982 MB) holds command text from private transcripts: delete once Sal has read the report. Blind note: it listed the plan file's headings once to find its section.

