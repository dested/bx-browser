# sinks: memo as delivered (Fable crew, 2026-11-09)

Status: done (2026-11-09). Verbatim from the agent's messages to the lead. Lead corrections are in `../evidence.md`, not here.

sinks part 1/4: ranked table. Reading code through the shell is 35.5% of all agent spend outside bx; a code-context daemon (`cx`) is the tool that would pay for itself next.

**Coverage** (`extract.ts`, `shard.py`, `merge.ts`; `tables.txt` T0)
- 6,188 transcript files parsed in full, 70.8 GB, no sampling. 10,350 files listed across both trees; skipped 4,139 Windows files last modified before 2026-10-01 (cannot hold in-window events), 8 duplicates, 15 blind-run exclusions.
- Window: events stamped 2026-10-01T00:00Z to 2026-11-08T22:47Z, 39 days = 5.57 weeks. Deduped by `tool_use` id and message id.
- 755 sessions, 3,318 threads, 131 projects, 483,468 tool calls, 441,512 model turns. 77.2% of calls are made by subagents.
- $30,885 at API list prices (`cost.ts`): cache reads $17.7k, cache writes $8.9k, output $4.0k. 96% of turns are Opus 5.5. Average context is 212k tokens, so a turn costs $0.07 whatever it does. Turn count is the unit that matters.
- "Per week" below is the total divided by 5.57. Weeks are lumpy: full weeks ran 0.55x to 2.3x the mean (`analyze3.txt`).
- Every saving is an estimate at list price. Sal's bill may differ (see part 4).

| # | Sink | Measured weekly volume | Waste mechanism | Tool idea | Estimated saving | Closest existing tool |
|---|---|---|---|---|---|---|
| 1 | Reading code through Bash (`grep`, then `sed -n a,bp`, then again) | 29,600 calls/wk, $1,970/wk | One slice of about 1k tokens per turn, and each turn re-reads the 212k context. 24,004 grep-then-read pairs. 58,790 calls sit in runs of 8+ reads in a row. 35% of file reads return to a file already read in that thread | `cx`: per-repo TypeScript language-service daemon. `cx sym <name>` gives the definition and its callers, `cx outline <file>`, `cx read a.ts:40-140 b.ts#fn` takes several targets. Budgeted, with "unchanged since your last read" refs | $240 to $310/wk, 4,300 to 5,300 turns/wk: either grep-then-read pairs become one call, or runs of 8+ halve. The two overlap, so don't add them | cliffnotes maps files, not symbols, and doesn't read. Built-in Read and Grep: agents pass them over 13:1 for Bash |
| 2 | Looking at pixels | 8,660 image Reads/wk ($372/wk on the reading turns), 540 ffmpeg/magick calls/wk, 600 inline PIL/sharp scripts/wk | 22,315 turns read exactly one image. Agents hand-build contact sheets (1,460), crops (931) and pixel probes around the looking | `look`: `look sheet` (one labelled sheet for N files), `look crop`, `look diff a b` (changed regions as text plus one crop), `look probe` (numbers, no image), `look frames <video>` | $90 to $140/wk if half the single-image turns fold into sheets or text diffs. Image tokens come on top and were not measured | bx `shot` (browser only, downscale only), `cel shot` (celworld only). Neither crops, sheets, diffs or measures |
| 3 | Edits by hand-rolled script | 4,320 python replace heredocs/wk and 2,600 `sed -i`/wk, against 2,210 Edit calls/wk | Agents read with Bash, so Edit's read-gate refuses them (399 of 533 Edit errors). They retype replace-with-assert each time (14,387 carry `assert s.count(a)==1`), then read the file back 34 to 40% of the time, against 16% after Edit | `rep`: multi-file, multi-hunk exact replace. Typed failure when a hunk matches 0 or 2+ times. Echoes each hunk with context so no read-back | $95/wk (1,400 read-back turns/wk) | Edit: one hunk per call, read-gated. This session's harness says the gate is already off inside the working directory; the data can't show whether that moved the numbers |
| 4 | Waiting by `sleep`, outside bx | 1,800 calls/wk, 30 wall-hours/wk inside those calls, $133/wk | Fixed sleeps: `sleep 100; cat <task>.output`, `until ssh mac 'grep -q ...'; do sleep 30; done`. The average call holds 60 s | `waitfor`: block on a log regex, port, file or pid with a deadline; typed outcome plus a budgeted tail | Wall time only. Overshoot per sleep wasn't measurable, so no dollar figure | Claude Code's Monitor and background tasks: 615 Monitor calls against 10,013 sleeps. Probably a skill line, not a tool |
| 5 | Dev-server lifecycle | 790 calls/wk, $50/wk: 464 ps/kill/lsof, 139 starts, 189 `curl` status probes | Find the port, kill, restart, poll for 200. `proc` fails 9.2% of the time and 57% of failures are retried | `dev`: `dev up` (idempotent, waits for ready), `dev logs --since`, `dev down` (only what it started) | $28/wk if half the calls go. The larger gain is no orphaned servers | sal-agent `/ports` lists, `memtop` finds orphans, portless routes. None starts, waits or stops |
| 6 | API probes written from scratch | 370 scratch tRPC/HTTP scripts/wk, 53 `curl .../trpc`/wk, 18 sign-in or cookie dances/wk | Each probe is a Write plus a run, and redoes auth | `trpc`: call any procedure on the local app as a signed-in user, budgeted JSON out | $25/wk (one turn saved per probe) | Drydock's tRPC (deploys only). bx `net` observes, doesn't call |
| 7 | Sal's own tools | `board`: 359 calls/wk, 14.1% fail. `sal card`: 575 calls/wk, $46/wk | board: 133 "JSON Parse error: Unrecognized token '<'", 107 "not reachable", 62% retried. `sal card` spends a full turn per status update | Fixes, not a new tool: typed board errors; the card written by a hook | $46/wk for the card; about 30 board retry turns/wk | n/a |

