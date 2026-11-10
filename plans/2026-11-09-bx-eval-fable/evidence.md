# bx evaluation, Fable crew: evidence

- **Date:** 2026-11-09
- **Status:** done
- **Type:** analysis evidence
- **Report:** `W:\code\bx\plans\2026-11-09-bx-evaluation-fable-report.md`
- **Run plan:** `W:\code\bx\plans\2026-11-09-bx-eval-fable.md`
- **Board:** https://board.localhost/t/677

Every number in the report comes from one of the five agent memos, saved verbatim, or from the lead's own measurements below. Where the lead corrected a memo, the correction is here and the memo file is left as delivered.

## The memos

| Agent | Memo, as delivered | Scratch folder (scripts, data, raw output) |
| --- | --- | --- |
| field | `W:\code\bx\plans\2026-11-09-bx-eval-fable\memos\field.md` | `W:\junk\bx\eval2\field\` (50 sources in `sources.tsv`) |
| usage | `W:\code\bx\plans\2026-11-09-bx-eval-fable\memos\usage.md` | `W:\junk\bx\eval2\usage\` (`load.py`, `a_*.py`, `out\turns.jsonl`, `out\calls.jsonl`) |
| sinks | `W:\code\bx\plans\2026-11-09-bx-eval-fable\memos\sinks.md` | `W:\junk\bx\eval2\sinks\` (`extract.ts`, `classify.ts`, `cost.ts`, `tables.txt`, `analyze*.txt`) |
| bench | `W:\code\bx\plans\2026-11-09-bx-eval-fable\memos\bench.md` | `W:\junk\bx\eval2\bench\` (`run.mjs`, `data\summary.tsv`, 338 raw outputs in `out-main\`) |
| kin | `W:\code\bx\plans\2026-11-09-bx-eval-fable\memos\kin.md` | `W:\junk\bx\eval2\kin\` (`tools-meta.tsv`, saved doc pages) |

The memos were re-assembled from this session's transcript by `W:\junk\bx\eval2\lead\scripts\dump_memos.py`, because a hook stops subagents writing report files and they delivered by message.

## Lead corrections

1. **usage: every dollar figure is too high by about 40%.** It priced turns with bx's own table, `W:\code\bx\src\agent\pricing.ts`: cache reads at 0.1x input for every model and cache writes at the 5-minute rate. The published table (below) bills Opus 5.5 and Sonnet 5.5 cache reads at 0.05x, and 99% of a bx turn's tokens are cache reads. Re-priced per model by `W:\junk\bx\eval2\lead\scripts\recost.py` over the agent's own `turns.jsonl`:

   | Window | bx turns | Memo | Re-priced (5-minute to 1-hour cache writes) | Per bx turn | Cache reads' share | Mean prompt |
   | --- | --- | --- | --- | --- | --- | --- |
   | Before 2026-10-12 | 18,906 | n/a | $1,613 to $1,747 | $0.085 to $0.092 | 73% | 238k |
   | 2026-10-12 to 11-03 | 14,270 | $1,499 | $870 to $964 | $0.061 to $0.068 | 65% | 223k |
   | 2026-11-04 to 11-08 | 481 | n/a | $35 to $38 | $0.073 to $0.079 | 58% | 231k |

   Multiply any dollar figure in the usage memo by about 0.6. Turn counts, prompt sizes and wall time are unaffected. The report quotes turns and hours, and dollars only from this table and from the sinks memo, which used the right cache-read prices.
2. **`pricing.ts` is stale** (found through 1). `CACHE_READ_RATE = 0.1` and `PRICES_CHECKED = "2026-10-12"`. `bx agent`'s `est=$` line and its budget cap overstate cache reads 2x on the Sonnet and Opus rungs.
3. **field: one comparison is stated too strongly.** Webwright's 60.1% on Odysseys is against "base GPT-5.4" at 33.5% (re-fetched by the lead). The memo calls that base a screenshot agent; the page doesn't.
4. **bench corrected itself in part 4:** 27 task checks, not 30; Playwright MCP printed 6 of its 7 console lines at level `warning`.
5. **sinks and usage count bx differently, and both are right.** usage: 14,281 Bash calls holding bx from 10-12 to 11-03. sinks: 23,157 from 10-01 to 11-08, which adds eleven days of the heavier early period. sinks' $1,330 for bx over 5.57 weeks agrees with the re-priced usage table.
6. **sinks priced the 4% of turns that aren't Opus 5.5 with an assumed cache-read rate** (0.1x input; Fable 5.1 at $1). The effect on its totals is under 1%.

## List prices used

Read on 2026-11-09 from the published pricing page. USD per million tokens.

| Model | Input | 5-minute cache write | 1-hour cache write | Cache read | Output |
| --- | --- | --- | --- | --- | --- |
| Fable 5.2 | 8 | 10 | 16 | 0.20 | 40 |
| Fable 5.1 | 10 | 12.50 | 20 | 0.25 | 50 |
| Opus 5.5 | 4 | 5 | 8 | 0.20 | 20 |
| Opus 5 and 4.x | 5 | 6.25 | 10 | 0.50 | 25 |
| Sonnet 5.5 | 2 | 2.50 | 4 | 0.10 | 10 |
| Sonnet 5 | 2 | 2.50 | 4 | 0.20 | 10 |

These are API list prices. What a subscription is charged for the same turns was not measured.

**What a turn is worth in tool output (lead's arithmetic).** On Opus 5.5, 1,000 tokens of tool output cost $0.005 to $0.008 to write to the cache, then $0.0002 on each later turn that re-reads them. The usage agent measured about 63 later turns for a screenshot. That is about $0.02 per 1,000 tokens. A bx turn is $0.061 to $0.068. One turn costs what roughly 3,000 tokens of tool output cost, before its 17.8 s.

## Lead measurements

All run by the lead in WSL on 2026-11-09. Scripts: `W:\junk\bx\eval2\lead\scripts\`. Notes as taken: `W:\junk\bx\eval2\lead\notes.md`.

**bx runs natively on Linux.** A scratch copy of bx at `4c49cc8` (`W:\junk\bx\eval2\lead\bx-linux\`), with two lines of `src\daemon\session.ts` changed to launch a named Chromium binary, ran `bun test tests/smoke.test.ts`: 21 pass, 0 fail, 7.9 s (`W:\junk\bx\eval2\lead\smoke-linux.log`). The browser was Playwright's Chromium r1254 from the local cache. The repo's own source was not touched.

**Call latency, p50 / p90 ms** (`timing.ts`)

| Path | `js 1+1` | `els` |
| --- | --- | --- |
| Windows daemon through `bx.exe` from WSL (n=20) | 75.8 / 95.7 | 71.4 / 92.7 |
| Windows daemon, direct POST to `/argv` from WSL (n=30) | 1.6 / 2.5 | 2.0 / 2.6 |
| Linux daemon through `bun src/cli.ts` (n=20) | 24.0 / 27.3 | 23.7 / 25.1 |
| Linux daemon, direct POST to `/argv` (n=30) | 1.6 / 3.1 | 1.9 / 6.7 |

Any process start costs about 20 ms here (bun and curl land in the same place). Cold start on an existing profile: Linux 523 to 805 ms; Windows through `bx.exe` 1,262 to 1,484 ms.

**WebGL** (`gl.js`: a full-screen quad at 1280x800 with a 160-step fragment loop, 20 frames)

| Where | Renderer | ms per frame |
| --- | --- | --- |
| Windows headless, through `bx.exe` | ANGLE, NVIDIA RTX 4090, D3D11 | 1.3 |
| Linux headless, default | SwiftShader (software) | 42.7 |
| Linux headless, `--use-angle=vulkan` | Mesa llvmpipe (software) | 27.8 |

The distro has `/dev/dxg` but no Vulkan driver for it. GPU work stays on Windows.

**Memory and session cost on Linux** (`pool.mjs`, PSS)

- One bx profile today (Node daemon plus Chromium, 11 processes, one blank tab): 335 MB.
- One shared Chromium plus Node: 197 MB. Ten isolated browser contexts with the fixture open: 740 MB, so about 54 MB per context.
- New context, page and navigation: p50 94 ms. Close: 9 ms. localStorage does not leak between contexts.

**Two feasibility checks** (`clock.mjs`)

- A login restored into a fresh context from saved storage state: logged in, 224 ms end to end.
- A canvas game stepped on Playwright's mocked clock: 5,000 ms of game time in about 1,290 ms of wall time under software rendering. Steps repeat exactly: 400 ms gives x = 100 and 900 ms gives x = 162 on two fresh runs each.

**Native dialogs** (`W:\junk\bx\eval2\lead\pages\confirm.html`, headless profile `eval2-lead-1`)

```
$ bx click "Delete project"        (handler: confirm('Delete the project?'))
✓ clicked "Delete project"
focus button "Delete project"
exit=0
$ bx text "#out"
kept
```

`confirm()` returned false, `prompt()` returned null, `alert()` was dismissed. The reply mentions no dialog and `bx help` has no dialog verb.

**A screenshot can be read in the turn that takes it.** One assistant message holding a Bash call (`sleep 2`, then write a file) followed by a Read of that file returned the file's content: Claude Code ran the two in the order sent. One sample, in this session.

**Hooks can add text after a tool call.** `hookSpecificOutput.additionalContext` on PostToolUse is placed next to the tool result, capped at 10,000 characters (Claude Code hooks reference, saved copy `W:\junk\bx\eval\kin\hooks-doc.md:1133`). Read, not exercised.

## Spot-checks of the memos

| Memo | What the lead re-ran or opened |
| --- | --- |
| field | `W:\code\bx\decisions.md:305` and `:325`; the channel-attach resolver in `W:\code\bx\node_modules\playwright-core\lib\coreBundle.js:42696`; `W:\code\bx\src\flows\api.ts:187`; the Webwright page |
| usage | `python3 a_cost.py` reproduces its era table; the price table in `load.py` (correction 1) |
| sinks | See the run plan's Memo log |
| bench | `data\summary.tsv` against Tables 1 and 2; `data\probe-bx-misc.txt` (404, refused connection); `data\probe-bx-favicon-tabs.txt` (tab number); `data\t4-coverage.json` (8,014 of 111,747 chars); the T6 console file; `W:\code\bx\src\protocol.ts:112`, `W:\code\bx\src\argv\format.ts:28`, `W:\code\bx\src\daemon\observe.ts:303`; port 7392 free and no bench daemons left |
| kin | The installed-plugins list; no TypeScript language server on PATH; repo stats in `tools-meta.tsv`; the LSP passage in its saved tools reference |

## The blind rule

The agents were barred from the first run's files. A script over the five subagent transcripts counted tool calls whose input names one of those paths: bench 0 of 71, field 0 of 105, kin 0 of 98, usage 0 of 49, sinks 0 at the time of the check. No shell call swept `plans\`. The usage agent's file inventory listed the barred paths before filtering them out; it reports never opening them. Only the lead read the first run's report, after the memos were in.

## Not verified by anyone in this run

- Anything with a model in the loop: whether agents would use a new verb, how many turns a change removes.
- Claude's tokenizer. Tokens are characters / 4, with OpenAI's o200k_base as a second column in the bench.
- The TypeScript language-server plugin on TypeScript 7; agent-device from WSL against the mini; impeccable on a signed-in page; Chrome's attach prompt on Windows.
- The first run's defects that this crew did not meet: headed screenshots at device pixels, the 10 s interop stall, exit code 144, the skill's Opus 12/12 claim.
- The hook that would push new console errors after an edit: designed from the hooks reference, not built.
