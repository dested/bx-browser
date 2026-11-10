# bench: memo as delivered (Fable crew, 2026-11-09)

Status: done (2026-11-09). Verbatim from the agent's messages to the lead. Lead corrections are in `../evidence.md`, not here.

bench part 1/4: head-to-head tables (bx vs 4 rivals, 12 pages, 6 tasks, no model in the loop).

**Headline (measured).** bx reads 4x to 70x fewer tokens than every rival's documented default on real pages, and needs half the calls to open and observe. It pays for that with output that is wrong or blind in 9 specific places (part 2). The worst: `console` / `net --failed` are not scoped to the page (79% stale lines), `text` silently stops at 8,000 chars (7% of the Wikipedia article), an open dialog's text is invisible, and `open` prints a green check on an HTTP 404.

**Table 1. Each tool as its own skill/README teaches it.** Cell = calls · tokens the agent reads back (chars/4 estimate) · wall ms. All 30 task checks passed (login, task listed, URL is /issues, form echo).

| Task | bx | playwright-cli | @playwright/mcp | agent-browser | chrome-devtools-mcp |
| --- | --- | --- | --- | --- | --- |
| T1 open + observe, 7 local pages | 7 · 494 · 2,023 | 14 · 2,537 · 4,517 | 14 · 2,332 · 678 | 14 · 722 · 771 | 14 · 1,441 · 946 |
| T1 open + observe, 5 public pages | 5 · 3,161 · 4,343 | 10 · 220,730 · 8,033 | 10 · 230,529 · 3,386 | 10 · 33,550 · 5,898 | 10 · 157,881 · 5,464 |
| T2 fixture: log in, add task, verify | 7 · 127 · 1,037 | 9 · 822 · 4,303 | 8 · 730 · 1,194 | 9 · 221 · 467 | 6 · 467 · 1,139 |
| T3 GitHub: find + click Issues | 2 · 877 · 2,637 | 3 · 16,929 · 4,248 | 3 · 13,157 · 2,563 | 4 · 5,966 · 2,932 | 3 · 16,716 · 2,725 |
| T4 Wikipedia: read main text | 2 · 2,777 · 1,005 (gets 7% of it) | 2 · 159,799 · 2,608 | 2 · 197,964 · 1,410 | 1 · 58,159 · 1,644 | 2 · 129,539 · 1,940 |
| T5 httpbin: fill, submit, verify | 8 · 558 · 1,728 | 10 · 1,121 · 4,109 | 5 · 1,052 · 1,072 | 10 · 534 · 870 | 4 · 729 · 1,115 |
| T6 console errors + failed requests | 3 · 569 · 422 | 3 · 373 · 919 | 3 · 368 · 54 | 4 · 13,990 · 198 | 3 · 230 · 132 |

**Table 2. Leanest documented settings.** bx = one `bx do "…"` batch; playwright-cli = `--raw` + `find` / `eval`; @playwright/mcp = `--snapshot-mode none --codegen none` + `browser_find`; agent-browser = `snapshot -i -c` and `find <locator> <action>` (no snapshot); chrome-devtools-mcp = `--slim` (3 tools).

| Task | bx `do` | playwright-cli | @playwright/mcp | agent-browser | cdt `--slim` |
| --- | --- | --- | --- | --- | --- |
| T1, 7 local pages | 7 · 486 · 1,899 | 14 · 1,931 · 4,844 | 14 · 2,268 · 697 | 14 · 740 · 818 | 14 · 467 · 490 (innerText only) |
| T2 | 1 · 177 · 745 | 9 · 434 · 4,287 | 8 · 479 · 1,198 | 7 · 26 · 327 | not run |
| T3 | 1 · 923 · 2,226 | 3 · 424 · 3,831 | 3 · 496 · 2,588 | 3 · 66 · 1,609 | not run |
| T4 | 1 · 2,808 · 739 (7%) | 2 · 27,954 · 2,460 (100%) | 2 · 27,965 · 1,763 (100%) | same as default | 2 · 30,029 · 707 (100%) |
| T5 | 1 · 619 · 1,379 | 10 · 814 · 4,557 | 5 · 866 · 1,127 | 9 · 355 · 584 | not run |
| T6 | 1 · 360 · 326 | 3 · 237 · 990 | 3 · 326 · 37 | 4 · 21,445 · 234 | not run |