**My recommendation**
- Build `cx` first. It is the only sink above $1,000/wk and it sits in 131 projects, not a few.
- Its risk is adoption, not engineering. Agents already ignore Read and Grep for Bash, so `cx` needs a skill and probably a hook that answers `sed -n` on a `.ts` file with a pointer to it.
- `look` is second. It is where the three.js and Expo verification loops both end up (part 3).
- Sinks 3 and 4 look like harness and skill changes. Check those before building a tool.

Sources for the table: `tables.txt` (T1, T2, T4, T5, T6), `analyze.txt`, `analyze2.txt`, `analyze3.txt`, all in `W:\junk\bx\eval2\sinks\`.

---

sinks part 2/4: where the effort goes. Every tool call classified, with cost, result size, error and retry rates.

**How to read it**
- Dollars: each turn's list-price cost, split equally over the tool calls it issued (`cost.ts`).
- Result tokens: result characters / 4, an estimate. Wall: tool_use to tool_result.
- Bash is classified by its first non-trivial command (`classify.ts`), so `grep ... && sed ...` counts once, as search. 4,395 Bash calls (1.3%) stayed unclassified.

**All 483,468 calls by family** (`tables.txt` T1; top rows, the rest are under 0.3% each)

| Tool or Bash family | Calls | Per wk | $ | % of $ | Result est. Mtok | Avg result chars | Err % | Wall h |
|---|---|---|---|---|---|---|---|---|
| Bash: file reads (`sed -n`, `cat`, `head`, `tail`, `wc`) | 79,690 | 14,307 | 5,176 | 17.5 | 86.7 | 4,351 | 1.2 | 57 |
| Bash: search (`grep`, `rg`) | 69,369 | 12,454 | 4,639 | 15.7 | 27.7 | 1,600 | 0.6 | 93 |
| Bash: inline script (`python3 - <<EOF`, `node -e`, `bun -e`) | 37,022 | 6,647 | 2,667 | 9.0 | 6.5 | 703 | 2.5 | 82 |
| Read (48,243 of these are images) | 58,220 | 10,452 | 2,606 | 8.8 | 32.7 | 2,249 | 0.4 | 15 |
| Write | 19,955 | 3,583 | 1,559 | 5.3 | 0.8 | 160 | 1.4 | 13 |
| Bash: git | 18,777 | 3,371 | 1,437 | 4.9 | 9.5 | 2,020 | 2.4 | 35 |
| Bash: bx (plus 6,258 bx MCP calls, $19) | 23,157 | 4,157 | 1,330 | 4.5 | 2.7 | 464 | 3.0 | 84 |
| Bash: `ls`, `find` | 15,897 | 2,854 | 1,152 | 3.9 | 6.9 | 1,748 | 3.4 | 33 |
| Bash: `cat > file <<EOF` | 14,695 | 2,638 | 1,049 | 3.5 | 2.8 | 773 | 5.0 | 41 |
| Bash: run a script file | 15,445 | 2,773 | 973 | 3.3 | 3.3 | 845 | 2.0 | 122 |
| Bash: `sed -i` | 14,492 | 2,602 | 867 | 2.9 | 3.9 | 1,079 | 1.8 | 40 |
| SendMessage | 15,156 | 2,721 | 831 | 2.8 | 1.0 | 276 | 0.1 | 10 |
| Bash: commit-paths.sh | 9,182 | 1,648 | 575 | 1.9 | 0.8 | 363 | 1.4 | 19 |
| Edit | 12,292 | 2,207 | 365 | 1.2 | 0.4 | 126 | 4.3 | 12 |
| Bash: `cp`, `mv`, `rm`, `mkdir` | 4,886 | 877 | 333 | 1.1 | 0.8 | 686 | 9.0 | 24 |
| Bash: `sal` | 3,436 | 617 | 276 | 0.9 | 0.8 | 877 | 1.2 | 4 |
| Bash: typecheck | 3,970 | 713 | 231 | 0.8 | 0.5 | 550 | 1.4 | 17 |
| Bash: tests | 3,781 | 679 | 208 | 0.7 | 0.6 | 653 | 0.7 | 31 |
| Bash: ffmpeg, magick | 3,013 | 541 | 195 | 0.7 | 0.2 | 204 | 3.6 | 3 |
| Bash: `ps`, `kill`, `lsof` | 2,584 | 464 | 182 | 0.6 | 0.4 | 573 | 9.2 | 10 |
| Agent (spawns) | 2,719 | 488 | 161 | 0.5 | 0.5 | 688 | 6.1 | 18 |
| PowerShell tool | 1,808 | 325 | 115 | 0.4 | 0.4 | 956 | 9.8 | 4 |
| claude-in-chrome MCP | 1,643 | 295 | 113 | 0.4 | 0.3 | 613 | 8.0 | 3 |
| WebSearch and WebFetch | 7,488 | 1,345 | 189 | 0.7 | 5.1 | 2,700 | 0.5 | 17 |
| Bash: `curl` localhost | 1,624 | 292 | 97 | 0.3 | 0.2 | 595 | 3.4 | 7 |
| Bash: `ssh mini` and `ssh mac` | 1,793 | 322 | 130 | 0.4 | 0.4 | 864 | 5.7 | 10 |
| Grep tool | 1,140 | 205 | 84 | 0.3 | 0.5 | 1,771 | 2.5 | 0 |

- 18,489 turns made no tool call ($1,276).
- Barely used: `lim` 110 calls, `taste` 22, `drydock` 179, `wslc` 25, `memtop` 6 (`tables.txt` T1, T6).

**Retries** (`analyze.txt`; a retry means the next call in that thread is the same family)
- After an error: bx 63% (435 of 695), Agent 63%, board 62%, ffmpeg/magick 60%, `ps`/`kill` 57%, commit-paths 48%, PowerShell 43%, Edit 40%, git 37%, file reads 34%, search 32%, inline scripts 14%, Write 4%.

**Sink 1 mechanics: reading through the shell** (`analyze.txt`, `analyze2.txt`, `analyze4.txt`, `tables.txt` T4_pairs, T5)
- Bash reads and searches: 149,059. Read on non-images plus Grep: 11,117. That is 13:1. In subagents: 67,770 Bash reads against 48,575 Read calls, most of those images.
- What gets read by Bash: code 54,540 calls ($3,168, est. 58.2 Mtok), docs 9,514 ($651), no file argument 9,700, logs 2,032.
- `sed -n a,bp` is the workhorse: 50,044 calls, $2,925, average slice 4,239 chars. Only 54 slices hit the 30k Bash output cap. Slices are small; turns are what cost.
- Sequential paging is minor: 3,459 continuation pages, $210.
- 44,990 of 128,210 file reads (35%) return to a file already read in that thread: $2,554, est. 39 Mtok.
- Runs of consecutive read, search and list calls: 63,036 runs, 176,172 calls. 58,790 calls ($3,421) are in runs of 8 or more.
- Adjacent pairs: grep then read 24,004 (the read turns cost $1,346), grep then grep 18,587, read then read 24,273.
- Only 14% of searches (9,896) are a bare identifier. `cx sym` alone would not carry it; multi-target `cx read` and the "unchanged" refs matter as much.
- Oversized output is a second-order problem: 15,760 results over 10k chars hold 36.8% of all result characters (206 Mtok total, estimated).

Excerpt, nine consecutive turns in one thread, paths shortened:
```
cat …/lesson.tsx
sed -n 1,260p play/screen.tsx
sed -n 260,700p play/screen.tsx
sed -n 700,1100p play/screen.tsx
sed -n 1100,1502p play/screen.tsx
grep -n "setSpeed\|brainFrom\|speed" play/session.ts | head -40 && sed -n 1,140p brain/screen.tsx
sed -n 40,140p play/session.ts && sed -n 240,430p play/session.ts && grep -n "speed" play/loop.ts
sed -n 140,200p brain/screen.tsx && grep -n "data-testid\|onEdit\|compact" brain/screen.tsx | head
sed -n 660,800p brain/screen.tsx && sed -n 950,1083p brain/screen.tsx
```

**Sink 3 mechanics: edits** (`tables.txt` T5, `analyze3.txt`)
- Routes: python replace heredoc 24,050 (average 1,507 chars typed), `sed -i` 14,492, Edit 12,292, Write 19,955.
- Edit errors: 399 "File has not been read yet", 60 "File has been modified since read", 5 "Found 2 matches".
- Next call is a read, search or `git diff`: after `sed -i` 40%, after python replace 34%, after Write 17%, after Edit 16%.
- The pattern agents retype: `s=open(p).read()`, `def rep(a,b): assert s.count(a)==1, a; s=s.replace(a,b)`, `open(p,'w').write(s)`.
- It is not all waste. One heredoc often carries several hunks, which Edit can't do in a call.

---

sinks part 3/4: what agents build by hand, and how Expo apps and three.js games get verified today.

**Hand-built, over and over** (`analyze.txt`, `analyze2.txt`, `analyze3.txt`)
- Inline scripts: 37,022 calls (6,647/wk), $2,667, est. 16.3 Mtok typed (chars/4). Python 33,162, bun 1,761, node 1,634.
- Scratch files written (Write into tmp, scratchpad or junk, plus `cat > f <<EOF`): 18,900 (3,390/wk), $1,410, est. 15.4 Mtok typed. `.ts` 7,514, `.py` 2,249, `.mjs` 1,260, `.md` 1,112, `.sh` 945.
- Script-file runs: 15,445, of which 6,011 from scratch paths. 121.5 wall-hours.

Recurring clusters. Regex labels, multi-label; Write records only the first 300 chars, so scratch counts are floors.

| Cluster | Count in 39 days | The verb waiting to exist |
|---|---|---|
| Rewrite a repo file from an inline script | 27,418 inline ($1,921), 3,348 scratch | `rep` (sink 3) |
| JSON munging | 4,297 inline ($323) | Budgeted `--json` output on Sal's own CLIs; no new tool |
| Math or simulation one-offs | 4,299 inline ($330) | None; this is real thinking |
| Image crop, sheet, pixel probe | 3,366 inline ($243), 983 scratch, 3,013 ffmpeg/magick calls | `look` (sink 2) |
| tRPC or HTTP probe of the local app | 2,055 scratch ($143), 294 `curl .../trpc` | `trpc` (sink 6) |
| Game sim, bot or playtest harness | 1,535 scratch ($112); 2,057 with inline | A headless playtest runner. 49% is one project, so it is less general |
| Own Playwright or Puppeteer script | 1,361 scratch ($98), 51 projects, top two projects 54% | bx is the tool being bypassed. One for the usage memo: stills of many pages at fixed sizes, and e2e specs |
| Script that drives bx | 975 scratch ($61) | bx `do` and flows exist. Agents wrap bx in shell instead |
| Sourced helper files (`. h.sh; b click @853; fj "<js>"; tap 201 531; shot s4`) | 1,431 calls through them | Same: per-session wrappers around bx and the simulator |
| Hand-built CLI in junk (`./hc tap --label ...; ./hc shot; ./hc ui`) | 345 calls | A simulator driver with `ui`, `tap`, `shot`: a bx for the iOS Simulator |
| Bench and timing | 748 scratch ($54) | None yet |
| DB probe | 699 scratch, 977 inline, 571 `psql` | A budgeted read-only `db` query verb; small |

- Scratch script name stems back this up: `probe` 302, `ed`/`edit` 484, `fix` 218, `patch` 128, `shot`/`shots`/`shoot` 233, `sheet` 92, `crop` 49, `measure` 35 (`analyze2.txt`).

**Sink 2 mechanics: looking at pixels** (`tables.txt` T2, T4_media; `analyze2.txt`)
- 48,243 image Reads. Average file is about 300k base64 chars. 84% are read by subagents.
- Where the images live: junk 20,933, scratchpad 17,486, repo 8,629, `plans/.shots` 828, `.bx` 367.
- What ran just before: bx 8,394, a script file 7,115, an inline script 5,038, ffmpeg/magick 3,560.
- Images per turn: one in 22,315 turns, two or three in 7,807, four or more in 1,882.
- ffmpeg/magick: resize 1,948, contact sheet 1,460, frame extraction 1,142, crop 931.
- Excerpts: `Image.open('carry3.png').crop((0,150,1800,1050)).resize((1200,600)).save('carry3c.png')`, and a sheet built by hand: `sheet=Image.new('RGB',(W*10,W*2),...)` then paste each PNG.

**How Expo apps are verified today** (`tables.txt` T3)
- Set: 11 projects with 15+ edits importing `expo` or `react-native`. 66,179 calls, $3,695, 64 sessions.
- In a browser, about 9:1. bx 5,386 calls (967/wk, 17.8 wall-hours) plus claude-in-chrome 1,108, against 686 native-side calls: `ssh mac` 336, `ssh mini` 183, local xcodebuild/adb 151, `lim` 16. `taste`: 0.
- Then by eye: 5,432 image Reads (975/wk), 566 inline pixel scripts, 429 ffmpeg/magick calls.
- Static checks: typecheck 824, tests 456, expo CLI 442.
- Across all projects the native path is 2,065 calls in 39 days: 466 touch `simctl`, 361 take a screenshot, 120 are builds. A typical poll: `until ssh mac 'grep -qE "BUILD FAILED|install:" ~/…-run.out'; do sleep 30; done`.
- Mechanism: the native loop is build, wait, `simctl` screenshot, copy, Read. Nothing reads the simulator's UI tree, which is why one session built `./hc ui` and `./hc tap --label`.

**How three.js games are verified today** (`tables.txt` T3)
- Set: 10 projects with 15+ edits importing `three`. 210,973 calls, $13,655, 82 sessions.
- By eye first: 21,746 image Reads (3,904/wk, $960).
- bx: 10,916 calls (1,960/wk, 47.7 wall-hours). Game state is read with `bx js`, often through a sourced wrapper: `fj "const p=W.__studio.getState()..."`.
- Pixel scripts: 1,991 inline (9.8 wall-hours). ffmpeg/magick: 1,751.
- Tests 1,708 (14 wall-hours), typecheck 1,352, `cel` 956.
- Real-device sharpness, which Sal's rules ask for: `lim` 58 calls, `simctl` 45. It is rarely checked.
- Sim, bot and playtest scripts: 2,057, half in one project.

**Limits of these two sets**
- Projects are picked by what agents edited, not by opening the repos. A project that was only read is missed. The project with the most image Reads (10,636) is in neither set.

**Other excerpts**
- Waiting: `sleep 100; cat "…/b6lu2m1x0.output"`.
- Dev server: `kill 1159882 1159884; sleep 1; pgrep -af "vite --port 686" | head -3; curl -s -o /dev/null -w "%{http_code}\n" http://localhost:6860/ || echo down`.
- board: `Exit code 1 board: JSON Parse error: Unrecognized token '<'` (133 times) and `board is not reachable at https://board.localhost` (107).

