# field: memo as delivered (Fable crew, 2026-11-09)

Status: done (2026-11-09). Verbatim from the agent's messages to the lead. Lead corrections are in `../evidence.md`, not here.

field part 1/5: verdict and ranked ideas for bx (browser-agent field, November 2026)

Source keys [S#] resolve to URLs in part 5; every URL was read on 2026-11-09. Nothing was installed or run (brief). "Measured" below means a number a source published or a grep I ran on bx; everything else is labelled.

**Verdict.** During 2026 the field converged on bx's shape: CLI + daemon + skill + element refs is now what Microsoft (playwright-cli), Vercel (agent-browser), Google (chrome-devtools CLI), Browserbase (browse) and dev-browser all ship, and Microsoft's own MCP README tells coding agents to use the CLI instead [S3]. So the architecture is no longer bx's edge. What bx still has that I found documented nowhere else: one-call action deltas with `--then`/`--until`, the in-page `drive` controller for real-time canvases, typed flow files, a cost-governed Haiku sub-agent, and Windows Chrome (GPU) driven from WSL. Where bx is behind is breadth: signed-in attach, element-to-source, WebMCP, dialogs/uploads/emulation, perf tooling. No public number shows a rival beating bx on own-app verification, because nobody measures that workload; the two independent studies say all tools pass about equally and differ on turns and wall time [S31][S33]. Keep bx. Adopt ideas 1 to 3, fill idea 4 by usage evidence, wrap rather than build idea 9. Do not build an extension, an MCP surface or a vision loop.

| # | Idea | Evidence (trust) | Mapping onto daemon + CLI + skill |
|---|---|---|---|
| 1 | Attach to Sal's signed-in Chrome through Chrome's own remote-debugging toggle; drop the planned playwright-crx extension | Chrome M144+ toggle with a consent prompt [S12]; stable in 146 [S13, anecdote]. Adopted by 4 rivals: chrome-devtools-mcp `--autoConnect`, playwright-cli `attach --cdp=chrome` (v0.1.8, 2026-04-14) [S14], agent-browser `--auto-connect` [S5], browser-use `Browser('chrome')` [S27]. Playwright resolver merged 2026-04-12 [S15] and is present in bx's installed playwright-core 1.62.1 (grep: `W:\code\bx\node_modules\playwright-core\lib\coreBundle.js:42700`). Claude in Chrome "isn't supported in WSL" [S18]. No success-rate numbers published | Daemon: second session backend using `connectOverCDP` on the `chrome` channel; no OS-password seed, no relaunch, stop = detach, only tabs bx opened are listed. CLI: `--chrome`. Skill: when to use it, the Allow prompt, the banner |
| 2 | Element to source file:line (`bx src <target>`; file:line on console stacks) | react-grab bench, 331 retrieval tasks, 2026-03-15: 20.7 s / 96% with it, 45.1 s / 86% for Claude Code with no tool, Cursor Browser 30.7 s / 95% [S23, vendor-run]. Cursor Design Mode sends component name + stack [S22]; agent-browser `react inspect` returns props, hooks, state, source [S6]; chrome-devtools-mcp source-maps console stacks [S9] | Daemon: in-page walk from the resolved element to its React owner stack, resolved through the dev server's source maps (wrap bippy, MIT [S25]). CLI: `src` verb, `els --src`. Skill: "find the file with `bx src`, not grep". Dev builds only; no help on three.js canvases |
| 3 | Script mode: one multi-step script per model turn (`bx run -`, flow API returning data) | Webwright (MSR, 2026-05-04): agent writes Playwright code, Online-Mind2Web 86.7%, Odysseys 60.1% vs 33.5% for the same model clicking [S39]. browser-use 1.0 now has the model write Python in a persistent REPL [S27]. Ranger: step-at-a-time CLIs took 40 to 50 tool calls vs 14 to 17 and 2 to 3x the wall time [S31]. All open-web tasks: transfer to own-app checks is inferred | CLI: `bx run -` reads a flow body from stdin (a file is required today). Flow API: data-returning `els()` and typed `js` (FlowContext returns void/string today, `W:\code\bx\src\flows\api.ts:187`). Skill: script tier between `bx do` and `bx agent` |
| 4 | Verbs every rival ships: dialog accept/answer, file upload, hover, device/viewport/colour-scheme emulation, storage state, network mock | Present in playwright-cli [S1], chrome-devtools-mcp (`handle_dialog`, `upload_file`, `emulate`, `resize_page`) [S10], Anthropic's browser toolset (`hover`, `file_upload`) [S20]. bx grep: 0 matches for upload, a dialog listener, route or emulate in `W:\code\bx\src\protocol.ts` and `W:\code\bx\src\daemon\session.ts`; viewport fixed 1280x800 (`session.ts:850`). Playwright auto-dismisses dialogs with no listener [S17], so a `confirm()`-guarded action cannot be confirmed (inferred, not run). No public frequency data | Daemon: playwright-core calls behind new Cmd members. CLI: verbs + skill table rows. Rank inside this item by what `usage` finds agents working around |
| 5 | WebMCP consumer (`bx tools`, `bx call`) | Chrome origin trial from 149, docs updated 2026-10-07, "subject to change" [S38]. Shipped by playwright-cli v0.1.20 (2026-09-14) [S2], agent-browser 0.36.0 on by default [S5], chrome-devtools-mcp behind a flag [S10]. No accuracy or token numbers published anywhere I found: no evidence it helps yet | It is the standard form of bx's own app-handle pattern (`window.__game`). Daemon: one adapter module listing/executing page tools. CLI: two verbs, `open` prints `tools: N`. Skill: check tools before els |
| 6 | Guardrails for attach mode and third-party pages: domain allowlist, fenced page output | agent-browser ships `--allowed-domains` and nonce-fenced `--content-boundaries` [S8]; Anthropic recommends an allowlist for any browser executor [S20]; vendor claim of 0% injection success with classifiers in Claude in Chrome [S45, secondary]. bx has neither (grep) | Daemon: per-profile route allowlist; verbs fence `text`/`els`/`js` output when the origin is not localhost. Only worth having with idea 1 |
| 7 | Annotated screenshot (`snap --annotate`, ref numbers drawn on the image) | agent-browser: label `[N]` = ref `@eN` [S7]; playwright-cli `--boxes` [S1]. No measured gain for coding agents: no evidence it helps in numbers | Daemon: distill already has boxes; overlay before the CDP capture. Serves `bx agent --vision` and unlabeled icon UIs |
| 8 | Heal-on-failure for saved flows (`bx run --heal`) | Skyvern "tries selector first, falls back to AI" [S41]; Stagehand replays cached steps with no LLM calls, no heal documented [S29]; agent-browser 0.42.0 saved flows, experimental [S5]. Only number: 15 to 25% of scripted flows need selector fixes per 30 days, uncited [S37, low] | Runner: on a failed step, one `bx agent` rung gets the step intent + fail-els and rewrites the step. Needs evidence that Sal's flows actually rot |
| 9 | Perf, Lighthouse, heap: wrap chrome-devtools-mcp's CLI, don't build | 61 tools incl. 3 trace tools, Lighthouse (with an "agentic browsing" category), 14 heap tools [S10]; v1.12.0 on 2026-10-22, ten releases since June [S11]; Apache-2.0, 55.0k stars [S9]. bx has none of it | Daemon: managed profiles expose a loopback CDP port, `bx status` prints it; skill: one paragraph on attaching the `chrome-devtools` CLI. Pass `--no-usage-statistics` (telemetry is on by default [S9]) |
| 10 | Skill delivery: topic sections served by the CLI, stale-skill notice | agent-browser `skills get --ref` [S5], playwright-cli stale-skill notices (v0.1.15) [S2], chrome-devtools-mcp ships 7 topic skills [S9]. Harness context dominates per-step tokens: 2.7k vs 35k for the same CLI [S33]. bx SKILL.md is 17,038 chars, about 4,260 tokens (chars/4 estimate), one file | CLI: `bx help <topic>` for canvas, record, agent; SKILL.md keeps the core; one-line notice when the installed skill is older than the binary |
| 11 | Run `bx agent` on Anthropic's trained browser toolset | `browser_toolset_20260801` is stable and client-executed, 31 member tools, about 6,600 input tokens of definitions per request [S20]. No published comparison against custom tools: no evidence it helps | `W:\code\bx\src\agent\tools.ts` would become its executor. Park until a bench shows Haiku failing |

---

field part 2/5: comparison (tool x axes). All from docs, READMEs and changelogs read 2026-11-09; none of it run. "—" = not documented on the pages I read.

**A. Tools a coding agent could drive instead of bx**

| Tool (version, licence, stars) | Page shown to the model | Targeting, ref lifetime | Replay | Signed-in browser | Files, dialogs, emulation | Debug artifacts | Exposure | Sites' tools / source map | Src |
|---|---|---|---|---|---|---|---|---|---|
| **bx** (audit of 2026-10-12; private, one maintainer) | Inline, budgeted: els <= 100 / 3,200 chars; every action returns a delta, `--then` appends a look | Identity refs survive scans; ranked resolver, `ambiguous` ties | `--save` writes typed flow.ts; `bx run` at zero tokens | Managed profile only; sign in once by hand | None (grep) | console, net + bodies, CDP recording with ring buffer, report.md | CLI + skill (bx.exe ~25 ms, ~70 ms from WSL) | Neither | `W:\code\bx\src\argv\usage.ts` |
| playwright-cli v0.1.24 (Apache-2.0, 15.1k) | YAML snapshot written to a file; stdout gives URL, title, link; `find`, `--depth`, `--boxes` | `e15` refs per snapshot; role/CSS locators | Codegen (TS, Python, Java, C#); plan/generate/heal skills | `attach` by extension, Chrome channel (the toggle) or CDP URL | upload, dialog, `--device`, colour scheme, storage state, route mock | trace, video with chapters, `show` dashboard, console, requests | CLI + `install --skills`; stale-skill notice | `webmcp-list/call`, tools listed in snapshots; no source map | [S1][S2] |
| Playwright MCP (Apache-2.0, 39.4k) | a11y snapshot inline or to file; ~72 tools | Same refs | `--codegen` | `--extension` | Same engine | tracing, video tools | MCP; README: coding agents "might benefit from using the CLI+SKILLS instead" | — | [S3] |
| agent-browser 0.42.0 (Apache-2.0, 48.5k) | Compact text snapshot (`-i -c -d -s`, `--delta`) | `@eN`; persistent for surviving elements only since 0.38.0 | Saved flows, experimental (0.42.0) | `--auto-connect` (the toggle), `--cdp`, encrypted auth vault | upload, dialog, download, HAR, cookies; iOS Simulator Safari | trace, profiler, vitals, axe audit, video, dashboard | Rust CLI + daemon on raw CDP; also MCP; version-matched skills | WebMCP on by default; `react tree/inspect` incl. source | [S4][S5][S6][S7] |
| chrome-devtools-mcp v1.12.0 (Apache-2.0, 55.0k) | a11y snapshot tool | uid per snapshot | None | `--autoConnect` (the toggle) | `upload_file`, `handle_dialog`, `emulate`, `resize_page` | perf traces, Lighthouse, 14 heap tools, CSS, screencast, source-mapped console | MCP (61 tools, `--slim`) + `chrome-devtools` CLI + 7 skills | WebMCP behind a flag; source-mapped stacks | [S9][S10][S11] |
| dev-browser 1.0 (MIT, 6.7k) | Whatever the script returns; snapshot with refs | `ref/e12` | The script is the replay | `--connect` to a dedicated-profile Chrome | Via Puppeteer in the script | screenshots | Scripts run in the daemon (`node:vm`); CLI + skill + MCP; ~13 ms per script, self-measured | — | [S30] |
| Browserbase `browse` + Stagehand v4 (MIT, 26.0k) | Snapshot with refs `@0-12` | Refs refreshed on every snapshot | Stagehand `cacheDir`: steps replay with no LLM calls | `--auto-connect`, `--cdp`, cloud | — | Cloud session replay | CLI + skill, hosted MCP | — | [S28][S29][S48, summary only] |
| Claude in Chrome through Claude Code `--chrome` (GA 2026-08-26, proprietary) | MCP tools: page text, DOM, screenshots | — | None | Yes: the real profile, by extension | Uploads (10 MB cap), GIF; a JS dialog blocks it | console, GIF | MCP; default-on "increases context usage" | — | [S18][S45] |
| Claude Code desktop built-in browser (2026-07) | Sandboxed pane, separate sessions | — | — | No (own profile) | — | — | Desktop app only | — | [S46] |
| ChatGPT / Codex built-in browser (proprietary) | Rendered page + screenshots; Annotate mode for the human | — | — | No: separate profile; extension for the real one | "can't automate file uploads" | Opt-in full CDP access | Desktop app | — | [S21] |
| Cursor Design Mode (proprietary) | Human picks an element: selector path, 6 computed styles, cropped screenshot, component name + stack | Human selection | — | — | — | — | IDE | Component stack, no file path stated | [S22] |

**B. Autonomous agents and model-vendor tools (not substitutes; sources of ideas)**

| Tool | How it sees and acts | Who drives | Replay | Licence, health | Src |
|---|---|---|---|---|---|
| browser-use 1.0.0rc5 | Model writes Python in a persistent REPL over raw CDP; screenshots | Its gateway model `bu-fast` by default; any provider | Scripts | MIT, 120.5k stars, Python | [S27] |
| Webwright (Microsoft Research, 2026-05-04) | A terminal; the model writes and re-runs Playwright code; ~1K lines | GPT-5.4, Opus 4.7 | Tasks export as parameterized CLI tools | Open source, plugin for Claude Code and Codex | [S39] |
| Skyvern | Vision LLM; selector first, AI fallback | Any vision LLM | Recording to workflow code (preview, 2026-07) | AGPL-3.0, 23.4k stars, Python, cloud-first | [S41][S42] |
| Amazon Nova Act (GA 2025-12-02) | Custom Nova 2 Lite trained with its orchestrator | AWS only | Workflows | Proprietary; us-east-1 at launch | [S40] |
| Magnitude | Vision-first pixel coordinates, no DOM labels | A visually grounded model | Test runner | Apache-2.0, 4.1k stars, TypeScript; no dates on the page | [S43] |
| Anthropic `browser_toolset_20260801` | a11y tree with `[ref_N]` (cap 50,000 chars), `find`, screenshots; several calls per turn, halt on first failure | Claude 4.8 and later | None | Stable; client executes; ~6,600 tokens of definitions | [S20] |
| Anthropic `computer_toolset_20260801` | Screenshots (1,000 to 1,800 input tokens each), zoom, coordinates | Claude 5.5 family | None | Stable, no beta header | [S19] |
| Gemini computer use | Screenshot loop, client executes; browser, Android, desktop | gemini-3.8-flash recommended | None | No numbers, no date on the page | [S44] |

**Axes I added because they decide things for Sal**
- **Reach from WSL.** bx drives Windows Chrome with the GPU from a WSL session; Claude in Chrome is documented as unsupported in WSL [S18]. A Linux CLI rival installed in WSL would run Linux Chrome inside the VM (inferred; not tested).
- **Turn economy.** What comes back with an action. bx: delta + optional look in the same call. playwright-cli: a file link. Ranger measured the cost of the file-link design: 40 to 50 calls against 14 to 17 [S31].
- **Real-time canvases.** Anthropic's own docs say refs are "best-effort" on canvas pages and the model falls back to screenshots and coordinate clicks [S20]. Only bx documents an in-page controller.
- **Guardrails.** Only agent-browser documents allowlist + fenced output + action policy [S8].
- **Skill versioning.** Three rivals serve skills matched to the installed binary; bx copies one file once.

---

field part 3/5: public numbers on tokens, cost and success; where bx is ahead, level, behind

**Public numbers (all read 2026-11-09)**

| # | Source, date | Setup | Numbers | Trust |
|---|---|---|---|---|
| 1 | Ranger, 2026-04-03 [S31] | Sonnet 4.6; 2 scenarios of ~10 steps; Playwright MCP vs playwright-cli vs agent-browser | Wall: 92/123 s vs 240/304 s vs 179/369 s. Tool calls: 14/17 vs 40/50 vs 29/56. Context: ~50k vs 22 to 24k tokens. Cost of a representative run: $0.39, $0.54, $0.39 (cache reads 438k, 642k, 417k). All three verified correctly | Medium: one company, small n, but method and a billed-token table are published |
| 2 | web-agent-bench, 2026 [S33] | ~300 tasks, 6 suites, Sonnet 4.6, 5 reps; Playwright MCP, agent-browser, browser-use, Stagehand | Pass 95 to 100% for every driver. agent-browser: ~2.7k tokens per step in a bare loop, ~35k inside the Claude Code harness | Medium: independent and reproducible; most results are plots |
| 3 | Checkly, 2026-07-30 [S32] | Claude Code, one shop task, 3 runs; Playwright MCP vs playwright-cli | Context at the end: 48 to 50k vs 45 to 48k tokens. "No meaningful difference" now that harnesses defer tool schemas | Medium-low: n=3, model not stated |
| 4 | Reddit bench, 2026-03 [S34] | Sonnet 4.6, 6 tasks x 3; author makes openbrowser-ai | Total tokens: 36,010 (theirs), 77,123 browser-use, 90,107 agent-browser, 94,130 playwright-cli. Tool calls 15.3 to 25.7. All 100% accurate | Low-medium: run by a competitor |
| 5 | "Playwright team" via Morph, 2026-06-09 [S35] | "A typical task"; no task, version or link | 114K tokens (MCP) vs 27K (CLI); $0.34 vs $0.08 on Sonnet 4.6, derived | Low: origin untraceable, contradicted by row 3 |
| 6 | dev.to, 2026-03-10 [S36] | One user's notes | Tokens per page: chrome-devtools-mcp 10,000+, agent-browser 3,000 to 5,000, PinchTab ~800 | Low: anecdote |
| 7 | Browser Use Bench v2.1, updated 2026-10-29 [S26] | 180 long tasks on live sites, rubric score judged by a model | GPT-6.1 Sol high 81.3 at $1.92 and 14.3 min; Opus 5.5 high 75.0 at $2.35; Sonnet 5.5 high 72.7 at $1.53; Haiku 5.5 xhigh 69.5 at $0.46; their own `BU fast` 72.9 at $0.11 | Medium: self-reported, runner and tasks public |
| 8 | Webwright, 2026-05-04 [S39] | Online-Mind2Web (300 tasks, auto-judge); Odysseys (200 long tasks) | Code-writing harness: 86.7% (GPT-5.4, $2.37 per task, 26.3 steps), 84.7% (Opus 4.7, $6.09, 21.9 steps). Odysseys: 60.1% vs 33.5% for the same model as a screenshot agent | Medium-high: research lab; auto-judge, own harness |
| 9 | react-grab, 2026-03-15 [S23] | 331 "find the source file" tasks, Claude Code + one tool | React Grab 20.7 s / 96%; Cursor Browser 30.7 s / 95%; no tool 45.1 s / 86%; LocatorJS 41.8 s / 86% | Medium-low: vendor-run, method partly shown |
| 10 | Anthropic docs [S19][S20] | API reference | Screenshot: ~1,000 to 1,800 input tokens. Browser toolset definitions: ~6,600 input tokens per request, +880 with the 4 opt-in tools | High: primary |
| 11 | dev-browser README [S30] | Linux, headless, warm daemon, medians of 9 | Empty script ~13 ms, snapshot ~18 ms, screenshot ~36 ms, cold start ~280 ms | Medium: self-measured |
| 12 | Vendor claims [S40][S43][S41] | No method given | Nova Act "over 90% task reliability"; Magnitude 94% WebVoyager; Skyvern 64.4% WebBench | Low |
| 13 | bx's own bench, 2026-10-12 (`W:\code\bx\skill\SKILL.md:38`) | 12 fixture tasks | Haiku 5.5 12/12, median 7.5 turns, ~15 s, ~$0.002 per task | For scale only: fixture tasks, not comparable to rows 7 and 8 |

What the numbers say together:
- **Token-per-task claims expire.** The 4x CLI advantage (row 5) is unsourced and was parity by July 2026 (row 3). Harness context swamps the tool: 2.7k vs 35k per step for the same CLI (row 2).
- **Where independent people measured, success ties and turns differ.** Rows 1 and 2: every tool passes; the spread is 2 to 3x in tool calls and wall time, and dollars barely move ($0.39 to $0.54) because cache reads dominate.
- **Returning less page state costs turns.** Ranger's conclusion, and their proposed fix is a "click-and-see-state" command. bx shipped that on 2026-10-12. I did not find a head-to-head that includes a tool with this design; `bench` owns that measurement.
- **Open-web autonomy is a different price class.** $1 to $6 per task and 8 to 17 minutes for frontier models (rows 7, 8). Nothing here says a vision or autonomous agent would verify Sal's own apps better than a DOM tool on Haiku.

**Ahead** (documented in bx, not found in any rival's docs)
- Action deltas plus `--then` / `--until` in one call.
- `drive`: an in-page controller for real-time canvases and games.
- Identity refs since 2026-10-12; agent-browser reached surviving refs in 0.38.0 [S5], the rest still expire on re-snapshot [S1][S20][S48].
- Typed, tsc-checked flow files synthesized from a run; ranked resolution with `ambiguous`.
- A cost-governed sub-agent: tier ladder, `--budget`, `--max-wall`, dollar trailer.
- Retroactive recording (`record --ring`, `save --last`).
- Windows Chrome with the GPU, driven from WSL.

**Level**
- CLI + daemon + skill exposure (now the consensus).
- Per-call latency: bx.exe ~25 ms on Windows, ~70 ms from WSL; dev-browser claims ~13 ms on Linux [S30].
- Console and network reads, batch, doctor, video recording, tab-pinned concurrency (rivals use named sessions).

**Behind**
- Reaching a signed-in daily browser (idea 1): four rivals ship it.
- Element to source, React tree, props and state (idea 2).
- WebMCP (idea 5): three rivals ship it.
- Dialogs, uploads, hover, emulation, storage state, network mocking (idea 4).
- Perf traces, Lighthouse, heap, web vitals, accessibility audit (idea 9).
- Annotated screenshots, guardrails, version-matched skills (ideas 7, 6, 10).
- Health: one maintainer against funded teams releasing every one to two weeks (chrome-devtools-mcp: ten releases from 2026-06-23 to 2026-10-22 [S11]).

---

field part 4/5: evidence, risk and what breaks for ideas 1 to 5; two recorded decisions this touches

**Idea 1: attach through Chrome's toggle**
- What changed: Chrome 136 blocked the `--remote-debugging-port` flag on the default profile. Chrome 144 added a user switch at `chrome://inspect/#remote-debugging`; a client reads `DevToolsActivePort` from the user data dir, Chrome shows an Allow dialog and an automation banner [S12][S14][S15].
- **Touches a recorded decision.** `W:\code\bx\decisions.md:305` (2026-08-06) rejects CDP attach as "blocked by Chrome" and plans a playwright-crx bridge extension. That is true of the launch flag only. The toggle was already stable when the decision was written. Reversing it is Sal's call.
- Why bx's shape suits it: the Allow dialog appears on each connection request [S14]. A daemon connects once and holds the session. agent-browser, a per-call CLI, had to add a 30 s wait for the prompt (0.39.0) and persistent tab binding (0.34.0) [S5].
- Risks and what breaks:
  - The daemon can read every open tab and cookie. Pin to tabs bx opened; pair with idea 6.
  - The 15-minute idle exit would drop the session and re-prompt. Self-heal relaunch and `tab close --all` must be off on this backend.
  - Playwright applies default-context overrides on attach; a no-defaults option is mentioned in release notes (search summary only, unverified).
  - The one hands-on write-up tested macOS only [S14]. Windows is unverified.
- If Sal wants tab-scoped rather than whole-browser access: wrap Playwright's own extension (`attach --extension`, multi-tab since v0.1.12, background mode in v0.1.24 [S2]) instead of building one.

**Idea 2: element to source**
- Field mechanism: React DevTools hook installed before React loads, fiber for the DOM node, owner stack, source-map symbolication [S25]. Output shape: `in LoginForm (at components/login-form.tsx:46:19)` [S24].
- agent-browser injects the hook at launch (`--enable react-devtools`) and relaunches a session that lacks it [S6]. bx's daemon can do the same with an init script on managed profiles.
- What the benchmark measures: "name the file that defines this described element", the first step of most UI fixes. 45.1 s to 20.7 s and 86% to 96% [S23, vendor-run].
- Risks: React internals "can change at any time" (bippy's own warning [S25]); wrapper components can win over the real one; dev builds only. Expo native is out of reach; agent-react-devtools covers React Native through Metro but returns no source locations [S47].

**Idea 3: script mode**
- Three independent groups moved from step tools to code in 2026: Webwright [S39], browser-use 1.0 [S27], dev-browser [S30]. Anthropic's toolset takes several calls per turn and halts on the first failure [S20], the same contract as `bx do`.
- bx has two of the three layers: linear batch (`bx do`, `bx -`) and flow files. Missing: branching on results in one call without writing a file, and reads that return data.
- **Open question for bench and usage, not for me.** `W:\code\bx\skill\SKILL.md:14` says "`bx agent` is the default". A script costs lead-model output tokens and no sub-agent turns; `bx agent` costs ~$0.002 and ~15 s on Haiku (bx's own bench). The field evidence only establishes that step-at-a-time driving by the expensive model is the worst of the three.

**Idea 4: missing verbs, in the order I would expect them to matter (inferred from Sal's stack, not measured)**
1. Dialog accept: a correctness gap, not a convenience. `confirm()` silently returns false today [S17].
2. Emulation: phone and iPad layout checks. Viewport and DPR only; GPU sharpness still needs a device.
3. Upload.
4. Storage state: lets a flow start signed in without a warm profile.
5. Route mock: error states for tRPC calls.
6. Hover.

**Idea 5: WebMCP**
- For Sal it means registering each app's `window.__x` test handles as tools with JSON schemas. The handle becomes discoverable (`bx tools`) instead of having to be written into every instruction; `W:\code\bx\skill\SKILL.md:50` documents that cost today.
- Risks: the API was renamed once already (`navigator.modelContext` to `document.modelContext`, Chrome 150) and a testing surface was removed in 2026-07 (both from search summaries). The origin trial is listed as Chrome 149 to 156. Localhost needs a flag or a trial token [S38].
- I found no measured benefit. If built, keep it behind one adapter module so the churn stays in one file.

**For the lead: recorded decisions affected**
- `W:\code\bx\decisions.md:305` (two backends, playwright-crx v2): idea 1 supersedes its premise.
- `W:\code\bx\decisions.md:325` (CLI + skill, not MCP): still right. Its stated reason, schema weight, is weaker now that harnesses defer tool schemas [S32]; composability and one-call deltas carry it.

---

field part 5/5: checked and rejected; not measured; background jobs; scripts and data; source keys

**Checked and rejected**
| Idea | Why not |
|---|---|
| MCP server as bx's main surface | Token parity now (48 to 50k vs 45 to 48k [S32]), so nothing gained; Microsoft itself points coding agents to CLI + skills [S3]; bx already wraps its verbs as SDK tools for `bx agent` |
| Snapshot to a file, agent greps it (playwright-cli's design) | Ranger: 40 to 50 tool calls and 240 to 304 s against 14 to 17 calls and 92 to 123 s for inline state [S31]. bx's budgeted inline output is the fix Ranger proposed |
| Vision or computer-use as the primary driver | 1,000 to 1,800 input tokens per screenshot [S19]; the same model scored 33.5% as a screenshot agent and 60.1% writing code [S39]; $1 to $6 per task on live sites [S26][S39]. Keep `--vision` opt-in |
| Replace bx with agent-browser or playwright-cli | Both measured at 2 to 3x the wall time of inline-state tools [S31]; neither has `drive`, typed flows or deltas; a WSL install would not drive Windows Chrome (inferred). What they have that bx lacks is ideas 1, 4, 5, 7 |
| Raw-CDP or Rust daemon (agent-browser, dev-browser and Stagehand all dropped Playwright) | Leaves the stack, and bx's speed study already measured Playwright's overhead at 0.1 ms per evaluate (`W:\code\bx\plans\2026-10-12-speed-research.md:35`) |
| The playwright-crx bridge extension (bx's planned v2) | Idea 1 reaches the same browser with code already in the dependency; Playwright's own extension exists if tab scoping matters [S2] |
| Natural-language primitives (Stagehand act / extract / observe) | A model call per action; bx's resolver plus `bx agent` cover it |
| Other engines (Lightpanda, Obscura in agent-browser [S5]) | No GPU path; Sal's three.js games need real Chrome |
| Cloud browsers, stealth, CAPTCHA (Browserbase, Kernel, Browser Use Cloud) | Remote machines; bx's job is local dev servers |
| iOS Simulator Safari inside bx (agent-browser has it [S4]) | Needs the Mac. If wanted, run agent-browser on the mini; don't build it |
| Auth vault, live dashboard | Persistent profiles already hold logins; bx has /debug, two monitors and a headed window |
| Nova Act, Skyvern, Magnitude, Gemini and OpenAI computer use | Autonomous agents for third-party sites; Python, AGPL, cloud or proprietary; nothing to adopt beyond the ideas above |

**Not measured, and why**
- No rival was installed or run (brief: research only). Every bx-versus-rival statement compares documentation. `bench` owns the measurements.
- Idea 1 on Windows through bx's daemon: the resolver is present in the installed playwright-core, not exercised. How often the Allow dialog appears rests on one article [S14].
- How often Sal's agents hit a missing verb (idea 4) or break a saved flow (idea 8): that is `usage` and `sinks` data, which I did not read.
- WebMCP's effect on tokens or accuracy: no public numbers exist that I could find.
- Online-Mind2Web's leaderboard page did not render (Gradio app). OpenAI's current computer-use API names were not verified. Chrome auto browse and Claude in Chrome's GA date come from secondary reports.
- Release dates: agent-browser's changelog page shows none; playwright-cli's latest is listed as "10 Nov" with no year; Magnitude, Skyvern and Stagehand pages show no dates.
- Pages were read through a summarising fetch tool. Numbers were not checked against page HTML except where two sources agree. Rows marked "summary only" were never opened.
- Blind-run rule: I opened none of the excluded files or folders, and saw none by accident.

**Background jobs**
None. No daemon, profile, port or process was started.

**Scripts and data**
- `W:\junk\bx\eval2\field\sources.tsv` (50 rows: date read, URL, what, key facts, trust). No scripts.

**Source keys (all read 2026-11-09)**
- S1 https://github.com/microsoft/playwright-cli · S2 https://github.com/microsoft/playwright-cli/releases · S3 https://github.com/microsoft/playwright-mcp
- S4 https://github.com/vercel-labs/agent-browser · S5 https://github.com/vercel-labs/agent-browser/blob/main/CHANGELOG.md
- S6 https://agent-browser.dev/react · S7 https://agent-browser.dev/snapshots · S8 https://agent-browser.dev/security
- S9 https://github.com/ChromeDevTools/chrome-devtools-mcp · S10 https://github.com/ChromeDevTools/chrome-devtools-mcp/blob/main/docs/tool-reference.md · S11 https://github.com/ChromeDevTools/chrome-devtools-mcp/releases
- S12 https://developer.chrome.com/blog/chrome-devtools-mcp-debug-your-browser-session · S13 https://dev.to/minatoplanb/chrome-146-finally-lets-ai-control-your-real-browser-google-oauth-included-28b7
- S14 https://dev.classmethod.jp/articles/playwright-cli-attach-local-chrome/ · S15 https://github.com/microsoft/playwright/pull/40177 · S16 https://github.com/microsoft/playwright/issues/40027
- S17 https://playwright.dev/docs/dialogs · S18 https://code.claude.com/docs/en/chrome
- S19 https://platform.claude.com/docs/en/agents-and-tools/tool-use/computer-use-tool · S20 https://platform.claude.com/docs/en/agents-and-tools/tool-use/browser-use-tool
- S21 https://learn.chatgpt.com/docs/browser.md?surface=app · S22 https://cursor.com/docs/agent/design-mode
- S23 https://react-grab.com/benchmarks · S24 https://github.com/aidenybai/react-grab · S25 https://github.com/aidenybai/bippy
- S26 https://browser-use.com/benchmarks/agents · S27 https://github.com/browser-use/browser-use
- S28 https://github.com/browserbase/stagehand · S29 https://docs.stagehand.dev/v3/best-practices/caching · S30 https://github.com/SawyerHood/dev-browser
- S31 https://outpost.ranger.net/post/the-hidden-cost-of-fewer-tokens/ · S32 https://www.checklyhq.com/blog/mcp-vs-cli-token-efficiency/ · S33 https://github.com/nsosio/web-agent-bench
- S34 https://reddit.sentinel-team.org/posts/1rvhct3/snapshots/2026-03-17T01%3A07%3A12.827371Z · S35 https://www.morphllm.com/playwright-mcp
- S36 https://dev.to/minatoplanb/i-tested-every-browser-automation-tool-for-claude-code-heres-my-final-verdict-3hb7 · S37 https://kfchou.github.io/agent-web-browsing-tools/
- S38 https://developer.chrome.com/docs/ai/webmcp · S39 https://www.microsoft.com/en-us/research/articles/webwright-a-terminal-is-all-you-need-for-web-agents/
- S40 https://aws.amazon.com/blogs/aws/build-reliable-ai-agents-for-ui-workflow-automation-with-amazon-nova-act-now-generally-available
- S41 https://github.com/Skyvern-AI/skyvern · S42 https://www.skyvern.com/blog/skyvern-changelog-july-2026/ · S43 https://github.com/magnitudedev/browser-agent
- S44 https://aistudio.google.com/docs/computer-use · S45 https://gigazine.net/gsc_news/en/20260827-claude-chrome-available/ · S46 https://code.claude.com/docs/en/whats-new/2026-w28
- S47 https://github.com/callstackincubator/agent-react-devtools · S48 https://docs.browserbase.com/integrations/skills/browse-cli (search summary only, not opened)

---