**Table 3. Fixed context cost.** chars / tokens (o200k_base, a real BPE tokenizer but OpenAI's, not Claude's: indicative).

| Tool | Always in context | Loaded on first use | On demand |
| --- | --- | --- | --- |
| bx | skill description 532 / 128 | `SKILL.md` 16,891 / 4,551 | `bx help` 9,838 / 2,117 |
| playwright-cli | skill description 208 / 46 | `SKILL.md` 15,696 / 3,760 | 10 reference files 53,596 / 12,996 |
| agent-browser | skill description 1,008 / 215 | stub 3,220 / 676, then mandatory `skills get core` 15,916 / 3,644 | `commands.md` 53,231 / 11,930 |
| @playwright/mcp | 25 tool schemas 18,507 / 3,919 (same with lean flags) | none | none |
| chrome-devtools-mcp | 32 tool schemas 27,774 / 6,187; `--slim`: 3 tools 934 / 210 | optional skill 4,345 / 991 | none |

**How to read these.**
- Tokens are chars/4. The o200k column for every cell is in `W:\junk\bx\eval2\bench\data\summary.tsv`; it runs 1.1x to 1.4x the estimate (bx 1.27x, Playwright 1.1x, agent-browser 1.41x, cdt 1.32x on T1).
- Latency: bx is `bx.exe` called from WSL into a Windows daemon and Windows Chrome 157; the rivals are Linux processes on Linux Chromium 158. Indicative only. Medians over 15 warm runs and 10 cold starts are in part 3.
- Public-page rows are one run each (kept to about 9 loads per site). They are timing-sensitive: MDN's Playwright snapshot was 26,238 chars read at navigate time and 125,114 chars one second later.
- In `@playwright/mcp` 0.0.85 a tool result carries a link to a snapshot file, not the snapshot. I counted the agent's Read of that file as a call (0 ms). `playwright-cli` behaves the same; there I counted a `snapshot` call.
- bx's skill body is the largest of the three CLIs and larger than Playwright MCP's whole tool list. 48% of it is `bx agent`, games, canvas and recording (sections sized in part 3).
- MCP schemas are "always in context" only where the harness loads them up front. This session's harness lists MCP tools by name and fetches schemas on demand (observed, not sized).

---

bench part 2/4: where bx's output is wrong, misleading or drops what an agent acts on (ranked by measured impact, every item reproduced, quotes are verbatim).

**1. `bx console` and `bx net --failed` are not scoped to the page being checked.** On the errors probe page (6 planted problems), `bx console` printed 28 lines; 6 belonged to that page load, 22 (79%) to pages visited earlier. `net --failed` printed 10; 2 were current, 8 (80%) stale, one of them GitHub's. Nothing marks a navigation; stamps are daemon-relative:
```
[error] +94.8s TaskBox: simulated failure                      <- fixture, four pages ago
[pageerror] +533.5s Unexpected token 'o', "not found" is not valid JSON   <- help.html
[error] +542.9s error-probe-1 {code: 42}                       <- the page under test
#314 GET 404 85ms https://github.com/_global-navigation/payloads.json?…
```
An agent running the skill's "verify a fix" trio reports other pages' errors as this page's. Both Playwright tools and chrome-devtools-mcp scope to the current navigation (7 and 7 lines, all current). agent-browser is worse than bx: 506 request lines, 54,569 chars. Files: `W:\junk\bx\eval2\bench\out-main\bx-default\T6-errors-030-console.txt`, `W:\junk\bx\eval2\bench\out-main\bx-default\T6-errors-031-net.txt`, `W:\junk\bx\eval2\bench\out-main\pwmcp-default\T6-errors-167-console.txt`.