---

sinks part 4/4: not measured, corrections, background jobs, scripts and data.

**Corrections to parts 2 and 3**
- Part 3 says 84% of image Reads are by subagents. The figure is 85% (41,006 of 48,243); 84% is the image share of subagent Read calls.
- Part 3 lists "sim, bot and playtest scripts: 2,057" under three.js. That count is all projects, scratch plus inline.
- The "top two projects 54%" for own Playwright/Puppeteer scripts is over scratch plus inline (1,765), not the 1,361 scratch-only count.

**Not measured, and why**
- What Sal actually pays. Dollars are API list prices from the claude-api skill's table (cached 2026-11-03): Opus 5.5 $4/$20 with $0.20 cache reads, Sonnet 5.5 $2/$10 with $0.10. Transcripts show OAuth sessions, so a subscription may bill differently.
- Two price inputs are my assumptions: cache writes at 1.25x input (5 min) and 2x (1 h), and cache reads at 0.1x input for the non-Opus, non-Sonnet-5.5 models (4% of turns).
- Image tokens. Tool results carry base64, not token counts. The $372/wk for image Reads is the turn that issued the Read, not the image's own weight in context.
- The downstream cost of a large result (cache write, then re-read every later turn until compaction). 36.8% of result characters come from 15,760 results over 10k chars; I did not model how long each stayed in context.
- Sleep overshoot: how much of the 166 wall-hours was waiting past the event. No ground truth for when the awaited thing finished.
- Whether turning off Edit's read-gate changed sink 3. The data ends 2026-11-08 and I don't know when the gate changed.
- Classifier accuracy. No hand-labelled sample. Script clusters are keyword regexes and multi-label. "Retry" is same-family-next-call, not same-command.
- Model thinking time per turn, and time Sal spent waiting. Only tool wall time is measured. AskUserQuestion alone held 166 wall-hours across 423 calls.
- No split at 2026-10-12 or 2026-11-04; the brief didn't ask sinks for one. By tree: Windows 213,686 calls in 568 sessions, WSL 269,782 calls in 189 sessions.
- What each of Sal's CLIs already offers. I ran no `--help`; the "closest existing tool" column comes from the brief's list and from how the tools are used in transcripts. `sal` or `board` may already have a wait or dev-server verb I didn't see.
- Savings were not tested. Each is arithmetic on measured counts under a stated assumption, at $0.07 per turn.
- 16 transcript lines failed to parse and were dropped. 109 calls have no recorded result.

