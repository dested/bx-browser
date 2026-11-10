# usage: memo as delivered (Fable crew, 2026-11-09)

Status: done (2026-11-09). Verbatim from the agent's messages to the lead. Lead corrections are in `../evidence.md`, not here.

usage part 1/4: ranked waste table and coverage (bx telemetry, blind re-run, data to 2026-11-08)

**Headline.** A bx call is nearly free; the model turn that carries it is not. Since 2026-10-12 a turn holding a bx call re-reads a 223k-token prompt on average: **$0.105 and 17.8 s per turn** (measured, `a_cost.py`). bx's own text output is ~112 est. tokens per Bash call and costs about $56 to write and carry, against $1,556 for the 14,751 turns. Rank fixes by turns and wall time removed, not by output trimmed.

Counts below are for the current tool (2026-10-12 → 2026-11-08) unless marked. Dollars use `W:\code\bx\src\agent\pricing.ts` (Opus $4/$20 per M, cache read 0.1×, write 1.25×). "est" = count × mean price, not billed usage.

| # | Pattern | Count | Cost | Fix | Type |
|---|---|---|---|---|---|
| 1 | Screenshot, then a separate turn to Read it | 2,961 snap turns followed by an image-Read-only turn; 3,148 image reads matched to bx snaps by file name | **$289 billed** for the Read turns + ~$205 est carry (≈2.2k tokens per image, re-read 63 later turns before compaction); ≈14.6 h est | One image for several looks (sheet of targets / widths, as `record`'s report already tiles); text answers for layout questions (553 `js` calls already measure rects/overflow by hand) | tool + skill |
| 2 | Fixed sleeps instead of conditions | 7,314 bx turns hold a shell `sleep` or `bx wait <ms>`; after `open` 546, after click/press/fill 1,437 | **37,859 s (10.5 h) wall**, lower bound (loops count once) | `open` takes only a URL (`W:\code\bx\src\argv\verbs.ts:333`): give it `--until` / `--then` / idle. Skill: `wait --js` is the idiom that stuck (887 uses); teach it where it teaches `wait 500` (`W:\code\bx\skill\SKILL.md:171`) | tool + skill |
| 3 | No viewport or device emulation, so agents launch their own browser | 786 shell calls launching Playwright/Puppeteer (724 set a viewport, 222 touch/mobile; 43 sessions, 98% in sessions that also use bx); 193 `--help \| grep viewport`; 149 iframe-at-width hacks; 284 app `device=` params; 34 `window.resizeTo` | ≥ 979 turns ≈ **$103 est**; script-writing output tokens not measured; a second browser without bx's logins | `bx viewport <w>x<h> [--dpr] [--touch]` (daemon hardcodes 1280×800, `W:\code\bx\src\daemon\session.ts:850`) | tool |
| 4 | Failed calls | 1,178 bx turns with a failure (8.0%); 785 followed by another bx turn | **$123 billed** | See part 2 for classes. Tool: `deadline` (103 turns) should name `--deadline` and not cap async `js` at 10 s. Skill: `wait --js "window.__hook"` before the first `js` after open/reload | tool + skill |
| 5 | `bx: command not found` in WSL | 137 Bash calls, 117 contexts, 43 sessions, first on 2026-10-14; 65% from subagents | 341 turns until the next working bx call ≈ **$36 est** | A `bx` shim on the WSL PATH; the skill teaches `bx`, WSL has only `bx.exe` | env + skill |
| 6 | Reading `--help` to find things that don't exist | 579 turns; up to 16 in one context; top grep: viewport | **$55 billed**, 1.12M chars read | Skill: answer the guessed verbs (`goto`, `screenshot`/`shot`, `eval`, `type`, `close`, `viewport`, `resize`: 34 attempts). Tool: aliases or did-you-mean | skill + tool |
| 7 | The skill's "default" is not what agents do | `bx agent`: 60 of 42,277 invocations (0.14%), 24 contexts. `expect`: 122. `--then`: 81. `els --diff`: 10 | None directly; `W:\code\bx\skill\SKILL.md:14-63` spends its opening on a path agents skip while $1,556 goes on hand-driven Opus turns | Lead's call: find out why agents avoid `agent`, or lead the skill with the chained idiom they use (62% of calls chain; 36% go through a `B="bx.exe --profile x"` variable) | skill |
| 8 | `open` prints an element list agents discard | 2,320 `open … >/dev/null`; `els` piped to head/grep/tail 93–97% | No dollars (already cut by the agent); extra shell per call | `open --quiet` or `open --then text\|snap`; drop "never ration bx els" (`W:\code\bx\skill\SKILL.md:11`) | tool + skill |
| 9 | Headed Chrome and profile sprawl | 975 of 1,304 daemon starts headed (75%); `--headless` on 6.6% of invocations; 259 profile names for 388 contexts in era B | Not costed (windows on Sal's desktop, cold starts) | Lead's call on the default; skill already says reuse profiles | skill / default |

**What did not turn out to be waste.** Turn batching: agents already chain (mean 2.83 invocations per Bash call, p90 6). Of 6,693 bx turns that directly follow another bx-only turn, only 176 are an action-only turn followed by a look-only turn and 36 are `open` then `els`. `--then` and `bx do` have little left to save.

**Coverage.**
- Transcripts: 10,350 `.jsonl` inventoried (WSL tree 4,022 files / 52.4 GB; Windows tree 6,328 / 27.7 GB). 15 files in bx-named project folders modified at or after 2026-11-09T00:00Z were dropped whole. Prefilter matched 1,987 files (45.4 GB); all parsed, 0 open errors. Every event stamped ≥ 2026-11-09T00:00Z dropped.
- Result: 33,756 Bash calls that run bx (deduped by `tool_use_id`), ≥ 109,900 bx invocations, 275 sessions, 1,119 contexts (main or subagent), 2026-08-07 → 2026-11-08T01:30Z. 355,779 assistant requests in those files, deduped by message id.
- Daemon logs: 770 files (5 `eval*` skipped), 1,179,006 op lines, 48 dropped after the cut-off.
- `agent-log.jsonl`: 387 runs. Flow files: 151 in 3 repos.

---

usage part 2/4: volume, verb mix, latency, failures

Eras: **A** = before 2026-10-12 (old tool), **B** = 2026-10-12 → 11-03, **C** = 2026-11-04 → 11-08.

**Volume** (`a_overview.py`, `a_logs.py`)

| | A | B | C |
|---|---|---|---|
| Bash calls running bx | 18,993 | 14,281 | 482 |
| bx invocations (lower bound) | 67,952 | 40,387 | 1,597 |
| Sessions / contexts / projects | 170 / 707 / 60 | 95 / 388 / 43 | 10 / 24 / 8 |
| From subagents | 83% | 88% | 66% |
| Daemon ops in logs | 250,421 | 924,703 | 3,882 |
| Daemon ops failed | 9.70% | 0.40% | 2.68% |

- Era B's logs hold 23× more ops than agents typed. `js` (507,527) and `wait` (296,556, p50 259 ms) are 87% of them and six profiles hold 54%: scripted polling loops and flow replays (`bx run` typed 1,114 times), not model turns.
- Per day: B ≈ 621 Bash calls, C ≈ 119. Whether C is less browser work or less bx is not measured.
- **The 11-04 split is not Windows against WSL.** By path signals in the commands (`a_extra3.py`): 10-01..10-10 Windows 4,855 / WSL 0; 10-11..10-20 1,253 / 1,204; 10-21..10-31 169 / 7,153. WSL was the main environment from about 10-21.

**Verb mix, % of invocations** (`a_verbs.py`)

| verb | A | B | C |
|---|---|---|---|
| js | 24.0 | 28.2 | 22.2 |
| snap | 11.1 | 11.6 | 11.0 |
| wait | 17.9 | 9.8 | 8.0 |
| open | 9.9 | 9.8 | 14.6 |
| click | 10.2 | 9.6 | 9.4 |
| els | 3.8 | 4.5 | 4.0 |
| console | 3.5 | 3.8 | 6.0 |
| text | 3.9 | 3.1 | 3.2 |
| run | 0.2 | 2.7 | 0.0 |
| help | 0.5 | 1.3 | 4.7 |
| expect | 1.4 | 0.3 | 1.0 |
| agent | 0.2 | 0.1 | 0.2 |

- `js` in era B (11,464 calls): app hook `window.__x` 42%; `querySelector` 24%; reads DOM text 10%; `location` 6%; layout measuring 5%; storage 4%; scroll 3%; synthetic click 2%.
- Click targets moved from bare text (77% in A) to prefixed `role:`/`testid:` (34% in B) and refs (17%).

**Latency**
- Daemon side, era B, p50 / p90 ms (`a_logs.py`): js 2 / 19; els 5 / 16; text 8 / 39; click 152 / 910; snap 266 / 2,186; open 836 / 2,036; reload 1,235 / 2,770. Era A logs carry no timings.
- Agent side, one `bx.exe` invocation from WSL, tool_use → tool_result p50 (`a_extra3.py`): help 0.77 s (pure front door, so this is the floor of a Bash round trip); els 0.65; text 0.61; js 0.94; click 0.80; snap 1.15; open 2.84 (p90 8.6). Windows `bx` has too few single-call samples (n ≤ 42) to compare.
- Gap from a bx turn to the next turn: mean 20.8 s (A), 17.8 s (B), 15.1 s (C); 70 h total in B (`a_cost.py`). bx is under 1 s of each.

**Failures** (`a_fail.py`, `a_final.py`, `a_extra2.py`)

| | A | B | C |
|---|---|---|---|
| Bash calls with a `✗` | 10.7% | 6.0% | 7.3% |
| internal | 1,724 | 453 | 28 |
| target_not_found | 528 | 307 | 12 |
| timeout | 500 | 219 | 9 |
| deadline | 0 | 102 | 5 |
| usage | 75 | 45 | 0 |
| bad_request | 4 | 64 | 4 |
| stale_ref | 33 | 9 | 1 |
| ambiguous | 0 | 15 | 0 |

The 10-12 work shows: `stale_ref` 33 → 9, `js` "Unexpected token ';'" 357 → near zero, and the era A dead-browser loop (11,617 `js` ops against a closed browser in logs) is gone.

Classes since 10-12, by failing lines:

| Class | Count | Verdict |
|---|---|---|
| Agent's own `js` threw: TypeError on null/undefined | 228 | Page's truth or agent misuse |
| `js`: app hook not defined yet (after open/reload + `sleep`) | 46 | Agent misuse; `wait --js` prevents it |
| target_not_found (guessed text or testid) | 319 | Mostly page's truth |
| `wait <text>` / click timeout | 228 | Page's truth |
| `deadline 10000 ms exceeded`: evaluate 52, navigate 25, click 10, measure 8 | 107 | **Tool**: async `js` and `@file` scripts die at 10 s; message (`W:\code\bx\src\daemon\daemon.ts:191`) names no flag. "During measure" on `snap` looks like a defect worth a repro |
| bad_request: `js` quoting through the shell | 68 | Agent misuse; `js -` / `@file` exist |
| usage: `bx mouse` 30, `drive` without `--install` 5, `tab list`, `wheel --at`, `key <k>` | 45 | Skill and syntax |
| ambiguous | 15 | By design, rare |
| open: dev server not up | 14 | Environment |

Daemon logs, era B, verbs with the worst failure rates: wheel 26.5% (66 of 67 are a missing `--in` target), select 14.0%, fill 3.3%, click 2.4%.

---

usage part 3/4: what bx costs, what agents do around it, features used and ignored, sequences

**What bx costs** (`a_cost.py`, `a_final.py`, `a_extra3.py`)

| | A | B | C |
|---|---|---|---|
| Turns in contexts that use bx | 163,221 | 182,680 | 8,119 |
| Their bill | $17,131 * | $20,757 | $1,060 |
| Turns holding a bx call | 18,906 (11.6%) | 14,270 (7.8%) | 481 (5.9%) |
| Their bill | $1,913 * | $1,499 (7.2%) | $57 |
| $ per bx turn | 0.101 | 0.105 | 0.118 |
| Mean prompt on a bx turn | 238k | 223k | 231k |
| bx text output, est tokens (chars/4) | 2.2M | 1.6M | 0.1M |
| Writing + carrying that output, est | $64 | $54 | $2 |
| Image reads in those contexts | 15,522 | 16,637 | 909 |
| …matched to a bx snap by file name | 5,195 | 3,048 | 100 |
| Carrying matched images, est | $318 | $201 | $4 |

\* Understated: 11,283 Fable 5 / 5.1 turn rows are unpriced; Opus 4.8 and 5 are priced at 5.5 rates.

- 99% of a bx turn's billed tokens are cache reads of the standing context (3.15B of 3.19B in B). Subagents are no cheaper: their bx turns have a p50 prompt of 220k, the same as main sessions (first-turn prompt p50 56k).
- Per image: the next turn's cache write is p50 2,219 tokens (B), which includes ~100–200 tokens of framing. Inferred, not read from image sizes.
- Downstream beats bx itself: matched snap images cost about 4× what all bx text output costs to carry, and the Read turns ($289) cost more again.
- Delegated runs (`a_agentlog.py`): era B, 181 runs, 126 pass / 55 fail, p50 15 turns and 56 s, **$15.25 in total** ($0.084 per run; 68 look like fixtures). Fifteen hand-driven Opus turns cost about $1.58 (est). Era A: 203 runs, 97 pass / 106 fail, p50 57 turns.

**Around bx** (`a_around.py`, `a_extra2.py`)

| | A | B | C |
|---|---|---|---|
| Shell calls launching their own Playwright/Puppeteer browser | 626 | 775 | 11 |
| …setting a viewport | 536 | 716 | 8 |
| `playwright test` runs (real e2e suites) | 430 | 169 | 39 |
| claude-in-chrome MCP tool calls | 9,653 | 123 | 547 |

- bx displaced the MCP: 8,100 of era A's calls are from 2026-07, before bx's first call on 08-07. Era C's 547 are two sessions and returned 321 inline screenshots.
- Shell does bx's waiting and trimming: `sleep` in 5,420 bx Bash calls since 10-12 (p50 3.2 s, p90 12 s); 16,275 `>/dev/null` redirects; 44% (B) and 66% (C) of observation calls piped through head/tail/grep.
- `js` stands in for missing verbs: scroll (364), URL read or navigation (785), storage clearing (492), layout measuring (581).

**Features since 10-12, of 42,277 invocations** (`a_final.py`)

| Used | Count | Ignored | Count |
|---|---|---|---|
| via a shell variable (`$B open …`) | 15,180 | `--then` | 81 |
| `--profile` | 72% | `--until` | 237 |
| `js @file` | 1,400 | `expect` (the skill's verify trio) | 122 |
| `--timeout` | 1,338 | `bx agent` | 60 |
| `bx run` (3 projects) | 1,114 | `text --md` | 60 |
| `snap --el` | 956 | `--json` | 77 |
| `wait --js` | 887 | `els --diff` | 10 |
| `console` / `net` | 1,648 / 332 | `wait --idle` / `--gone` | 12 / 9 |
| `els --filter` | 485 | `doctor` / `gc` | 3 / 1 |
| `--settle` | 435 | `bx do` / `bx -` | 198 / 95 |

Against `SKILL.md`: agents follow the canvas section (hooks through `js`, `drive` 105, `mouse` 750) and the cleanup section (`stop` 768, `tab close` 332). They ignore the opening section (`agent`), the "never ration" line, and the action-delta features. Typed `agent` calls since 10-12: 60, with 29 PASS and 10 FAIL visible in output.

**Sequences** (`a_seq.py`)
- Top bigrams in B: js>js 4,427; js>snap 1,998; snap>js 1,521; wait>js 1,441; open>wait 1,185; open>js 1,172; click>wait 981.
- Top trigrams in B: js>js>js 2,366; js>snap>js 865; open>wait>js 468; run>run>run 425; els>els>els 377.
- The working loop is: set state through an app hook, sleep, read state or screenshot, Read the image, repeat. Semantic clicking (`els` → `click`) is the minority path.
- bx-only turn runs in B: 4,432 single turns, 1,445 pairs, 652 triples, 788 of four or more (59 of ten or more). 1,244 of the follow-on turns are look-then-look probing.

---

usage part 4/4: case studies, not measured, background jobs, scripts and data

**Case studies** (`a_sessions.py` ranks contexts, `a_case.py` prints a timeline; all subagents unless noted, details sanitized)

1. **Store-console setup on a third-party site, 2026-10-20.** 508 bx Bash calls, the longest bx-only run (32 turns), $47 of bx turns. Each turn: `open … >/dev/null; wait 1500; js "[...querySelectorAll('input')].map(name)"; text "#main" | head -30`. 313 fixed waits, 181 `els` calls all piped. The agent wanted form-field names; `els` prints role and accessible name, so it asked by `js`. Prevention: `open --until`, and field `name`/`id` in `els` output for inputs.
2. **three.js sim probing, 2026-10-17.** 302 calls (448 `js`, 134 `snap`), 34 failures, 1,879 s of sleep. Failures: 21 TypeErrors on the app hook, 9 "`__game` is not defined" after `reload; sleep 4`, 9 "deadline 10000 ms exceeded during evaluate" on async probe scripts sent with `js @file`. Prevention: `wait --js "window.__game"` after open/reload; a deadline that fits async `js`, or a message naming `--deadline`.
3. **Game shell at phone size, 2026-10-23.** 228 calls, 16 `--help` reads grepping `viewport|size|device|mobile`, guessed `bx eval` and `bx shot`, then edited the app to wrap the game in an iframe so it could be seen at phone width. 256 waits. Prevention: a viewport verb; aliases for the guessed verbs.
4. **Settings check on a local portal, 2026-10-30.** 31 calls in 6 minutes, 9 failed (29%, the worst rate of any context with ≥ 25 calls). `wait "<text>"` timed out 5 times after clicks, a button label matched 6 ways (`ambiguous`), `snap` hit "deadline … during measure" twice, and the agent fell back to `js` with `querySelectorAll('button').find(…)`. Prevention: a way to scope a text target to a container (target syntax has none, `W:\code\bx\src\argv\usage.ts:37`); a repro for the snap deadline.
5. **WSL main session, 2026-11-06.** `bx --help | grep viewport…` → `bx: command not found` → `bx.exe --help | grep 'viewport|size|width|device|emulat|resize'` → nothing. Four help turns before any work; the same context went on to read 57 images. Prevention: rows 3 and 5 of the table.

**Not measured**
- Output tokens spent writing bx commands and probe scripts (billed at $20/M): not attributed per call.
- Whether each sleep was needed (animation, game time) or replaceable. 10.5 h is the total, not the saving.
- Image token size: inferred from the next turn's cache write, not from image dimensions. Only 3,148 of 17,546 image reads could be tied to a bx snap by file name; snaps saved through shell variables in loops are missed, so row 1 is a lower bound.
- Invocations inside shell loops count once.
- Windows-side latency (too few single-call samples; era A logs have no timings).
- Why agents avoid `bx agent`. The pass rates are measured; the cause is not.
- Era A dollars: Fable 5 / 5.1 turns unpriced; Opus 4.8 and 5 priced at 5.5 rates. Cache writes all priced at the 5-minute rate.
- `agent-runs\` transcripts (381 files) not parsed; only `agent-log.jsonl`. Flow files counted, not checked for staleness.
- 15 transcript files in bx-named project folders modified at or after 2026-11-09T00:00Z were skipped whole, including any earlier events in them.
- Whether era C's drop in volume is less browser work or avoidance of bx.
- No bx command was run and nothing was verified live.

**Blind-rule note.** My inventory `find` wrote the paths of every transcript, including the 15 excluded ones under `-w-code-bx`, into `files_wsl.tsv` before the filter ran. Their names were never displayed and the files were never opened or grepped. I saw none of the earlier evaluation's files, scratch or board task.

**Background jobs.** Two `find` inventories, two ripgrep prefilters and the parsers ran in the background; all exited on their own. Nothing is running (checked with `pgrep`). No ports, no daemons, no bx profiles created.

**Hook denial.** `rm -rf __pycache__` with a relative path was denied by the shared-tree guard; I left the folder in place (a few KB).

**Scripts and data** (all under `W:\junk\bx\eval2\usage\`, 233 MB)

Parsers:
- `W:\junk\bx\eval2\usage\prefilter.sh` (transcripts that run bx → `hits_wsl.txt`, `hits_win.txt`)
- `W:\junk\bx\eval2\usage\parse_transcripts.py` (→ `out\calls.jsonl`, `out\turns.jsonl`; `--selftest` checks the shell lexer)
- `W:\junk\bx\eval2\usage\parse_logs.py` (→ `out\logs.tsv`, `out\daemon_starts.tsv`)
- `W:\junk\bx\eval2\usage\prefilter_around.sh` and `W:\junk\bx\eval2\usage\parse_around.py` (→ `out\around.jsonl`)
- `W:\junk\bx\eval2\usage\load.py` (eras, price table, percentiles)

Analyses and what they produce:
- `W:\junk\bx\eval2\usage\a_overview.py`: volume, sessions, models
- `W:\junk\bx\eval2\usage\a_verbs.py`: verb mix, flags, target kinds, pipes, `js` sub-uses
- `W:\junk\bx\eval2\usage\a_fail.py`: error codes, unknown verbs
- `W:\junk\bx\eval2\usage\a_logs.py`: daemon ops, failure rates, latency
- `W:\junk\bx\eval2\usage\a_cost.py`: turns, billed tokens, dollars, output carry (table rows on $/turn)
- `W:\junk\bx\eval2\usage\a_seq.py`: runs, pairs, n-grams, per-image tokens
- `W:\junk\bx\eval2\usage\a_final.py`: since-10-12 totals (rows 1, 2, 4, 5, 6, 7, 9)
- `W:\junk\bx\eval2\usage\a_sleep.py`: sleeps after open and actions, `>/dev/null` (rows 2, 8)
- `W:\junk\bx\eval2\usage\a_extra.py`: output sizes, not-found by day, help greps, profiles, failure samples
- `W:\junk\bx\eval2\usage\a_extra2.py`: after not-found, usage errors, viewport workarounds (rows 3, 5)
- `W:\junk\bx\eval2\usage\a_extra3.py`: path-signal split, WSL latency, image carry (row 1)
- `W:\junk\bx\eval2\usage\a_around.py`: Playwright/Puppeteer and MCP use (row 3)
- `W:\junk\bx\eval2\usage\a_agentlog.py`: delegated runs
- `W:\junk\bx\eval2\usage\a_prompt.py`: prompt sizes, main against subagent
- `W:\junk\bx\eval2\usage\a_sessions.py` (→ `out\sessions.json`) and `W:\junk\bx\eval2\usage\a_case.py <context-id-suffix>`: case studies
- `W:\junk\bx\eval2\usage\a_misc.py`: parser spot checks

Data files hold private command text and output snippets: `W:\junk\bx\eval2\usage\out\calls.jsonl` (62 MB), `W:\junk\bx\eval2\usage\out\turns.jsonl` (109 MB), `W:\junk\bx\eval2\usage\out\logs.tsv` (60 MB), `W:\junk\bx\eval2\usage\out\around.jsonl` (8 MB). No file outside the scratch folder was changed.

---