**2. Console lines carry no source, and `net` can contradict them.** bx: `[error] +0.6s Failed to load resource: the server responded with a status of 404 (Not Found)`. Which resource? On a fresh daemon that line is the favicon, and `bx net --failed` answers `(none)`; `bx net --all` lists 2 requests, neither the 404. Playwright prints the URL on the same line: `[ERROR] Failed to load resource: … 404 (Not Found) @ http://127.0.0.1:7392/missing-probe.json:1`. bx also drops the origin when only the port differs: `#6 GET ERR 4ms /refused-probe` was a request to `http://127.0.0.1:1/refused-probe`. File: `W:\junk\bx\eval2\bench\data\probe-bx-favicon-tabs.txt`.

**3. `bx text` stops at 8,000 chars with no size, no offset and no way to continue.** Wikipedia's article body is 111,747 chars; bx returned 8,014 and ended `…(truncated)`. 3 of 40 evenly spaced 8-word probes were present (the infobox and the first two sections). `js` is capped at 4,000, so there is no bx call that returns the rest; `text <target>` works only if the agent guesses section targets. playwright-cli `eval` and Playwright MCP `browser_evaluate` returned 40/40 in 27,954 tokens; agent-browser `read` 38/40 in 58,159. Cap: `W:\code\bx\src\protocol.ts:112`. Files: `W:\junk\bx\eval2\bench\data\t4-coverage.json`, `W:\junk\bx\eval2\bench\out-main\bx-default\T4-wiki-010-text.txt`.

**4. An open dialog's words are invisible.** After clicking a row's Delete, bx says `dialog opened` and lists `[811] button "Cancel" (dialog)` / `[812] button "Delete" (dialog)`. Neither `els`, `text` nor `text --md` shows the dialog's title or warning; `text` still prints the page behind it. Playwright's snapshot of the same state: `dialog "Delete Alpha?"` … `paragraph: This permanently deletes the project and its files.` The agent confirms a destructive action without seeing what it confirms. `bx text role:dialog` does return it, but nothing points there. File: `W:\junk\bx\eval2\bench\data\probe-bx-modal.txt`.

**5. `bx open` prints a green check on HTTP 404.** `✓ (untitled) — http://127.0.0.1:7392/nope.html` / `(no interactive elements)`, exit 0. Playwright: `- HTTP status: 404 Not Found`. agent-browser and chrome-devtools-mcp hide it too. Files: `W:\junk\bx\eval2\bench\data\probe-bx-misc.txt`, `W:\junk\bx\eval2\bench\data\probe-rivals-404.txt`.

**6. `--all` does not list all, and the hint says it does.** Hacker News has 226 interactive elements. `bx open` shows 100 and ends `(+126 more — use --all or --filter <text>)` / `…(226 total, list truncated)`. `bx els --all` shows 107 (3,199 chars, the char cap) and ends `(+119 more — use --filter <text>)`. There is no paging, so 119 elements can only be reached by guessing filter words. Wikipedia: 100 of 2,079 shown, all site chrome. File: `W:\junk\bx\eval2\bench\data\probe-bx-hn-els-all.txt`.

**7. The new-tab number in the delta is not the number `bx tab` takes.** `new tab 2 (now active): http://127.0.0.1:7392/help.html`, then `bx tab 2` answers `✗ bad_request: no tab at index 2`; `bx tabs` shows it as `[1] *`. The delta prints a page id (`W:\code\bx\src\argv\format.ts:28`), `tab <n>` takes an index. File: `W:\junk\bx\eval2\bench\data\probe-bx-favicon-tabs.txt`.