**Things the lead may want to know**
- `claude-sonnet-5` ran 529 turns and `claude-haiku-4-5` 3,328 turns in the window, against Sal's Sonnet 5.5 rule (`tables.txt` T0_cost). `claude-fable-5-1` ran 215.
- 37% of all result characters come from 3% of calls. A hook that caps Bash output lower than 30k would be cheap to try.
- Blind-run hygiene: I listed the plan file's headings once to find line numbers, so I saw the titles of the other sections and the Ledger heading, not their content. I opened none of the forbidden files. The extractor skipped the 15 `-w-code-bx` transcripts modified today; no Windows-tree bx folder exists.
- One sample printed by `analyze4.ts` was a comment header from bx's own source, taken from a bx transcript dated before 2026-11-09.

**Background jobs**
- None running. 32 extract workers and the merge all exited; I killed one slow merge run of my own at 19:12. No ports opened, no bx daemon started, no bx profile created, no web requests made.

**Scripts and data** (all in `W:\junk\bx\eval2\sinks\`)
- `W:\junk\bx\eval2\sinks\shard.py`: file lists, exclusions, 24 + 8 shards
- `W:\junk\bx\eval2\sinks\extract.ts`: streams transcripts, emits tool-use, result and usage records
- `W:\junk\bx\eval2\sinks\merge.ts`: dedupe, join, load into SQLite
- `W:\junk\bx\eval2\sinks\classify.ts`: Bash command families
- `W:\junk\bx\eval2\sinks\cost.ts`: list-price dollars per turn and per call
- `W:\junk\bx\eval2\sinks\q.ts`: ad hoc SQL against the database
- `W:\junk\bx\eval2\sinks\tables.ts` and its output `W:\junk\bx\eval2\sinks\tables.txt` (T0 to T6)
- `W:\junk\bx\eval2\sinks\analyze.ts`, output `W:\junk\bx\eval2\sinks\analyze.txt` and `W:\junk\bx\eval2\sinks\analyze.json`: read targets, re-reads, retries, sleeps, inline-script clusters
- `W:\junk\bx\eval2\sinks\analyze2.ts`, output `W:\junk\bx\eval2\sinks\analyze2.txt` and `W:\junk\bx\eval2\sinks\analyze2.json`: image provenance, read runs, scratch-script clusters
- `W:\junk\bx\eval2\sinks\analyze3.ts`, output `W:\junk\bx\eval2\sinks\analyze3.txt` and `W:\junk\bx\eval2\sinks\analyze3.json`: weekly counts, read-back after edits, clusters by project, the read-run excerpt
- `W:\junk\bx\eval2\sinks\analyze4.ts`, output `W:\junk\bx\eval2\sinks\analyze4.txt`: paging continuations and random samples (samples differ per run)
- `W:\junk\bx\eval2\sinks\files-wsl.tsv`, `W:\junk\bx\eval2\sinks\files-win.tsv`: every transcript file with size and date
- `W:\junk\bx\eval2\sinks\extract\stats-wsl.log`, `W:\junk\bx\eval2\sinks\extract\stats-win.log`: per-shard files, GB and lines parsed
- `W:\junk\bx\eval2\sinks\sinks.db`: 982 MB SQLite, tables `calls`, `msgs`, `prompts`. It holds command text and 300-char result heads from private transcripts, so it should be deleted once the evaluation closes.
- Deleted: the 1.2 GB of per-shard extract JSONL. Re-running `extract.ts` then `merge.ts` and `cost.ts` rebuilds everything in about two minutes of wall time.

**Files changed**
- Only files under `W:\junk\bx\eval2\sinks\`. Nothing in any repo, no git writes.

---

