# bx evaluation, third pass (Opus 5.6)

- **Date:** 2026-12-25
- **Status:** done (Sal approved the five fixes the same day; built, see "What was built")
- **Type:** analysis
- **Board:** https://board.localhost/t/1329
- **Earlier runs:** `W:\code\bx\plans\2026-11-09-bx-evaluation-report.md`, `W:\code\bx\plans\2026-11-09-bx-evaluation-fable-report.md`
- **Scripts and raw output:** `W:\junk\bx\eval3` (`mine3.ts` and `agg2.ts` for usage, `final-usage.txt` for the result, `rivals\ab.log` and `rivals\pw2.log` for the rivals)

## Verdict

Building bx was the right choice, and keeping it is too. The engine is sound. Its answers are not yet trustworthy, and
that was known on 11-09: ten of the twelve defects listed then reproduce today and one was fixed. Two evaluations ended in
15 open decisions, and the work since went to new features (`--chrome`, `upload`, `--gpu`, the journal, the site).

Cost is not the reason to work on bx. It is in about 1,533 turns a week, about $78 a week in cache reads at list price
(253k-token mean prompt, Opus 5.6 at $0.20 per million cached). The turns that look removable come to about 600 a
week, or $30. The reason is that agents report fixes as verified on the strength of what bx prints.

## New: `bx agent` bills a project's own API key

`W:\code\bx\src\agent\driver.ts` never strips `ANTHROPIC_API_KEY`, and Bun loads the `.env` of the folder it runs in.
Tested with a fake key in a scratch folder's `.env`: `Invalid API key`. The same run without the file passed on the
subscription. 20 `.env` files under `W:\code` hold that key. Estimated spend for all 37 logged agent runs since 11-10 is
$1.76, so the exposure so far is small.

## Is it effective

Same definitions on both windows, copied sessions deduplicated by message id.

| | 10-12 to 11-09 | 11-10 to 12-25 |
| --- | --- | --- |
| Turns using bx, per week | 3,737 | 1,533 |
| Projects | 53 | 70 |
| bx turns with a failed call | 5.9% | 5.2% |
| bx turns with a fixed sleep or `wait <ms>` | 50.3% | 44.3% |
| Screenshot turns followed by a turn that only reads the image | 71% | 56% |
| Hand-written Playwright or Puppeteer launches per 100 bx turns | 5.3 | 11.2 |
| Calls to Claude in Chrome | 798 | 134 |

- Some of the weekly drop is less work overall; the split wasn't measured.
- 978 of the 1,128 hand-written launches set a viewport. bx is fixed at 1280x800 (`W:\code\bx\src\daemon\session.ts:916`),
  and 280 turns searched its help for a viewport or size option.
- `--chrome` works: 4,412 commands since 12-16, 4% failed, used from eight or so projects.
- 97% of the commands in the Windows journal come from Game Creators Club's flows (913,384 of 945,240 across both journals).
  bx is now that game's test runner as much as an agent's browser.

## Against today's rivals

One test page, 2026-12-25: agent-browser 0.45.1 and Playwright CLI 0.1.27, on Playwright's Chromium in WSL.

| | bx | agent-browser | Playwright CLI |
| --- | --- | --- | --- |
| A `confirm()` on click | `✓ clicked`, silently cancelled | reported, waits for an answer | reported, waits for an answer |
| Value of a select | not shown | shown | shown |
| Three "Edit" buttons in a table | identical lines | `hint="in:Alpha"` | shown inside their rows |
| Console after moving to a clean page | old page's errors | old page's error | empty |
| Opening a 404 | `✓` | `✓` | `HTTP status: 404 Not Found` |
| Phone viewport | no | yes | yes |
| What an action changed | says so | `✓ Done` | page state and a link to a snapshot file |

They have passed bx on correctness. bx keeps capped output, action deltas, per-tab isolation for parallel agents, lent
windows in the real Chrome, flows and one-tab recording. Switching would strand 186 Game Creators Club flows.

## The decisions