**8. Identical names with no context.** modal.html: four rows, bx prints `[1] button "Delete"` four times, and the `ambiguous` error offers the same four with nothing to tell them apart. Playwright and chrome-devtools-mcp print the row text beside each (`generic: Alpha` / `button "Delete"`). agent-browser `snapshot -i` has the same hole as bx. File: `W:\junk\bx\eval2\bench\out-main\bx-default\T1-modal-004-open.txt`.

**9. `<select>` shows neither its options nor its value.** bx: `[813] combobox "Country"`, before and after `✓ selected "Canada" in "Country"`. All three snapshot rivals list the five options and mark the selected one. bx does print the options when the agent guesses wrong (`no option "Atlantis" in "Country"; options: …`), and checkbox state is shown (`(checked, focused)`). File: `W:\junk\bx\eval2\bench\data\probe-bx-select-state.txt`.

**Smaller.**
- Stale title in the delta: after clicking Issues, bx printed `→ https://github.com/microsoft/playwright/issues — GitHub - microsoft/playwright: Playwright is a framework…` (the old page's 150-char title). Playwright MCP got `Issues · microsoft/playwright · GitHub`; playwright-cli was stale too.
- A refused connection is reported as `✗ internal: Error: page.goto: net::ERR_CONNECTION_REFUSED … Call log: [2m  - navigating to …[22m`, exit 3 ("daemon or browser failure"), with raw ANSI codes in the text.
- Console and net keep the newest 30 with no "older entries dropped" line (`W:\code\bx\src\daemon\observe.ts:303`, `:323`).

**What bx got right that rivals got wrong.** All five tools surfaced all six planted problems (console.error, warn, uncaught exception, unhandled rejection, 404 fetch, refused fetch). agent-browser's action replies are `✓ Done` for everything, including a click that navigated; its GitHub click returned before the URL changed and needed the `wait --url` its skill prescribes (re-run, counted in Table 1). chrome-devtools-mcp prints `error-probe-1 [object Object]` where bx and Playwright print `{code: 42}`.

---

bench part 3/4: where bx is leaner, where it is fatter, how the rivals differ in kind, and latency.

**Where bx is leaner (measured).**
- First look at a real page. Five public pages: bx 3,161 tokens in 5 calls; agent-browser 33,550; chrome-devtools-mcp 157,881; Playwright 220,730 to 230,529, in 10 calls each. One Wikipedia observation is 129,539 to 197,964 tokens in the rivals' default path against bx's 773. The rivals dump the whole accessibility tree; bx stops at 100 elements / 3,200 chars.
- Action replies. bx `fill` answers in 2 lines (about 20 tokens) and `click` says what changed: `→ http://…/#/tasks — TaskBox` / `dom +14 −7`, `dialog opened`, `⚠ console: TaskBox: simulated failure`. T2 is 127 tokens over 7 calls. Playwright wraps every reply in `### Ran Playwright code` + a page block + a snapshot link (80 to 110 tokens, then a re-read to see the result): 730 to 822 tokens. agent-browser answers `✓ Done` and tells the agent nothing, so its loop re-snapshots.
- No snapshot before acting. bx targets visible text, so T3 is `open` + `click Issues` (2 calls). Every rival needs a snapshot or a find first (3 to 4 calls).
- Verification with an exit code. `bx expect text "…"` is 12 tokens and exit 0/1. Rivals verify by reading a new snapshot (150 to 800 tokens) or `find`.
- Batching. `bx do` ran all of T2 in 1 call, 745 ms, and T5 in 1 call. No rival batches dependent steps without the agent writing Playwright code (`run-code`, `browser_run_code_unsafe`).
- Reading a list page. `bx text` on Hacker News returned all 30 stories in 4,215 chars (about 1,050 tokens); Playwright's snapshot of the same page is 12,388 tokens.

**Where bx is fatter (measured).**
- Every `open` prints up to 100 elements whether or not the task needs them. On T3, 808 of bx's 877 tokens are the unrequested GitHub element list; playwright-cli `--raw goto` + `find "Issues"` + `click` reads 424, agent-browser `find role link click --name Issues` reads 66. On T4 the agent pays 773 tokens of Wikipedia chrome links before it can ask for text. Two truncation lines print where one would do.
- T6: 569 tokens against 230 (chrome-devtools-mcp) and 368 (Playwright MCP), all of the difference being stale history (part 2, item 1).
- Calls on a form: T5 is 8 bx calls against 4 (chrome-devtools-mcp `fill_form`) and 5 (Playwright MCP `browser_fill_form`). `bx do` closes that to 1, but the skill gives `do` one table row.
- Fixed cost: `SKILL.md` is 4,551 tokens. By section: `bx agent` 19%, canvas and games 18%, recording 7%, clean-up 10%, hand-driving 27%, notes 11%.
- Process cost from WSL: 69 ms per call before any browser work (below).

**How the rivals differ in kind.**
- Playwright (CLI and MCP): one observation is the whole page as an ARIA tree in YAML: text, structure, link targets, select options, dialog titles, state. It is written to a file and linked, so an agent can grep or partially read it. `find` returns matches with their ancestors. Every result carries URL, title, HTTP status and console counts.
- chrome-devtools-mcp: a flatter tree with `uid`s; console and network lists are per-navigation, paged, with ids to drill into (`get_network_request`). 32 tools, 6,187 tokens up front.
- agent-browser: `snapshot -i` is the closest thing to bx's `els` (interactive only), plus headings, option lists and `checked=false`. `read` returns the whole page as text with no cap (232,636 chars for Wikipedia, twice the article, because nav chrome is included). Actions say nothing.
- bx: an interactive-only list plus a delta after each action. It is the only one that reports what an action changed, and the only one that caps every read.

**One call there, several here; and the reverse.**
- Rival one call, bx several: fill a whole form (`fill_form`: 1 vs 6); page text + controls + state in one observation (bx needs `els`, `text`, and `text role:dialog`); a long article in full (1 `eval` or `read`; bx cannot, part 2 item 3); console lines with their source URL.
- bx one call, rivals several: navigate + observe (`open`: 1 vs 2 in these versions); act by text with no prior snapshot; `--then` / `--until` / `expect`; a whole flow in `bx do`; knowing an action navigated, opened a dialog or a tab without looking again.

**Latency.** Median ms, 15 warm runs on a local page; cold = no daemon or browser to first page, 10 runs. `W:\junk\bx\eval2\bench\data\latency.json`.

| | bx.exe (WSL to Windows) | playwright-cli | @playwright/mcp | agent-browser | chrome-devtools-mcp |
| --- | --- | --- | --- | --- | --- |
| Cold start to first page | 1,430 | 1,002 | 767 | 953 | 1,011 |
| Navigate | 253 | 384 | 52 | 62 | 123 |
| Observe (els / snapshot) | 74 | 353 | 9 | 49 | 5 |
| Click | 144 | 885 | 543 | 66 | 234 |
| Fill | 145 | 359 | 9 | 49 | 217 |
| Eval | 77 | 851 | 507 | 46 | 206 |

- bx's floor is 69 ms (`bx status`). The daemon's own time for `els` is 2 to 5 ms (`--json` `ms`, 5 runs), so about 95% of a read is process start and interop. Inside `bx do`, each extra `els` costs 1.9 ms (1 command 126 ms, 11 commands 145 ms).
- Playwright MCP's click and eval sit on a fixed 500 ms settle (`--timeout-settle` default); chrome-devtools-mcp about 200 ms. bx's adaptive settle (144 ms click) beats both. agent-browser is fastest and does not settle or report.
- playwright-cli starts Node on every call: 350 ms floor.
- bx cold start is on an existing profile, after `bx stop` and a 700 ms pause.

---

bench part 4/4: corrections, versions, what was not measured, background jobs, scripts and data.

**Corrections to parts 1 and 2.**
- Part 1 says "all 30 task checks passed". It is 27 (9 tool-modes x T2, T3, T5). 25 passed in the main run; agent-browser's two T3 checks failed there (URL read before the click's navigation landed) and passed in the re-run with `wait --url`, which is what Table 1 counts.
- Part 2 item 1 says Playwright and chrome-devtools-mcp returned "7 and 7 lines". playwright-cli and chrome-devtools-mcp returned 7; Playwright MCP at level `warning` returned 6 of its 7. All were from the current page.

