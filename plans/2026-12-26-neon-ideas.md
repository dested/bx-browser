# What Gemini 4 Neon would do next with bx

Status: done for what Sal approved (ideas 2, 3 and 4, and the first two removals; board #1344). Ideas 5, 6 and 7 wait for
a yes. Asked on 2026-12-26, after its audit of board #1335 (verdict: holds). Neon read the code only; it ran
nothing. The verdicts here are Claude's, from running bx. Neon's own report follows, unedited.

## Its ideas, checked

| # | Idea | Verdict |
|---|---|---|
| 1 | Failed requests in every action's answer | Already there: a click whose request gets a 500 prints Chrome's console error for it. Only the status-in-one-line form is new |
| 2 | `open --until / --js / --idle / --then` | **Built.** `open` ignores them silently today; fixed sleeps are in 44% of bx turns |
| 3 | `bx check`: overflow, clipped text, broken images as text | **Built**, with smaller phone screenshots. Its second half is a plain yes: a phone screenshot is 1024x2216, 3.5 times a desktop one |
| 4 | `bx run` for many flows, in parallel, with JSON | **Built**, with `--strict`. Yes, as one runner in place of Game Creators Club's own. Failing on a 404 or a cancelled popup needs `--strict` first |
| 5 | Unknown options are an error | Yes, but it breaks calls that pass ignored ones, so Sal decides. Done for `snap` and `open` where one became a file name or an address |
| 6 | `--frame` on js, wait, text, snap; `js --out <file>` | Yes |
| 7 | A `bx.json` per repo: profile, address, ready signal | Later: expiry already handles the profiles |

Removals: `bx agent` (agree; Sal decides), `els --diff` (agree), `bx do` (the skill now teaches `&&`: 160 ms against
890 ms for three commands in WSL), the old bench (agree).

## Its bugs

- Fixed in 6e4239d: 1, 2 (snap, open), 3, 4, 5 (record distill), 6, 7, 9, and the click check's gaps.
- Didn't reproduce: 8 (scrollbars, native pickers). An open picker is now left out of the check anyway.
- Still open, not checked: 10 (`bx js -` with a flag after it, or bytes that aren't UTF-8), 11 (`install-skill` from
  WSL), 12 (whose page an error is after a download or a restored back page), 13 (`fill` by label inside a frame),
  `upload` paths in a distro not named `sal`, `wait --js --poll`, `drive --until` on DOM nodes.

---

## Best ideas

First, on the known open idea: **yes, run daemons from an installed copy instead of straight from `W:\code\bx\src`.** `W:\code\bx\cliffnotes.md:135` documents two outages already (2026-12-16 and 2026-12-25) where a mid-edit working tree broke every other project's daemon. Stage a verified build into `~/.bx/runtime/` (atomic pointer swap after `tsc` passes) and keep `BX_DEV=1` to run from the repo while hacking on bx itself.

Here are the 7 highest-value changes beyond that, ranked by impact on true short answers, fewer commands/tokens, trust in flows/reports, and keeping the codebase simple.

---

### 1. Surface failed network requests in every action reply (and on `open`)

- **Today / what goes wrong:** `W:\code\bx\src\daemon\session.ts:1525-1536` reports `consoleErrors` on `ActionResult`, but **never reports failed XHR/fetch requests** triggered by that action. In Sal's React + tRPC stack, clicking `"Save"` when `POST /trpc/invoices.save` returns HTTP 500 or 401 prints `✓ clicked "Save"` and `dom +1 −0`. Unless the agent runs a separate `bx net --failed` after every action, it reports a broken mutation as verified.
- **What to build:** Track a `netMark = this.buffers.net.length` alongside `markConsole` in `runOn` (`W:\code\bx\src\daemon\session.ts:1465`) and `openOn` (`W:\code\bx\src\daemon\session.ts:1637`), and attach up to 5 new failed `xhr`/`fetch` requests from that tab to `ActionResult.netErrors` and `OpenResult.netErrors` (with their `netBody` id so the agent can inspect the response in one command).

```
$ bx click "Save"
✓ clicked "Save"
dom +1 −0
⚠ net: #14 POST 500 42ms /trpc/invoices.save
```

- **What it could break:** Additive field on `ActionResult` / `OpenResult` (`W:\code\bx\src\protocol.ts`). Any test asserting exact stdout of a click that intentionally triggers a 4xx/5xx fetch would see the new `⚠ net:` line; clean actions print zero extra bytes.
- **How to prove it helped:** Add a fixture button in `W:\code\bx\fixtures\app\answers.html` whose click triggers a 500 `fetch` caught silently by JS, assert the `⚠ net:` line appears in `W:\code\bx\tests\answers.test.ts`, and measure in a rerun of `mine3.ts` whether standalone `bx net --failed` follow-up calls drop.

---

### 2. Add ready-waiting (`--until`, `--js`, `--idle`) and `--then` to `bx open`

- **Today / what goes wrong:** Fixed sleeps or `wait <ms>` still appear in **44.3% of all bx turns** (`W:\code\bx\plans\2026-12-25-bx-evaluation-opus56.md:36`). `bx open` returns at `domcontentloaded` + 150 ms URL quiet (`W:\code\bx\src\daemon\session.ts:1639-1677`) and ignores every option passed to it (`W:\code\bx\src\argv\verbs.ts:375-386`). On Vite/React SPAs and canvas apps, the bundle has not hydrated yet, so `open` prints a loading shell (whose element list was discarded in 56% of opens in `W:\code\bx\plans\2026-11-09-bx-evaluation-report.md:54`), and the agent follows with `sleep 2 && bx els` or `bx wait 2000 && bx js ...`.
- **What to build:** Give `open` (and `b.open(url, opts)` in `W:\code\bx\src\flows\api.ts:209`) `--until <text>`, `--js <expr>`, `--idle`, `--timeout <ms>`, `--accept`/`--answer`, and `--then els|text|snap|none` (default `els`, matching today). Wait on the ready condition *before* scanning `els` or taking the `--then` observation.

```
$ bx open http://localhost:7421/orders --until "Orders" --then text
✓ Acme — Orders — http://localhost:7421/orders

Orders
#1042  Globex  $420.00  Paid
```

```
$ bx open http://localhost:7421/game --js "window.__game?.ready" --then none
✓ Game — http://localhost:7421/game
```

- **What it could break:** Nothing for callers that pass only `bx open <url>` (default stays `--then els`). Raising the default `open` deadline when `--timeout` is set already works via `deadlineFor` (`W:\code\bx\src\argv\parse.ts:166`) once `open` carries `timeoutMs`.
- **How to prove it helped:** Measure the `open` → `sleep`/`wait <ms>` rate in `mine3.ts` / `agg2.ts` after one month; the 44.3% fixed-sleep rate should drop sharply on interactive sessions.

---

### 3. Add `bx check` (zero-vision layout, asset, and house-rule audit) and cap screenshot height

- **Today / what goes wrong:** **56% of screenshot turns** are followed by a turn that only reads the image (`W:\code\bx\plans\2026-12-25-bx-evaluation-opus56.md:37`), and images cost **~5× all of bx's text combined** (`W:\code\bx\plans\2026-11-09-bx-evaluation-report.md:25`; plus 507 manual `getBoundingClientRect`/`getComputedStyle` `js` calls). Worse, `capture()` (`W:\code\bx\src\daemon\session.ts:2204-2219`) only caps `width <= 1024`, never height — so `bx viewport phone` (`390x844 @ 3x`) produces a **1024×2216 px** PNG (~3.5× the pixels of a 1024×640 desktop snap; `W:\code\bx\tests\answers.test.ts:212-214`).
- **What to build:**
  1. `bx check [--at desktop,phone] [--rules]`: one in-page pass (~10 ms) that reports mechanical visual/health failures as text and exits 1 if any are found: horizontal overflow (`scrollWidth > innerWidth`), clipped text (`scrollWidth > clientWidth` without intentional ellipsis or vertical clipping), broken `<img>` (`complete && naturalWidth === 0`), overlapping visible siblings, tiny touch targets (`< 44x44` in touch mode), console errors and failed network requests on this page, plus with `--rules` Sal's design checks (headings ending in `.`, `.dark` / `prefers-color-scheme` CSS rules). `--at desktop,phone` runs at each viewport and restores the prior viewport on exit. Also expose `b.check()` in `FlowContext`.
  2. In `capture()`, bound both width and height (e.g. `maxEdge` / max area matching `1024×1024` for viewport snaps, and seed `this.snapPixels` from `view.dpr` in `applyView` at `W:\code\bx\src\daemon\session.ts:2672` so the first snap after `bx viewport` doesn't capture twice).

```
$ bx check --at desktop,phone
desktop (1280x800): ✓ ok (0 console errors, 0 failed requests)
phone (390x844 at 3x, touch): ✗ 3 issues
  overflow  page scrollWidth 432px > 390px (+42px); widest: table.invoices (416px)
  image     broken <img alt="Logo" src="/logo.svg"> (0x0)
  tap       button "×" is 24x24px (< 44px)
```

- **What it could break:** `bx snap` on `viewport phone` will return a smaller PNG (e.g. ~473×1024 instead of 1024×2216), which requires updating the `expect(shot.width).toBeGreaterThan(1000)` assertion in `W:\code\bx\tests\answers.test.ts:214`. `bx check` is a new verb and breaks nothing.
- **How to prove it helped:** Compare image reads per 100 bx turns and mean image pixels in `mine3.ts`, plus unit-test `bx check` against a fixture with intentional overflow, broken image, and clipped text.

---

### 4. Make `bx run` a real, trustworthy test runner (multi-file, `--parallel`, `--json`, inline `-`, strict defaults)

- **Today / what goes wrong:** **97% of daemon traffic** (913,384 of 945,240 journal commands) is flows (`W:\code\bx\plans\2026-12-25-bx-evaluation-opus56.md:45`), yet `bx run` (`W:\code\bx\src\flows\runner.ts:80-136`) only takes one file, ignores `--json` and `--deadline` (`W:\code\bx\src\cli.ts:146-156`), has no parallelism, and lets a flow **PASS** even when:
  - `b.open(url)` got HTTP 404 or 500 (`W:\code\bx\src\flows\api.ts:209-211` ignores `status`),
  - an uncaught `pageerror` or failed API request fired (unless the flow manually called `expectNoConsoleErrors()`),
  - an unhandled `confirm()` was silently cancelled (`W:\code\bx\src\flows\api.ts:163` only prints a note and continues).
  Meanwhile, 295 hand-written Playwright scripts exist just to loop over URLs or run a short multi-step check (`W:\code\bx\plans\2026-11-09-bx-evaluation-report.md:69`).
- **What to build:**
  1. `bx run <file|dir|glob...> [--parallel <n>] [--json]` — runs flows in one Bun process, each on its own pinned tab (which `FlowContext` already does), printing a compact suite table and exit 1 if any fail.
  2. `bx run -` — reads an inline TS snippet from stdin with `b` in scope (code mode on the typed `FlowContext`), replacing multi-turn Bash loops and ad-hoc Playwright scripts.
  3. Trustworthy flow defaults: fail `b.open` on HTTP `>= 400` unless `{ allowStatus: true }`; fail a step on an unhandled cancelled `confirm`/`prompt` unless `{ cancel: true }`; append a warning (or fail with `--strict`) on uncaught `pageerror` / 5xx XHR during the flow.

```
$ bx run flows/ --parallel 4
✓ login           412ms (5 steps)
✓ checkout        890ms (9 steps)
✗ invoices-404    215ms — open /invoices: HTTP 404 (pass { allowStatus: true } if expected)
2 passed, 1 failed (940ms)
```

- **What it could break:** Existing flows in Game Creators Club (186 flows) that intentionally open a 404 page or trigger an unaccepted `confirm()` would start failing until updated with `{ allowStatus: true }` / `{ cancel: true }` — worth flagging to Sal or gating behind `--strict` first, then flipping the default after one dry run over GCC's suite.
- **How to prove it helped:** Run GCC's flow suite through `bx run flows/ --parallel 4 --json`, compare wall time and process-spawn count, and check how many real silent errors (404s, cancelled confirms, `pageerror`s) surface across existing flows.

---

### 5. Enforce strict CLI flag parsing + collapse verb definitions into one table

- **Today / what goes wrong:** `W:\code\bx\src\argv\verbs.ts` splices known flags with `takeFlag`/`takeOption` and **never rejects leftover unknown flags**. Today:
  - `bx snap --out shot.png` writes a PNG file literally named `--out` into the repo root (`W:\code\bx\src\argv\verbs.ts:606-625`),
  - `bx click "Delete" --confirm` silently ignores `--confirm`, cancels the dialog, and exits 0 (`W:\code\bx\src\argv\verbs.ts:400-409`),
  - `bx open http://localhost:7421 --until "Ready"` silently ignores `--until` (`W:\code\bx\src\argv\verbs.ts:375-386`),
  - `bx wait --js "window.ready" --poll 50` silently ignores `--poll` even though `protocol.ts:206` and `session.ts:2044` support it (`W:\code\bx\src\argv\verbs.ts:460-476`),
  - `extractGlobals` (`W:\code\bx\src\argv\parse.ts:53-117`) has no `--` separator, so `bx fill Search "--json"` eats `"--json"` as a global flag and fails with `usage: bx fill <target> <value>`.
  On maintainability, adding `upload` touched 27 files (`W:\code\bx\plans\2026-12-25-bx-evaluation-opus56.md:88`), and `LOCAL_VERBS` / `usage.ts` / `verbs.ts` / `Program.cs` drift repeatedly (e.g. dead `"bench"` in `LOCAL_VERBS`).
- **What to build:**
  1. Add `--` end-of-options support in `extractGlobals` and `verbs.ts`, and reject any unrecognized `-*` token or excess positional arg with exit 2 plus the verb's valid flags. Wire `--poll` on `bx wait --js`.
  2. Define every served verb's name, flags, positional arity, one-line help, and `Cmd` builder in one declarative table in `src/argv/registry.ts` so `verbs.ts`, `usage.ts`, and strict flag validation all read from one source.

```
$ bx snap --out shot.png
✗ unknown option "--out" for snap — valid: [path] [--full] [--el <target>] [--jpeg] [--quality <n>] [--stable]
```

- **What it could break:** Any existing shell script or habit that passes a stray ignored flag (like `bx open url --then els` or `bx console --errors`) will now exit 2 instead of silently doing the wrong thing. That is the point, and a quick grep across `~/.bx/journal/*.jsonl` can list any affected calls beforehand.
- **How to prove it helped:** Add negative parser tests in `W:\code\bx\tests\argv.test.ts` for unknown flags, `--` escaping, and excess args across every verb, and verify `usage.ts` is generated from (or checked against) the registry.

---

### 6. Add `--frame <target>` (on `js`, `wait --js`, `text`, `snap`) and `js --out <file>`

- **Today / what goes wrong:** `js` is bx's **#1 verb** (18,425 of 69,917 invocations in `W:\code\bx\plans\2026-11-09-bx-evaluation-report.md:35`). Agents ran `js > file` **1,510 times** to work around the 4,000-char cap (including slicing an 823 KB payload in 100 KB chunks), and wrote **793 manual `iframe.contentWindow` hacks** (`W:\code\bx\plans\2026-11-09-bx-evaluation-report.md:51-52`). Even though `els` and `click` pierce same-origin iframes (`W:\code\bx\src\daemon\distill.ts:227`), `js`, `wait --js`, `text`, and `snap` cannot target an iframe.
- **What to build:**
  1. `bx js --out <file> <expr | - | @file.js>`: evaluates in the page with a high cap (e.g. 50 MB), writes raw JSON directly to `<file>` (translated via `callerFile` for WSL), and prints one line with the path and byte size.
  2. `--frame <target>` (iframe name, title, `src` substring, `@ref`, or selector) on `js`, `wait --js`, `text`, and `snap`: resolves the iframe via `resolveTarget` and runs against `frame.evaluate` / `frame.locator` (works for cross-origin iframes too via Playwright `Frame`, which `contentWindow` cannot touch).

```
$ bx js --out /tmp/state.json "window.__studio.getState()"
saved /tmp/state.json (184 KB)

$ bx js --frame "preview" "window.__game.score"
42
```

- **What it could break:** Nothing — both flags are strictly additive. Make sure `--out` goes through `callerFile` and `pathsForCaller` (`W:\code\bx\src\argv\paths.ts`) so WSL callers get Linux paths back.
- **How to prove it helped:** Unit/live test in `W:\code\bx\tests\answers.test.ts` (including a cross-origin/srcdoc iframe and a >100 KB JSON dump), and track `contentWindow` and `js >` redirects in the next `mine3.ts` run.

---

### 7. Add optional per-repo `bx.json` defaults (`profile`, `baseUrl`, `ready`, `viewport`)

- **Today / what goes wrong:** Agents invented **498 new profiles in 6.6 weeks** across 70 projects (834 profiles, 86 GB total; `W:\code\bx\plans\2026-12-25-bx-evaluation-opus56.md:72`), despite `W:\code\bx\skill\SKILL.md:19` telling them to reuse one profile per project. Profile expiry deletes the mess 14 days later, after it already wasted cookies, Chrome cold-starts, and disk space. Agents also re-discover dev ports and ready signals every session.
- **What to build:** Walk up from `cwd` (stopping at `.git` or home) for an optional `bx.json`:
  ```json
  {
    "profile": "myapp",
    "baseUrl": "http://localhost:7421",
    "ready": "window.__app?.ready",
    "viewport": "desktop"
  }
  ```
  - When `--profile` and `--chrome` are omitted, default to `bx.json`'s `profile` (still `"default"` when no `bx.json` exists).
  - When `bx open /orders` starts with `/`, resolve against `baseUrl`.
  - When `bx open` has no explicit `--until`/`--js`/`--idle` and `ready` is set, wait on `ready` automatically.
  - `Program.cs` (`Locate` at `W:\code\bx\dotnet\bx\Program.cs:111`) reads `bx.json` in `cwd` (or walks up) when neither `--profile` nor `--chrome` is passed so the fast path still hits the right daemon without falling back to Bun.

```
$ bx open /orders
✓ Acme — Orders — http://localhost:7421/orders
...
```

- **What it could break:** Nothing in repos without `bx.json`. In a repo that adds `bx.json`, a script omitting `--profile` will switch from `"default"` to the repo's profile (usually desired, and `--profile default` overrides it). Note: avoid reading `bx.json` when running `bx --chrome`.
- **How to prove it helped:** Add `bx.json` to 3–5 active projects (including Game Creators Club) and compare new profiles created per week and `open`→`sleep` turns against the 12-25 baseline.

---

## Remove

1. **`bx agent` and the entire `src/agent/` subsystem** (`W:\code\bx\src\agent\driver.ts`, `W:\code\bx\src\agent\tools.ts`, `W:\code\bx\src\agent\pricing.ts`, `W:\code\bx\src\agent\env.ts`, `W:\code\bx\skill\topics\agent.md`, `@anthropic-ai/claude-agent-sdk` in `W:\code\bx\package.json:31`).
   - **Evidence:** **37 runs vs 10,056 hand-driven turns** in 6.6 weeks (0.37%), with a **32% failure rate** (12/37) vs 5.2% hand-driven (`W:\code\bx\plans\2026-12-25-bx-evaluation-opus56.md:35, 67`). It is 2,237 lines of code, caused the API-key billing bug, requires hand-maintaining `pricing.ts`, and duplicates every verb in `tools.ts` (846 lines) where it has *already* drifted again after the 12-25 fixes (`bx_open` ignores `dialogs` at `tools.ts:346`; `bx_click` has `accept` but no `answer` at `tools.ts:392`; `bx_press` has neither at `tools.ts:449`; `bx_viewport` and `bx_net` don't exist).
   - `W:\code\bx\decisions.md:10` kept it mainly for `--save` flow synthesis. Keep `W:\code\bx\src\flows\synthesize.ts` (178 lines) and expose `bx flow save <name>` directly on the daemon's `actionLog` so you can synthesize flows from normal driving without carrying the Agent SDK.

2. **`els --diff`** (`W:\code\bx\src\daemon\resolve.ts:49, 276-312`, `W:\code\bx\src\daemon\distill.ts:860-870`, `W:\code\bx\src\argv\format.ts:163-177`).
   - **Evidence:** **0 uses** in 5.7 weeks (`W:\code\bx\plans\2026-11-09-bx-evaluation-report.md:38`). It adds per-tab `seen` state, forces a full-DOM scan (`limit: 0`) even without `--all`, and currently double-prints its summary line — once at the top in `format.ts:169` (`diff: +N ~M −K`) and again at the bottom in `distill.ts:865` (`(diff: N added, M changed, K removed)`) — which nobody noticed because nothing calls it.

3. **`bx do`, `bx -`, `--keep-going`, and `W:\code\bx\src\script.ts`** (plus `runBatch` in `W:\code\bx\src\cli.ts:399-430`).
   - **Evidence:** `--keep-going` had **0 uses** (`W:\code\bx\plans\2026-11-09-bx-evaluation-report.md:38`). `bx do` existed solely to amortize Bun's ~70 ms process startup (`W:\code\bx\decisions.md:279`). Now that both Windows (`dist/bx.exe`) and WSL (`dist/linux/bx`) have a ~2 ms native front door, `"do"` and `"-"` are in `LocalVerbs` (`W:\code\bx\dotnet\bx\Program.cs:37`) — so in WSL, `bx do "a; b; c"` bounces through WSL interop → `bx.exe` → Windows Bun (~250–500 ms) and is **slower** than plain `bx a && bx b && bx c`, while requiring a custom shell-word tokenizer (`script.ts`) that disagrees with bash quoting. Replace `bx do` with `&&` in `SKILL.md` (and `bx run -` if inline multi-step scripts are wanted).

4. **The saturated `src/bench/` harness and stale `bench-results.json`, plus dead `"bench"` in `LOCAL_VERBS` and unused `site/src/data/skill-source.ts`.**
   - **Evidence:** `W:\code\bx\src\bench\agentSuite.ts` (634 lines) + `W:\code\bx\src\bench\pages\` exist only for `bx agent` and saturated at 12/12 (`W:\code\bx\plans\2026-11-09-bx-evaluation-report.md:94`); `bench-results.json` is from 2026-08-07 (reporting 188 ms click median vs ~4 ms today). `"bench"` is listed in `LOCAL_VERBS` at `W:\code\bx\src\argv\parse.ts:147` and `W:\code\bx\dotnet\bx\Program.cs:37`, yet `W:\code\bx\src\cli.ts` has no `case "bench"` at all (`bx bench` prints `unknown command "bench"`). `W:\code\bx\cliffnotes.md:292` also notes `site/scripts/gen-skill.ts` → `src/data/skill-source.ts` is unused (not checked inside `site/`).

---

## Bugs and wrong answers

1. **`bx expect not-visible` (and `b.expectNotVisible`) gives a silent FALSE PASS on any `@ref`, `testid:`, `label:`, `role:`, `text:`, or `aria-label` target** — **Certain**
   - **Where:** `W:\code\bx\src\daemon\session.ts:2122-2140` (contradicting `W:\code\bx\src\argv\usage.ts:53, 75` and `W:\code\bx\skill\topics\flows.md:14-18`).
   - **Trigger:** `bx expect not-visible testid:spinner`, `bx expect not-visible @4`, `bx expect not-visible role:dialog`, or `bx expect not-visible "Close"` on `<button aria-label="Close">`.
   - **What happens:** `evaluateExpect` never calls `resolveTarget`. Anything not starting with `#`, `.`, `[`, `//`, `css=`, `xpath=` goes straight to `page.getByText(cmd.value)`. No element has literal text `"testid:spinner"` or `"@4"`, so `waitFor({ state: "hidden" })` succeeds immediately and returns **`✓ expect not-visible ...` (exit 0) while the element is visible on screen**. `expect visible` with the same targets always false-fails.

2. **`bx snap` with any unknown flag writes a PNG file literally named after the flag** — **Certain**
   - **Where:** `W:\code\bx\src\argv\verbs.ts:606-625`.
   - **Trigger:** `bx snap --out shot.png` or `bx snap --viewport phone`.
   - **What happens:** Unknown flags aren't stripped or rejected, so `raw = args[0]` is `"--out"` (or `"--viewport"`). `snap` writes a PNG file named `W:\code\<repo>\--out` into the working directory and exits 0. Similarly, `bx open --until "Ready" http://localhost:7421` (`W:\code\bx\src\argv\verbs.ts:375`) treats `"--until"` as the URL and navigates to `https://--until`.

3. **`bx js` silently returns `undefined` when multi-statement code contains a regex literal with `'`, `"`, or `;`** — **Certain**
   - **Where:** `W:\code\bx\src\daemon\serialize.ts:178-246` (`lastStatementStart`) and `257-267` (`jsFunctionSource`).
   - **Trigger:** `bx js 'const s = document.title.replace(/["'\'']/g, ""); s'` or `bx js 'const m = /;/.test(location.href); m'`.
   - **What happens:** `lastStatementStart` tracks strings, templates, and comments, but has no regex-literal state. A quote or semicolon inside `/.../` corrupts string/statement tracking, `returningLast` fails or returns `null`, and `jsFunctionSource` falls back to `(async () => { ... })` with no `return` — printing `undefined` with exit 0 instead of the expression's value.

4. **`b.snap("relative/path.png")` in a flow writes into the daemon's cwd, not the flow's cwd** — **Certain**
   - **Where:** `W:\code\bx\src\flows\api.ts:323-326` and `W:\code\bx\src\daemon\session.ts:2233-2238`.
   - **Trigger:** `await b.snap("shots/step1.png")` inside a flow when the daemon was originally started from a different directory (or a flow passing `/tmp/step1.png` under WSL).
   - **What happens:** Unlike `b.upload` (`api.ts:242`) and CLI `snap` (`verbs.ts:619`), `FlowContext.snap` does not resolve `path` with `callerFile(..., process.cwd())`. The daemon writes the file relative to whatever directory launched that daemon and returns the unresolved string.

5. **`bx record distill <dir>` breaks on Linux absolute paths from WSL** — **Certain**
   - **Where:** `W:\code\bx\src\argv\verbs.ts:813-815`.
   - **Trigger:** In WSL, `bx record distill /mnt/c/code/app/recordings/foo` (or `bx record distill /w/code/app/recordings/foo` while cwd is `/mnt/c/...`).
   - **What happens:** Uses `path.resolve(io.cwd, dir)` instead of `callerFile(dir, io.cwd, io.wsl)`. On the Windows daemon, `/mnt/c/...` resolves to `\\wsl.localhost\sal\mnt\c\...` (which does not exist, as `W:\code\bx\src\argv\paths.ts:34` documents) and `/w/...` from a `C:\` cwd resolves to `C:\w\...`. Also note `bx upload` (`W:\code\bx\src\argv\verbs.ts:453`) calls `localFile(file, io.cwd)` without passing `io.wsl`, so from a `/mnt/c/...` cwd in any distro not named `sal` it hardcodes `DEFAULT_DISTRO = "sal"`, and from a native Windows shell `/foo` is misread as a WSL path.

6. **`bx console --all` can hide the very errors `bx console` told you to look at** — **Certain**
   - **Where:** `W:\code\bx\src\argv\verbs.ts:182-186`, `W:\code\bx\src\argv\format.ts:183`, `W:\code\bx\src\daemon\observe.ts:371-395`.
   - **Trigger:** Page A logs 2 `console.error`s; navigate to Page B which logs 35 `console.log`s; run `bx console` → prints `(none on this page; 2 on earlier pages or other tabs: --all)`. Run `bx console --all`.
   - **What happens:** `--all` flips *both* scope (`page: false`) and log level (`all: true`). `scoped()` slices the newest 30 entries (`CONSOLE_MAX_ENTRIES = 30`), so the 35 `console.log` entries on Page B completely evict the 2 errors from Page A. Same interaction on `bx net --failed --all` flooding XHR/fetch failures with static asset 404s.

7. **`bx js` and `bx open` tell you to pass `--accept`, which breaks `js` and is ignored by `open`** — **Certain**
   - **Where:** `W:\code\bx\src\argv\format.ts:39`, `W:\code\bx\src\argv\verbs.ts:375-386, 660-671`, `W:\code\bx\src\daemon\session.ts:1638, 2356`.
   - **Trigger:** `bx js "confirm('Delete?')"`, then following its stderr hint with `bx js "confirm('Delete?')" --accept` (or `bx open <url> --accept`).
   - **What happens:** Neither `js` nor `open` accepts `--accept` or `--answer`. `bx js ... --accept` joins `--accept` into the JS source (`confirm('Delete?') --accept`) and fails with a syntax error; `bx open <url> --accept` silently ignores `--accept` and cancels again.

8. **`untilSeen` triple-clicks/triple-presses and false-errors on scrollbars, out-of-viewport points, and native pickers** — **High**
   - **Where:** `W:\code\bx\src\daemon\input.ts:28-55` and `W:\code\bx\src\daemon\session.ts:1994, 2507-2510`.
   - **Trigger:** `bx mouse click` on a scrollbar or coordinate outside the viewport (`elementFromPoint` returns `null`), or `bx press Escape` to close a native `<select>` / date-picker popup.
   - **What happens:** In `input.ts:34`, `target === null` falls through and returns `{ doc, n }` instead of `null`. Because Chrome consumes scrollbar clicks and native-picker `Escape` at the browser UI layer without sending `pointerdown`/`keydown` to the document, `untilSeen` retries 3 times (closing any modal behind the picker on the 2nd `Escape`) and throws `Chrome took the click/key 3 times but the page was never sent it; nothing happened`.

9. **`bx --chrome` loses its open-dialog hint after any command timeout or non-deadline return** — **Certain**
   - **Where:** `W:\code\bx\src\daemon\session.ts:1388-1404` (`withDialogs` / `takeDialogs`) and `W:\code\bx\src\daemon\daemon.ts:436`.
   - **Trigger:** On Sal's own tab under `--chrome`, an action opens a `confirm()` (left open for Sal as `did: "left"`), and the action fails with Playwright's 5 s `TimeoutError` (before the 10 s daemon deadline).
   - **What happens:** `withDialogs`'s `catch` calls `this.takeDialogs(page)`, which deletes the `did: "left"` entry from `this.dialogs` even though the dialog is still open on Sal's tab. Every subsequent command that hits the 10 s deadline behind that still-open dialog gets no `openDialogNote`.

10. **`bx js -` front-door bug: hangs on multi-arg `js ... -`, falls back on `bx js - --json`, crashes on non-UTF-8 stdin** — **Certain**
    - **Where:** `W:\code\bx\dotnet\bx\Program.cs:167-172, 233`.
    - **Trigger:** `bx js - --json` (global flag after `-`), or `bx js "a" "-"` with open stdin, or piping binary/non-UTF-8 bytes into `bx js -`.
    - **What happens:** `Program.cs:167` checks `args[^1] == "-"` instead of checking whether the sole non-global verb arg is `"-"`. `bx js - --json` skips reading stdin and falls back; a multi-arg command ending in `-` blocks waiting for stdin EOF; `Utf8JsonWriter.WriteString("stdin", s_stdin)` throws an unhandled `ArgumentException` on invalid UTF-8.

11. **`bx install-skill` run from WSL writes to the Windows home folder, not WSL's `~/.claude/skills/bx`** — **High** (depends on whether WSL `~/.claude/skills/bx` is linked to Windows; not checked on disk)
    - **Where:** `W:\code\bx\dotnet\bx\Program.cs:37, 474-489` and `W:\code\bx\src\cli.ts:214-228`.
    - **Trigger:** Running `bx install-skill` in WSL.
    - **What happens:** `"install-skill"` is in `LocalVerbs`, so `dist/linux/bx` execs `dist/bx.exe` → Windows Bun, where `os.homedir()` is `C:\Users\<user>`, never WSL `/home/<user>`, and prints the raw Windows path without `shownPath`.

12. **`DocTracker` can mis-scope after a download/204 navigation or a BFCache `bx back`** — **High**
    - **Where:** `W:\code\bx\src\daemon\observe.ts:110-143`.
    - **Trigger:** (a) Clicking a link that returns `204 No Content` or `Content-Disposition: attachment` (fires `request` + `response` on the main frame, no `framenavigated`), followed later by a `#hash` or `pushState` change on the current page. (b) `bx back` to a same-origin page restored from BFCache (no `request`/`response`, same host).
    - **What happens:** In (a), stale `pending.answered = true` falsely advances `current` on the hash change, hiding the current page's errors as `[earlier page]`. In (b), `current` never advances, leaving the abandoned page's errors attached to the restored page.

13. **`bx fill` on a `<label for="...">` inside an iframe targets the top document, and `bx tab new <url>` drops on-load dialogs** — **Certain**
    - **Where:** `W:\code\bx\src\daemon\session.ts:1922` (`page.locator('[id="..."]')`) and `W:\code\bx\src\daemon\session.ts:2702-2720` (`tabNew` skips `withDialogs` and `urlSettled`).
    - **Trigger:** `bx fill "Label inside iframe" "val"` (when `<label for>` is in a same-origin iframe), or `bx tab new <url>` where the URL opens an `alert()`/`confirm()` on load (dialog isn't reported until a later command as `late: true`).

---

## The five fixes

What the 2026-12-25 fixes (`W:\code\bx\plans\2026-12-25-bx-evaluation-opus56.md:92-138`, board #1335) got right, and where they stopped halfway:

1. **Strip `ANTHROPIC_API_KEY` from `bx agent` (`W:\code\bx\src\agent\env.ts`):**
   - Clean fix, case-insensitive, covers `ANTHROPIC_AUTH_TOKEN` and Bedrock/Vertex/Foundry vars too. (Not checked: whether the spawned `claude` binary inside the Agent SDK ever re-reads `.env` from `cwd` despite `settingSources: []`.)
   - **Left half done:** `bx agent` itself still carries 2,200 lines of drifted wrappers (`tools.ts` didn't receive `answer`, `open` dialogs, `viewport`, `net`, or `text --from`).

2. **True answers (dialogs, HTTP status, page-scoped `console`/`net`, cut text, `els` values/rows/paging, modal text, headed snap width, dropped input):**
   - **Got right:** Tab index numbering now matches `bx tab <n>`; modal text leads `bx text`; `els` values and `in "Row"` work well; `text --from` and `net body --from` work cleanly.
   - **Left half done / wrong:**
     - **Dialogs:** `bx js` and `bx open` tell users to pass `--accept` but don't support it; `tabNew` doesn't wrap in `withDialogs`; `--chrome` deletes `did: "left"` dialogs on error/return; flows only print a note on cancelled confirms instead of failing.
     - **`console`/`net`:** `--all` mixes scope with verbosity (hiding errors behind `console.log` spam); `DocTracker` doesn't scope SPA `pushState` route changes (Sal's whole stack is React/Vite/Next SPAs); failed XHR/fetch calls still aren't shown in `ActionResult`.
     - **Headed snaps:** Fixed >1024 px width, but never capped height (phone snaps are 1024×2216 px = 3.5× desktop pixels), and `applyView` deletes `this.snapPixels` (`session.ts:2672`) instead of seeding `view.dpr`, forcing two captures on the first snap after every `bx viewport`.
     - **`els`:** `els --filter` without `--all` silently truncates at 100 (`distill.ts:657`); `<input type="file">` still shows as `textbox` (`distill.ts:341`); `addRows` doesn't cross shadow roots (`distill.ts:544`).
     - **Dropped input (`input.ts`):** Doesn't cover `locator.click()` fallbacks (iframes, offscreen/animating elements), misfires on `mouse click` when `elementFromPoint` is `null`, and retries `Escape` on native widgets.
     - **`expect`:** Never audited `expect visible` / `expect not-visible`, leaving the false-pass bug (#1 above).

3. **`bx viewport` + native WSL `bx`:**
   - **Got right:** `viewport` survives cross-origin navigations and reloads (`answers.test.ts:206`), and native `dist/linux/bx` cuts WSL latency dramatically and fixes `CLAUDE_CODE_SESSION_ID` in the journal.
   - **Left half done / wrong:**
     - `bx record distill` bypasses `callerFile`; `bx upload` omits `io.wsl`; `bx install-skill` writes to Windows home from WSL; `bx do`/`bx -` still bounce through `bx.exe` + Windows Bun; `Program.cs:167` mishandles `js -` with flags or trailing `-`.
     - `startView` (`session.ts:2653`) compares `view === DEFAULT_VIEW` by object reference, so `bx viewport desktop` keeps running 3 CDP overrides on every future tab; forgetting to reset `bx viewport phone` leaves the profile stuck at phone size.

4. **`b.until(js)` in flows:**
   - **Got right:** Daemon-side polling with last value on miss is the exact right primitive (`session.ts:2025-2045`, `flows/api.ts:260-275`).
   - **Left half done:** CLI `bx wait --js` forgot `--poll` (`verbs.ts:460-476`); `bx open` got no `--until`/`--js`/`--idle`; `b.snap` in the same `flows/api.ts` still breaks on relative paths; and `driveOn` (`session.ts:2425`) wasn't updated to use `jsPollProgram` / `serialize.ts` (so `drive --until` still breaks on DOM nodes / BigInt / circular objects).

5. **Housekeeping (journal + profile expiry) & skill rewrite:**
   - **Got right:** The new `SKILL.md` is tight and leads with the real loop; journal repeat collapsing and size caps are clean; `bx.json` stamp protects pre-existing profiles.
   - **Left half done:**
     - Journal holds repeated commands in memory for up to 60 s (`REPEAT_MS`) if no other command follows, so Sal Widgets / journal readers go stale and a hard kill drops up to a minute of repeats (flush after e.g. 5 s idle while keeping the 60 s dedup window).
     - `bx profiles` doesn't show expiry/keep status; `bx profiles unkeep <legacy>` prints `✓ ... is no longer kept` even though unstamped profiles still never auto-expire; `bx gc --yes` (`maintenance.ts:559`) still uses bare `rm` instead of `expiry.ts`'s rename-to-trash guard and orphans `<name>.log` / `<name>.1.log`.
     - `SKILL.md:27` still teaches `bx do`, which is now slower than `&&` in WSL; `skill/topics/flows.md:14-18` still documents the broken `expectVisible`/`expectNotVisible` target support.

---

## Don't bother

- **Moving bx to an MCP server** — CLI + skill won the field (Playwright CLI and agent-browser both moved to it) and avoids resident tool schemas on non-browser sessions.
- **Squeezing `els` or `text` token caps any smaller** — bx's text is ~1% of fleet tool tokens (`plans/2026-11-09-bx-evaluation-report.md:23`), and smaller caps just cause extra round trips.
- **AI self-healing flows (`bx run --heal` / LLM fallback inside `bx run`)** — destroys determinism and makes a green `PASS` untrustworthy; a broken flow should fail loudly and be fixed in git.
- **Vision-model proxy inside bx (`bx snap --ask` via Haiku)** — puts a weaker model between the lead and visual bugs; zero-vision `bx check` handles mechanical layout bugs for $0, and real visual judgment belongs to the lead model or Sal.
- **Firefox or WebKit backends** — Playwright's WebKit is not iOS Safari (Sal has a Mac mini + Limrun for real simulators), and Chrome covers 100% of daily web work.
- **Dropping `playwright-core` for raw CDP** — Playwright's locators, shadow/iframe piercing, file choosers, and auto-wait are what make bx reliable; raw CDP trades a one-time ~200 ms cold import for endless edge-case maintenance.
- **React fiber source lookup (`bx src <ref>`)** — React 19 removed `_debugSource` in favor of async owner stacks/source maps that break across bundlers and builds; a brittle feature for a problem grep/LSP already solves.
- **A `bx top` / web dashboard inside bx** — `/debug` already feeds `destedtui --bx` and Sal Widgets; building another UI inside bx duplicates both.
- **Multi-OS daemon parity (macOS / Linux Chrome) before fixing internal correctness** — one owner on Windows + WSL; keep npm published (`bx-browser` is still 0.1.0 from 2026-08-07 while `bx.dested.com` points at it), but don't spend complexity on platforms nobody here runs daily.