| Decision | Verdict |
| --- | --- |
| CLI plus skill, not MCP | Right. The rivals above ship the same shape |
| Playwright in a Node daemon, Bun for the rest | Right |
| Refs as element identities; ranked matching that reports ties | Right. 9 stale-ref and 14 ambiguous turns in 6.6 weeks |
| Deadlines, tab pinning, active tab by identity | Right. The deadline message should name `--deadline` (96 turns hit one) |
| Chrome sandbox on, seeded password check | Right |
| Recording by screencast of one tab | Right |
| `--chrome` through bx's own extension | Right, and the best call since November |
| Not adopting tinybrowser | Right |
| `bx agent` as the default way to drive | Wrong. 37 runs against 10,056 hand-driven turns, 25 passed and 12 failed. 2,237 lines, and the skill opens with it |
| Fixed 1280x800 viewport | Wrong. The largest measured reason agents leave bx |
| `console` and `net` span every page visited | Wrong default for a verifier |
| `bx.exe` as the front door | Right on Windows, wrong for WSL, where sessions now run: 116 ms a call today against about 2 ms direct (11-09 figure) |
| Every command to disk | Right idea, unfinished: no size cap (160 MB on 12-24), and 98% of lines have no session id because the variable never crosses from WSL into `bx.exe` |
| One profile per name, cleaned by hand | Wrong at this scale: 834 profiles, 86 GB, 698 untouched for 14 days, 498 created since 11-10 |
| Daemons run straight from the working tree | Risky: a half-finished edit stops every project's daemon, which happened on 12-16 |
| Public launch | Unfinished: https://bx.dested.com tells people to install `bx-browser`, and npm still has 0.1.0 from 2026-08-07 |

## Code health

- Typecheck clean. 161 tests passed, 0 failed, 8 skipped (live and parity suites that need a flag).
- No `any` and no `@ts-ignore` in `src` or `extension/src`.
- Every daemon route that acts needs a token; the recorder's internal pages use a nonce. `bx agent` gets only bx's own tools.
- `W:\code\bx\src\daemon\session.ts` is 2,650 lines, and adding `upload` touched 27 files. A verb registry is worth it only
  if many more verbs are coming.

## What to do, in order

1. **Strip `ANTHROPIC_API_KEY`** (and `ANTHROPIC_AUTH_TOKEN`) from `bx agent`'s environment, with a test.
2. **Make the answers true.**
   - Report every dialog with its text and what happened to it; `--accept` on the action.
   - Print the HTTP status on `open`, with a warning at 400 and above. Exit code unchanged.
   - `console` and `net` default to the current page and print the source URL; `--all` keeps the old view. Flows keep today's behaviour.
   - Print `8,000 of 111,747` when text is cut, with `--from` to continue. `els --all` lists everything, in pages (110 of 226 today).
   - Show select values, and the row a repeated button sits in.
   - One tab numbering (`new tab 2` is `bx tab 1` today). An open modal's own text comes first in `bx text`.
   - Headed screenshots at the promised width: 28 of 111 kept PNG snaps are wider than 1,024 px.
3. **Close the gap agents leave through.** `bx viewport 390x844 [--dpr] [--touch]`, and a native `bx` on the WSL PATH that posts
   straight to the daemon, takes and prints Linux paths, and passes the session id.
4. **Fix the waiting.** `b.until(js)` in the flow API, polled inside the daemon. Flows only have `sleep` and `js` today, so
   Game Creators Club wrote its own polling loops, and those loops are most of the journal.
5. **Housekeeping.** Cap the journal by size and collapse polls. Give throwaway profiles an expiry. Run daemons from an
   installed copy, not the working tree.
6. **Rewrite the skill** around open, act, read state, look only when the question is visual. `bx agent`, games and recording
   move to `bx help <topic>`.

**Freeze:** `bx agent` beyond item 1, smaller output, more diffing, further evaluations. In a month, rerun `mine3.ts` and `agg2.ts`:
hand-written browser launches should fall well below 11 per 100 bx turns.

## Changes that need Sal's OK

- `console` and `net` scoping changes what existing scripts see (item 2).
- Deleting old profiles deletes any logins in them. Nothing goes without a list first.

## What this doesn't prove

- One reader, one test page, one run per rival. The rivals ran on Linux Chromium, bx on Windows Chrome.
- Turn counts come from pattern-matching shell commands; two looser versions gave 6,304 and 15,532 before the definitive cut gave 10,056.
- Dollars are list prices on cache reads only.
- No model was run with fixed output to show that it verifies better.

## What was built (2026-12-25, board https://board.localhost/t/1335)

Items 1 to 6 above, except running daemons from an installed copy, which Sal wasn't asked about. Commits `1100314`,
`105465a`, `d09595e` and the one that adds this section. Reasons are in `W:\code\bx\decisions.md`.

- Found on the way: for minutes at a time Chrome acknowledges clicks the page is never sent. bx reported those as done.
  It now sends them again, and fails if they still don't land.
- No existing profile was deleted. `bx gc` lists them.
- Left alone: `bx open` ignores options it doesn't know, `--then` included. Game Creators Club still polls with its own
  loops instead of `b.until`.