**Versions.**
- bx 0.1.0 at `4c49cc8`, `bx.exe` front door, daemon on Windows, Chrome 157 headless (user agent echoed by httpbin).
- `@playwright/cli` 0.1.24 and `@playwright/mcp` 0.0.85 (both on playwright-core 1.66.0-alpha-1794252756000).
- `agent-browser` 0.42.0 (native linux-x64 binary; its postinstall did not run and was not needed).
- `chrome-devtools-mcp` 1.12.0, run with `--no-usage-statistics --no-performance-crux`.
- Rivals' browser: Chromium 158.0.8127.18 (Playwright build 1254) from `/home/dested/.cache/ms-playwright`, headless; nothing downloaded.
- `@modelcontextprotocol/sdk` 1.32.2, `gpt-tokenizer` 4.1.1 (o200k_base), Node 24.21.0.
- No fifth rival added. npm weekly downloads, read 2026-11-09 from api.npmjs.org: `@playwright/mcp` 10.2 M, `@browserbasehq/stagehand` 2.9 M, `agent-browser` 2.5 M, `chrome-devtools-mcp` 1.9 M, `@playwright/cli` 1.8 M; the next (`@browsermcp/mcp`) 45 k. Stagehand needs a model in the loop, which the rules exclude.

**Not measured, and why.**
- Anything with a model in the loop: whether an agent actually picks these call sequences, how often it re-snapshots, turns, billed tokens, dollars. The tasks are scripted; token counts are what each call returns, not what a session bills.
- Claude's tokenizer. Tokens are chars/4 plus OpenAI's o200k_base.
- What the harness does with a 198,000-token tool result (truncate, spill to a file, refuse). The rivals' real cost on big pages depends on it.
- Like-for-like latency. bx ran through WSL interop on Windows Chrome 157, the rivals on Linux Chromium 158. bx from a Windows shell (the skill says about 25 ms) was not run.
- Public pages more than once: one run per tool-mode, so no variance. chrome-devtools-mcp `--slim` was run for T1 (local) and T4 only; its T2, T3, T5, T6 would be agent-authored JavaScript.
- T4 coverage for the snapshot-style outputs is understated: they scored 15 to 16 of 40 probes because links split sentences across nodes. They contain the article, in fragments.
- help.html's support code never loads on my static server (`/api/code` is 404 there), the same for every tool. The popup-and-return task was not scored.
- Screenshots, canvas, recording, flows, `bx agent`, shadow DOM, iframes: out of the brief's tasks.
- Whether items 1 to 9 in part 2 are known issues: I checked only that `W:\code\bx\plans\2026-10-12-audit-implementation.md` and `W:\code\bx\plans\2026-10-12-speed-research.md` do not mention them.

**Background jobs: all stopped, verified** (no matching Linux process, nothing listening on 7392, no `eval2-bench` run file).
- bx daemons, profiles `eval2-bench-1` (first port 52707), `eval2-bench-2` (50283), `eval2-bench-3`: stopped with `bx stop`. Profiles left for `bx gc`.
- Static server on port 7392: pids 1064291 and 1090394, plus one short restart for the last probe; killed.
- playwright-cli session `default` (first browser pid 1078436): closed; `playwright-cli list` shows no browsers.
- agent-browser sessions `eval2-bench` and `eval2-bench-lat`: closed.
- MCP servers (`playwright-mcp`, `chrome-devtools-mcp`): about 30 short-lived stdio children, each closed by its script.

**Scripts** (all in `W:\junk\bx\eval2\bench\`).
- `W:\junk\bx\eval2\bench\run.mjs` (the bench; `--only`, `--local`, `--tag`)
- `W:\junk\bx\eval2\bench\lib.mjs` (CLI runner, stdio MCP client, recorder, tokenizer)
- `W:\junk\bx\eval2\bench\ab-t3.mjs`, `W:\junk\bx\eval2\bench\summarize.mjs`, `W:\junk\bx\eval2\bench\latency.mjs`, `W:\junk\bx\eval2\bench\schemas.mjs`, `W:\junk\bx\eval2\bench\fixed.mjs`, `W:\junk\bx\eval2\bench\t4.mjs`
- `W:\junk\bx\eval2\bench\probes.sh`, `W:\junk\bx\eval2\bench\probe-modal.mjs`, `W:\junk\bx\eval2\bench\probe-404.mjs`
- `W:\junk\bx\eval2\bench\serve.mjs`, `W:\junk\bx\eval2\bench\pages\errors.html` (the six-problem probe page), `W:\junk\bx\eval2\bench\pages\ok.json`

**Data.**
- `W:\junk\bx\eval2\bench\data\summary.tsv` and `W:\junk\bx\eval2\bench\data\summary.json` (Tables 1 and 2, with o200k)
- `W:\junk\bx\eval2\bench\data\t1-pages.tsv` (T1 per page)
- `W:\junk\bx\eval2\bench\data\rows-main.json`, `W:\junk\bx\eval2\bench\data\rows-abt3.json` (every call: command, chars, tokens, ms, exit, output file)
- `W:\junk\bx\eval2\bench\data\checks-main.json`, `W:\junk\bx\eval2\bench\data\checks-abt3.json`
- `W:\junk\bx\eval2\bench\data\fixed-context.json`, `W:\junk\bx\eval2\bench\data\schemas.json`, and the four `W:\junk\bx\eval2\bench\data\schema-*.json` tool lists
- `W:\junk\bx\eval2\bench\data\latency.json`, `W:\junk\bx\eval2\bench\data\t4-coverage.json`
- `W:\junk\bx\eval2\bench\data\npm-downloads-2026-11-09.txt`
- Probes named in part 2: `W:\junk\bx\eval2\bench\data\probe-bx-modal.txt`, `W:\junk\bx\eval2\bench\data\probe-bx-select-state.txt`, `W:\junk\bx\eval2\bench\data\probe-bx-misc.txt`, `W:\junk\bx\eval2\bench\data\probe-bx-favicon-tabs.txt`, `W:\junk\bx\eval2\bench\data\probe-bx-tabs.txt`, `W:\junk\bx\eval2\bench\data\probe-bx-hn-els-all.txt`, `W:\junk\bx\eval2\bench\data\probe-bx-hn-text.txt`, `W:\junk\bx\eval2\bench\data\probe-bx-json-ms.txt`, `W:\junk\bx\eval2\bench\data\probe-rivals-404.txt`
- Raw output of all 338 calls, one file each: `W:\junk\bx\eval2\bench\out-main\` (one folder per tool-mode) and `W:\junk\bx\eval2\bench\out-abt3\`

**Files changed.** Only inside `W:\junk\bx\eval2\bench\` (251 MB, mostly `node_modules`). Outside it: the three bx profiles and their logs under `C:\Users\dested\.bx\`, created by bx itself. No edits to bx or any repo, no git writes. None of the files or folders the blind rule names was opened.

**For the lead.**
- The raw T5 outputs (`W:\junk\bx\eval2\bench\out-main\` files named `T5-httpbin-*`) contain this machine's public IP, because httpbin echoes it. Don't publish them raw.
- `W:\junk\bx\eval2\bench\out\` and `W:\junk\bx\eval2\bench\data\rows-t-*.json` are trial-run leftovers; the hook denied my recursive delete, so they are still there. Ignore or delete them.

---

