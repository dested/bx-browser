# Updates

## 2026-12-26 — b.until keeps its limit on a promise that never settles, and takes orElse and label (from Game Creators Club moving 175 flows to it)

## 2026-12-26 — bx open waits (--until, --js, --idle, --then), bx check (what looks broken, as text), bx run for many flows (--parallel, --strict, --json), phone screenshots a third of the size; bx agent and els --diff removed. plans/2026-12-26-neon-ideas.md

## 2026-12-26 — bx: Neon's audit of #1335 holds; fixed what it found (expect not-visible false pass, clicks unchecked in frames, js with a regex, console --all hiding errors, --accept on js/open) and flows that drew one frame a second; 682 old profiles deleted. plans/2026-12-26-neon-ideas.md

## 2026-12-26 — bx's answers are true, bx viewport, a native bx for WSL, b.until, a capped log, profiles that expire, a 112-line skill (the five fixes from the 12-25 evaluation). plans/2026-12-25-bx-evaluation-opus56.md

## 2026-12-25 — bx evaluated a third time (Opus 5.6): keep it, fix its answers. 10 of 12 defects from 11-09 still reproduce; bx agent bills a project's own API key. plans/2026-12-25-bx-evaluation-opus56.md

## 2026-12-23 — `bx agent`'s Sonnet tier is back on Claude Code's default effort, `medium`: the `high` override is gone
The entry below assumed 5.5 ran at high. The recorded sessions say medium for all 99 found from 2026-10-21 to 2026-12-04
(Claude Code 2.1.296). Only the 2026-10-12 benchmark ran at high (11 sessions found, Claude Code 2.1.221). 5.6 with nothing set
records medium.
Touched: src/agent/pricing.ts, src/agent/driver.ts, cliffnotes.md

## 2026-12-23 — `bx agent`'s Sonnet tier runs Sonnet 5.6 (`claude-sonnet-5-6`) at effort `high`; cache reads priced per tier
Sonnet 5.6's own default effort is medium, 5.5's was high, so `MODEL_EFFORT` pins high. Cache reads were billed at 0.1 of
input for every tier; Opus and Sonnet 5.x are 0.05 (Haiku stays 0.1), so `est=$` was high for those two and `--budget` cut them
off early. One real Sonnet run: pass, est $0.0554, sdk $0.0555. The 2026-10-12 benchmark keeps its 5.5 labels and old rate.
Touched: src/agent/pricing.ts, src/agent/driver.ts, src/protocol.ts, cliffnotes.md

## 2026-12-23 — `bx agent --opus` runs Opus 5.6 (`claude-opus-5-6`); same prices, the 2026-10-12 benchmark stays labelled 5.5
Touched: src/agent/pricing.ts, src/argv/usage.ts, src/protocol.ts, README.md, skill/SKILL.md, site/src/data/skill-source.ts

## 2026-12-16 — `bx upload <target> <file...>`: local files into a page's file input
For a Studio session that has to put five videos into YouTube Studio through `bx --chrome`. Sets the files on the
input (hidden ones match), or clicks a button and answers its file chooser; with no match it uses the page's only
file input and says so. Chrome gets paths, never bytes. Found on the way: Playwright treats a connectOverCDP browser as
remote and refuses 50 MB, so the attach now passes `isLocal: true`. Windows and WSL paths both work (new
argv/paths.ts); a missing file exits 1 (`file_not_found`) before the page is touched. Logged, and flows replay it
(`b.upload`). 200 MB through bx.exe on headless Windows Chrome from `W:`; 60 MB through the extension in the chrome
suite. Not tried on YouTube or Sal's Chrome. The chooser test hit the known lost-click flake
(verify.md); setting the input directly needs no click. Also fixed two races in the chrome tests (a window
re-lent while the extension was still hanging up). The extension and bx.exe didn't change.
Touched: src/daemon/upload.ts, src/argv/paths.ts, session.ts, relay.ts, daemon.ts, debug.ts, src/protocol.ts, src/argv/,
src/flows/, fixtures/app/upload.html, tests/, skill/SKILL.md, README.md, cliffnotes.md, decisions.md, verify.md

## 2026-12-16 — bx on Sal's Chrome: dead tabs, an honest button, a command log, the line to Sal Widgets
Sal's recording: the button "says it's active, but it's not"; he wants every command, every window and a switch for
each in one place ("sal widget but make it big"), and bx must be able to open tabs. Causes found in the live log:
one tab that never answers (an alert left open on sso.entrykeyid.com, App Store Connect stuck loading) blocked
Playwright's connect outright, or cost 5 s on every command, so `tab new` / `tab close` died at the 10 s deadline;
and on a busy machine an execution-context event could overtake the frame tree's answer, after which every command
on that page hung. The relay now shows Playwright only tabs that answer, and holds events behind the frame tree.
The button says on / run / !, judged by the tab in front. `tab new` opens in the window bx is working in. Every
finished command goes to ~/.bx/journal/<day>.jsonl. Extension 0.2.0 keeps a line to Sal Widgets' bx panel (every
window, with a switch) and reloads itself after `bx chrome install`. Also `--sound` (Bakeoff's ask): headless
without `--mute-audio`, checked on Windows Chrome's real command line. chrome suite 13 of 13, five clean runs
under CPU load; Windows smoke 21 of 21. Board #1212, plans/2026-12-16-bx-widget.md.
Touched: src/daemon/relay.ts, relayWire.ts, session.ts, daemon.ts, debug.ts, journalFile.ts, extension/, src/argv/,
src/client.ts, src/cli.ts, src/chromeInstall.ts, src/constants.ts, src/protocol.ts, dotnet/bx/Program.cs,
tests/chrome.test.ts, tests/relay.test.ts, tests/argv.test.ts, skill/SKILL.md, cliffnotes.md, decisions.md, verify.md

## 2026-12-04 — Evaluated tinybrowser (Rust CDP browser) as a bx backend: not adopting
Playwright suite on both engines: fixture 11/11 each; 6x less RAM, but 2-12x slower on JS-heavy sites,
rendering not Chrome-faithful, no screencast/WebGL/extensions. plans/2026-12-04-tinybrowser-eval.md.

## 2026-11-27 — `bx --chrome`: drive the Chrome windows Sal lends through a bx extension
Sal: the Claude-in-Chrome attempt (baton) was a failure, delete it; build a bx extension where he picks the
windows bx may drive. Baton is gone (service, CLI, skill links, state, `W:\code\baton`; repo archived;
sals-powershell-setup 6b33359). New: `extension/` (MV3: toolbar button lends or takes back a window,
`chrome.debugger` on its tabs only), `src/daemon/relay.ts` (WS relay on :7311 that Playwright sees as a
browser holding only the lent tabs), `--chrome` (= profile "chrome") in the CLI and bx.exe, `bx chrome install`,
error code `no_chrome`, status lines, skill section. Every verb runs unchanged. tests/chrome.test.ts drives
Playwright's Chromium with the extension: 6 of 6, five runs in a row. Supersedes the 11-11 spike. A review then found 8 issues; fixed
the daemon crash on a bad frame, auto-answered dialogs on Sal's tabs, attach races on take-back/stop, popup
lending, stray tabs; now 8 tests, three clean runs; Windows smoke 21/21. Live on Sal's Chrome 158 (main window,
21 tabs): cold start 1.6 s, read + snap of a logged-in background tab, a bx tab opened and closed. Titles of
already-open tabs now read at attach; the attach step names itself in a deadline.
Touched: extension/, src/daemon/relay.ts, src/daemon/relayWire.ts, src/chromeInstall.ts, src/daemon/session.ts,
src/argv/parse.ts, src/argv/format.ts, src/argv/usage.ts, src/argv/verbs.ts, src/argv/envelope.ts,
src/daemon/daemon.ts, src/protocol.ts, src/constants.ts, src/cli.ts, dotnet/bx/Program.cs, package.json,
tests/chrome.test.ts, skill/SKILL.md, cliffnotes.md, decisions.md, verify.md, plans/

## 2026-11-22 — Recording: a frame bigger than the recording no longer kills the encode (Mac mini, -22)
From the clever lead: on the Mac mini, `record stop` failed with `libvpx-vp9 … -22 (Invalid argument) | Nothing
was written` after `--follow` moved to a new tab. Cause: headed Chrome on a retina Mac returns the start/follow
screenshot (`Page.captureScreenshot`, clip 1280x800, scale 1) at 2560x1600 even with devicePixelRatio 1;
when it beats the first screencast frame it reaches ffmpeg, and `pad=1280:800` refuses a bigger input, so
the encoder never opens. A race, so it was flaky by flow. VP8 fails the same way. The filter now scales any
frame bigger than the recording size down (aspect kept) before the pad (`frameFilter`); smaller frames are
untouched. A stop with no frame says "no frame reached the recording before stop" instead of ffmpeg's text,
and an ffmpeg failure now quotes its first lines (the cause), not only the last three.
Touched: src/daemon/screencast.ts, tests/encoder.test.ts, tests/screencast.test.ts, cliffnotes.md, updates.md

## 2026-11-20 — `--gpu`: pin a profile's Chrome to one GPU (Windows)
From 3d-movie-1: with the Intel UHD 770 enumerated first (Remote Desktop), every bx Chrome put WebGL on the
iGPU and its film renderer refused to run. New global `--gpu high-performance|low-power|<part of a name>`
(default `BX_GPU`) reads the adapters from DXGI at every launch (PowerShell, ~0.8 s, only when set) and
passes `--use-adapter-luid=<high>,<low>`; a name that matches nothing fails the launch and lists the
adapters. `--chrome-arg <switch>` (repeatable) and `BX_CHROME_ARGS` pass any other switch. `bx status` and
the run file show it; a different `--gpu` against a running daemon prints a note. Proven on fresh profiles
with `bx js` reading UNMASKED_RENDERER_WEBGL: `--gpu intel` moves headed WebGL onto the UHD 770, and
`high-performance` / `nvidia` / `4090` put it on the RTX 4090, headed and headless. The Intel-first state
didn't reproduce during the test (Chrome picked the 4090 on its own), so the pin is proven by forcing the
other way. bx.exe rebuilt and installed (the front door skips the new flags' values); skill reinstalled.
Touched: src/daemon/gpu.ts, src/daemon/session.ts, src/daemon/daemon.ts, src/argv/parse.ts, src/argv/serve.ts,
src/argv/format.ts, src/argv/usage.ts, src/client.ts, src/cli.ts, src/protocol.ts, dotnet/bx/Program.cs,
skill/SKILL.md, tests/gpu.test.ts, tests/argv.test.ts, cliffnotes.md, decisions.md

## 2026-11-11 — Spike: bx can attach to Sal's real Chrome through Chrome's own switch
Sal wants bx to use his real profiles (8 of them) sometimes, any of them, approved by him. Raw CDP spike
against the running Chrome 157 with `chrome://inspect/#remote-debugging` on: connects on one port (9222) for
every profile, Chrome asks Allow on every connection, and an owned tab can be driven without being in front
(trusted click, screenshot). `Target.createTarget` cannot open a tab in any profile but `Default`; launching
`chrome.exe --profile-directory` can, and `window.open` from an owned tab adds more. Playwright must not
attach to the whole browser (focus emulation, dialogs and downloads on every tab), so the design puts a
filter in the daemon. No bx code changed. Next: prototype Playwright behind the filter.
See plans/2026-11-11-real-chrome-attach.md. Board #708.
Touched: plans/2026-11-11-real-chrome-attach.md, updates.md

## 2026-11-10 — Site rebuilt for a public launch: "lines, not pages"
Sal: the plain page is terrible; make one that sells bx for Reddit, Hacker News and X. New `site/`: a pine
and paper printout look, a hero session that prints beside the page it drove, the head-to-head numbers from
the 2026-11-09 bench as stacks of printed pages, the same click as four tools reply (verbatim), a real flow
replay, how it works, and nine limits from the audits. Social card at `site/public/og.png`. README and
`package.json` pointed at the wrong repo and described refs as going stale on navigation: fixed. Checked at
1280 and 390 px, build and tsc clean, hydration clean, and the Drydock Dockerfile built and served it locally.
Deployed 2026-11-21. Five things still block the post (npm is at the August build; macOS untested; `bx agent`
escalated to Sonnet in 3 of 3 runs): see plans/2026-11-10-site-launch.md, which also has draft posts. Board #693.
Touched: site/**, README.md, package.json, cliffnotes.md, decisions.md, plans/2026-11-10-site-launch.md

## 2026-11-09 — cx stopped at the gate; the subagent wait cap went into the Claude setup instead
Sal: "do all 3" (the three picks in the cx plan). cx gets no trial and no crew: the plan
is marked done and the crew plan abandoned. The finding that did pay, cold subagent
caches, was built as a four-minute cap on a subagent's foreground shell calls in
`agent-guard` (G:\code\sals-powershell-setup, not this repo). The trim of the global
instructions is tracked there too: G:\code\sals-powershell-setup\plans\2026-11-09-global-instructions.md.
Touched: plans/2026-11-09-cx-plan.md, plans/2026-11-09-cx-bosun.md (status lines only)

## 2026-11-09 — cx (the code-reading tool) tested before building: it doesn't pay; plans written, nothing built
Sal liked cx from the evaluation and asked for a plan plus an Opus crew plan. The lead
replayed the idea on 14 days of transcripts first (118,129 tool calls, 27,492 searches).
A hook that appends code to grep results loses in all 33 shapes tried (13,600 to 56,500
added tokens per turn saved; a turn is worth about 3,000), printing small files whole
loses at every size, and a perfect agent-chosen verb tops out at 2.1% of turns. The plan
says stop, and specifies a model-in-the-loop trial with four pass thresholds if Sal wants
to try anyway; the crew plan (three opus-high agents) starts only if that passes. Found on
the way: subagents never get the one-hour prompt cache, so a tool call of 4.5 minutes or
more makes the next turn re-write about 253k tokens (1,181 times, plus 499 late wake-ups:
about $350 a week at list, 6.3% of spend). Plan: plans/2026-11-09-cx-plan.md; crew plan:
plans/2026-11-09-cx-bosun.md; numbers: plans/2026-11-09-cx/measurements.txt. Three
decisions are waiting on Sal.

## 2026-11-09 — bx evaluated a second time, blind, by a Fable crew: advice, no code changed
Five Fable 5.2 agents redid the evaluation without seeing the Opus run; the lead compared
the two afterwards. Same facts (9-64x leaner than four rivals, `js` 28% of calls,
`bx agent` 0.14%), different unit: a model turn costs about 6 cents and 18 s whatever bx
prints, so the wins are turns removed, not tokens. Twelve places where bx's output is
wrong or blind (unscoped console/net, silent confirm cancel, green check on a 404, text
cut with no continuation, stale `pricing.ts`), about 6,000 turns in four weeks from five
causes, and code reading through the shell as the next tool's target (35.5% of spend).
Report: plans/2026-11-09-bx-evaluation-fable-report.md; evidence and memos:
plans/2026-11-09-bx-eval-fable/; page: plans/artifacts/bx-evaluation-fable.html
(https://claude.ai/artifact/JYQVa2MifpoxNj7mW8SqgH). Eight decisions are waiting on Sal;
they replace the first run's seven.
Touched: plans/ only

## 2026-11-09 — bx evaluated: advice, no code changed
Five Opus research agents plus a Fable lead measured bx against four rivals, mined
1,759 transcripts and 1.18M daemon log lines, and surveyed the field. bx's first look is
9-60x smaller than any rival's and its text is 1% of tool-result tokens; the findings are
four defects (dialogs cancelled silently, headed snaps at device pixels, console/net
scope, the WSL call path), a skill that teaches a loop agents don't run, and gaps
(viewport, upload, attach). Report: plans/2026-11-09-bx-evaluation-report.md; evidence:
plans/2026-11-09-bx-eval/evidence.md. Seven decisions are waiting on Sal.
Touched: plans/ only

## 2026-11-02 — Chrome launches sandboxed
Playwright adds --no-sandbox unless chromiumSandbox is true, so every bx Chrome ran
unsandboxed. The launch now sets it; chrome://sandbox shows renderers at Lockdown /
Untrusted. tsc clean, smoke 21/0. Live daemons pick it up when they respawn.
Touched: src/daemon/session.ts

## 2026-10-12 — Cut over to bx.exe on this machine
G:\code\bx\dist first on the user PATH; the global bun link now points at G:\code\bx
(was bx-live); skill reinstalled. Fixed a bx.exe cold-start hang (b3d35a7): the daemon
inherited the caller's pipe. Cold 686-791 ms, warm 22-127 ms, parity 102/0.
Touched: dotnet/bx/Program.cs, skill/SKILL.md

## 2026-10-12 — Audit implementation (41 items) + speed wave: recording V1, bx.exe
Implemented the approved audit (per plans/2026-10-12-audit-implementation.md) and
scout's speed research (plans/2026-10-12-speed-research.md). Identity refs, ranked
target resolution, adaptive settle, action deltas, deadlines, self-heal, active tab
by identity, doctor/gc, agent escalation + pricing. Wave 3: click fast path
(33→4 ms), cold start 789→684 ms, recording as a CDP screencast (start ~150 ms,
stop ~120 ms, ring/save, marks, follow, mp4, background distill on a hidden page),
NativeAOT bx.exe front door (~25 ms/call vs ~75, 102/102 parity), site update.
Touched: src/**, dotnet/bx/**, scripts/build-frontdoor.ts, tests/**, site/**, skill/SKILL.md, cliffnotes.md, decisions.md, verify.md

## 2026-10-08 — Cap the daemon's action log
Asked to cap the action log, which grew for a daemon's whole life. Now
`daemon/actionLog.ts` keeps the newest 1000 entries and trims in chunks of 200.
Indexes stay absolute, so agent evidence, flow synthesis and `actionLog
sinceIndex` callers see no renumbering. A recording holds its start so the
transcript can't be trimmed mid-take. /debug adds `actionLogDropped` and
`actionLogCap`. Tests: 37/37, plus a fixture recording e2e (3 actions in the
transcript). Board #513.
Touched: src/daemon/{actionLog,session,record}.ts, src/protocol.ts, tests/actionLog.test.ts

## 2026-10-08 — /debug surface for the destedtui bx monitor
Asked for a live TUI of every bx daemon (memory, activity, who's driving) to chase
leaks. Daemon side: `daemon/debug.ts` journals every /cmd (in flight, last 200,
per-verb totals, clients from the new `x-bx-client` header) and serves GET /debug
with node memory/cpu/event-loop, per-page CDP metrics and internal sizes; POST
/debug/gc and /debug/heapsnapshot. Daemons spawn with `--expose-gc`. Reading
/debug isn't activity. The TUI is in destedtui (`destedtui --bx` / `bxtop`).
Smoke 21/21, tsc clean. Board #509.
Touched: src/protocol.ts, src/daemon/{debug,daemon,session}.ts, src/client.ts, src/cli.ts

## 2026-09-30 — No more terminal windows during bx record
Every `bx record` opened a terminal: Playwright spawns its recordVideo ffmpeg without
windowsHide, and with Windows Terminal as the default console the new console shows
as a WT window. `daemon/hideWindows.ts` (imported first by daemon.ts) forces
windowsHide on every child_process.spawn in the daemon. Console-window enumeration
during a record: 1 new window unpatched, 0 patched. Commit 639d5f2.

## 2026-09-29 — Stop Chrome's OS-password check from locking Windows; idle daemons exit
bx-launched Chrome was failing a Windows logon on cold profiles, through Chrome's
blank-password check (`LogonUser` with an empty password). Agent bursts of new
profiles tripped the 10-failures-in-10-minutes lockout policy, which locked the
account and blocked RDP. Added `daemon/osPassword.ts`: before each launch it
seeds the profile's `Local State` with the cached answer, copied from the real
Chrome or a sibling profile. It is wired into `ensureContext` and `relaunch`.
Added an idle auto-shutdown to daemon.ts (`BX_IDLE_MINUTES`, default 15, 0
disables, skipped while recording) and `bx stop --all`. `bx stop --all`
stopped 1 live daemon and cleared 151 stale run files. SKILL.md now says to
stop daemons when done and to reuse profile names. tsc clean. Live-tested:
a fresh profile was seeded before launch, and the daemon idled out at
`BX_IDLE_MINUTES=0.5`.

## 2026-08-14 — Site: strip the landing page down to plain "no-slop" HTML
Per the "launch with no css / just tell me the header, subheader, eyebrow" tweet,
rewrote `site/` as one honest document. `App.tsx` is now self-contained semantic
HTML (all real copy/numbers preserved from the old Hero/ClaudeCode/Race/Numbers/
Delegation/HowItWorks/Honesty components); no Tailwind, no interactive demos.
Deleted all `site/src/components/*`, `lib/os`, `lib/hooks`, `lib/constants`, and
the old `index.css`. `index.css` is now a ~40-line stylesheet that *simulates* a
plain IE6/HTML4 page (centered 44em column, generous spacing, bordered tables,
blue links, green `bx`/PASS, red FAILED) — the ask was "no slop," not literally
no CSS. Removed the `dark`/color-scheme meta from `index.html`. Then added back, in the same
plain idiom: three hand-drawn CSS bar charts (a small `BarChart` in App.tsx, no
lib) for the token/clock numbers, and the real `bx snap` fixture screenshots
(login in the race section; settings light/dark before-after as the dark-mode
delegation evidence) — clipped to their content with a fixed-height overflow-hidden
`.shot` wrapper, files untouched. CSS bundle Tailwind → 1.65 kB. tsc clean, vite
build clean, snapped in bx. (`data/skill-source.ts` still unused but regenerated
by gen-skill; left in place.)

## 2026-08-12 — Doc: `bx click` is a trusted click, not synthetic (SPA/Next Link)
A filming note claimed bx's "synthetic click doesn't fire Next's `<Link>` router."
Disproven: `bx click` is Playwright `locator.click()` = a trusted CDP click
(`isTrusted=true`); the only synthetic dispatch in bx is the pointer-drag helper,
which `click` never uses. Repro against a Link-mimic fixture (delegated onClick +
preventDefault + history route) showed the click fired the handler and routed
(`isTrusted=true`). No code change — the click path is correct. Added a clarifying
note to SKILL.md (Notes) and a cliffnotes Gotcha: an in-app link that "doesn't
navigate" under bx is app/timing-specific (popover unmounting the anchor on
mousedown; or reading state before the async client transition settled), verify
with `expect url`/`expect text`, not a bare `js location.pathname`.

## 2026-08-08 — Bulk tab cleanup: `bx tab close --others|--all` + spec mandate
Hand-driving left tabs piling up in the real Chrome window (the `bx agent` path
already force-closes its own tab in a finally). Added `scope: "others"|"all"` to
the `tabClose` cmd: `--others` keeps the active tab and closes the rest, `--all`
closes every tab and reopens one blank tab so the persistent context/daemon
survives. SKILL.md gained a "Clean up when you're done" section (and notes that
`bx agent` auto-cleans, so a leftover agent tab means a killed daemon).
Touched: src/protocol.ts, src/daemon/session.ts (tabClose), src/cli.ts (parse +
usage + help), skill/SKILL.md. Verified live on profile bxtest; typecheck green.

## 2026-08-07 — Recording: capture the driven tab, not the biggest webm + windowsHide
Fixed the critical wrong-tab bug: recordVideo writes one webm per page and
recordStop picked the largest file, so a looping animation on an idle tab beat
the agent's busy-but-static tab and silently shipped a blank walkthrough.
Selection now goes by ACTION ACTIVITY (per-tab tally of the action log's `tab`
stamp), bytes only break ties; extracted a pure `selectRecordedVideo` +
`tallyActionsByTab` in record.ts and a loud wrong-tab guard (throws when the
winning tab saw zero actions but another was driven). Added
`Session.tabIdOf(page)` to pair each page's video with its tab before the
relaunch closes them. Added `windowsHide:true` to runCommand (bx's own ffmpeg/
harness spawns no longer flash cmd.exe); noted that the *persistent* encoder
window is Playwright's own recordVideo ffmpeg and the real fix is CDP
Page.startScreencast (deferred, see decisions.md). New browserless suite
tests/record.test.ts (8 tests) locks in selection + guard; typecheck + flows
suite green.
Touched: src/daemon/record.ts, src/daemon/session.ts, tests/record.test.ts,
decisions.md, cliffnotes.md, skill/SKILL.md, site/src/data/skill-source.ts

## 2026-08-07 — npm publish prep (bx-browser), bx install-skill, site v2 per walkthrough
Package renamed bx-browser for npm (bin stays bx; bx/flow alias kept via
tsconfig paths; LICENSE added; files whitelist verified via pack --dry-run).
New `bx install-skill` verb copies skill to ~/.claude/skills/bx cross-platform.
Site reworked per handback walkthrough 3fe4505e: two-line install with OS
toggle, "runs on your Claude Code subscription" callout, SKILL.md modal
(gen-skill.ts snapshot), Race moved up + wide, Numbers → time-framed with 3
bar charts, Terminal/Artifacts/AgentMode merged into Delegation (scrollable
transcript, what-a-flow-is, $-less table), GameWin removed (drive mode kept as
HowItWorks card), Honesty softened. Build green, verified in bx.
Touched: package.json, tsconfig.json, src/cli.ts, skill/SKILL.md, README.md, LICENSE, site/*

## 2026-08-07 — Site: problem-first reframe + Claude Code install/usage section
Reordered the narrative (problem hero → how-you-use-it → how-it-works → features
→ side-by-side); new ClaudeCode section shows skill install (cp -r skill
~/.claude/skills/bx, now also in the hero snippet) and four "you say → Claude
Code runs" prompt cards; moved the skill-file card out of HowItWorks; meta
description updated. tsc + build green, verified in bx.
Touched: site/src/App.tsx, site/src/components/{Hero,ClaudeCode,HowItWorks}.tsx, site/index.html

## 2026-08-07 — Round 5 verification: shipped game-driving surface all works
Re-tested the shipped --url/--enter/--win, bx drive, estimator rebase, and
tab-scoped evidence against SceneBeans. All green. Bee Dodge via --enter/--win:
PASS Haiku 15 turns $0.06 (entry runs before turn 1, whole budget goes to the
controller — the R4 entry-discovery sink that made the same task a $0.60 failure
is gone; --win verified by the driver, est==metered). Balloon Flight agent: PASS
Haiku 38 turns $0.11 — agent dumped the hook's input shape, found aDown, and
DISCOVERED it's edge-triggered, pulsing the flap ~every 8 frames to gain altitude
and reach the flag (closes the R4b structural miss). Picnic Panic via bx drive
hand-iteration: WON in 2 iterations, ZERO model tokens each — a 5s idle-watch
found the real hazard is one chasing fox (not the 5 stationary props); iter2
avoid-only-fox → won 8/8, 2 hearts. bx drive verified end-to-end (install +
daemon poll + timeout exit1 + in-place replace). Estimator: est==metered on
completed runs ($0.06/$0.11), est≥metered on ended=budget (includes aborted rung)
— the ~3x "pessimism" was the metering artifact, now both cost=/est= printed.
Concurrency: two concurrent fails printed DIFFERENT tails; operator tab survived.
New doc micro-finding: edge-triggered buttons must be PULSED not held — worth one
line in game-driving guidance. Round 5 appended to
plans/2026-08-07-winning-games-and-claude-chrome-parity.md. Flows: r5-beedodge,
r5-balloon.

## 2026-08-07 — Round-4 response: bx drive, --enter/--win, estimator truth, evidence scoping
New `drive` primitive end to end (protocol cmd -> daemon poll loop -> CLI verb
-> flow api/synthesis -> bx_drive agent tool): installs a JS controller once,
polls a predicate daemon-side until truthy/timeout — zero model tokens during
play; re-issuing replaces the controller in place. Agent gains --url (pinned
tab opens there), --enter <js> (entry recipe runs before turn 1, re-runs per
escalation rung — kills the entry-discovery cost sink) and --win <expr>
(handed to the model AND driver-verified before a pass is accepted; falsy
predicate flips pass->fail). Estimator: cache writes now billed (1.25x), est
rebased to metered cost at every rung boundary, trailer prints cost=$ AND
est=$ (est includes aborted rungs, which metered cannot). Fail evidence + flow
synthesis now scoped to the run's own tab (ActionLogEntry.tab) — no more
cross-contamination under concurrency. SYSTEM prompt: real-time-game paragraph
(per-key play cannot win; inspect full input schema incl. buttons; roles from
defId counts). Site: new "It won a video game" section. Live-proven on the
fixture game: hand bx drive satisfied in 2.5s/9 polls; agent with
--url/--enter/--win PASSED ON HAIKU — 14 turns, $0.037, est $0.04, driver
win-verify line in evidence. tsc clean, 25/25 tests.
Touched: src/protocol.ts, src/daemon/{session,daemon}.ts, src/cli.ts,
src/flows/{api,synthesize}.ts, src/agent/{driver,tools}.ts, tests/, skill/
(synced), README.md, site/

## 2026-08-07 — Round 4b folded into the parity report: mechanism universal, winning controller per-game
Updated plans/2026-08-07-winning-games-and-claude-chrome-parity.md with the
three-game generalization evidence: Bee Dodge WON (agent $0.16/72 turns + by
hand), Picnic Panic LOST to hazard density (mechanism steered perfectly,
controller too weak — tuning problem), Balloon Flight NOT WON structurally
(joystick-only controller flew x=200→3950 flawlessly, all hearts, but lift is a
flap BUTTON — heroY pinned 732 vs flagY 560; override returns Partial<GameInput>
incl. buttons). New section "Round 4b" with the 3-game table; `bx drive` spec
tightened (full input schema + inspect hook return shape first + zero-token
controller-replace/re-poll iteration loop); app-side note now demands win signal
AND full input schema; TL;DR/Bottom line sharpened.

## 2026-08-07 — Round 4: bx WON a live canvas game (vs Claude Chrome)
The agent won SceneBeans "Bee Dodge" ($0.16, 72 turns): opened via
__studio.openProject, inferred hero/flowers/bees from getInstances() defId
counts, AUTHORED a seek-and-avoid controller, injected it via the app's per-frame
window.__play.override hook, and polled runner.status until 'won'. This is the
pattern no screenshot agent (Claude Chrome/computer-use) can execute — read state
+ inject controller + poll a deterministic win signal. Honest-keys play (no hook)
FAILED on budget: turn-based per-key steering can't keep 60fps pace — the
fundamental wall for any turn-based agent on real-time games. Critical cost
finding: same task phrased "find Bee Dodge and win" ALSO failed on budget —
entry DISCOVERY, not gameplay, ate the whole budget ($0.60 fail vs $0.16 win,
only difference = exact entry recipe). Top asks: (1) --enter <js> / --win <expr>
inputs (or a `bx drive --install --until` primitive that installs+polls a
controller in-page, zero model turns) to kill entry-discovery cost; (2) document
the in-page-controller pattern as THE way to drive real-time games; (3) still-open
estimator ~3x pessimism (est $0.60 vs metered $0.21, x4 more data points) + the
concurrency fail-evidence contamination. Full competitive write-up:
plans/2026-08-07-winning-games-and-claude-chrome-parity.md. Flow saved:
canvas-win-controller2.

## 2026-08-07 — Round 3 test results (SceneBeans canvas): gamedev WORKS
Tester run against the Round-2-response build. Canvas gamedev crossed from
"falls apart" to "works cheaply". PASSes: wayfinding via app-nav handle (opened
editor through __studio.getState().openProject — Haiku, $0.05) and pointer-drag
(solo: shelf→stage in pointer mode, scene instances 30→31 verified via bx_js —
Haiku, $0.09, --opus not even needed). Budget ceiling verified (failing runs
abort ended=budget, no more $1.65 runaways); heartbeat + flow-save-on-pass work.
BUGS to fix: (1) fail-report "last actions" evidence is cross-contaminated under
concurrency — pulled from the shared action log, not the run's own tab (two
concurrent runs printed identical tails); scope to the attempt's tab. (2) budget
estimator still ~2-3x pessimistic (aborts est $0.30 vs metered $0.12 — the 10%
cache-read pricing note notwithstanding, it's cutting runs ~3x early). (3) "win
a live game" still open: agent reached play mode but burnt budget hunting a win
flag — app should expose window.__play.runner.verdict and the prompt should name
it. Through-line: every PASS named the handle; cold canvas tasks still blind-
click. Full write-up in plans/2026-08-06-scenebeans-canvas-gamedev-test.md
(Round 3). Flows saved into the SceneBeans repo: canvas-nav3, canvas-drag-solo.

## 2026-08-07 — Round-2 response: cost governance + pointer drag + tab-steal fix
--budget <usd> / --max-wall <s> abort mid-rung across the WHOLE ladder with a
synthesized fail report (trailer gains ended=budget|wall|stall|turns|error;
est spend from per-tier pricing, cache reads at 10%); stall detection (<=3
distinct calls in a window of 8 = end rung early, escalate); heartbeat line
every 10 turns (off under --json); escalations open a fresh tab AT the prior
rung's last URL (UrlTracker) instead of about:blank; wayfinding system prompt
(map window.__* first, prefer store actions/deep-links over pixel guessing).
drag --pointer: press-and-settle PointerEvents (~120ms hold, capture-correct
delivery) — the real DnD discriminator is timing, not event type (see
decisions.md); --hold/--step-delay knobs carried through flows save->replay.
Agent tabs now background: never steal the operator's active tab; tabClose
re-anchors by page identity. Fixture pointer-intent shelf + 3 smoke tests.
Live-proven: budget abort at turn 1 (ended=budget), stall->escalate, heartbeat
+ escalated PASS at $0.18 under a $0.25 budget. tsc clean, 21/21 tests.
Touched: src/agent/{driver,tools}.ts, src/cli.ts, src/protocol.ts,
src/daemon/session.ts, src/flows/{api,synthesize}.ts, fixtures/, tests/,
skill/SKILL.md (synced)

## 2026-08-07 — agent debuggability + Opus tier (SceneBeans canvas shakedown)
Canvas-first app (WebGL, 0/3 tasks) exposed black-box failures: added always-on
turn transcripts (~/.bx/agent-runs/<ts>.jsonl, path in trailer), synthesized
fail reports on turn exhaustion (last actions as evidence, never bare
maxTurns), informed escalation (prior summary + last 5 actions), --max-turns
(default 40) + --verbose, agent bx_js + canvas system-prompt guidance, and
opt-in Opus 4.8 tier (--opus = final sonnet->opus rung; --model opus direct).
Skill/README updated; live-proven on fixture game (Haiku PASS $0.065).
Touched: src/agent/{driver,tools}.ts, src/cli.ts, src/protocol.ts, skill/,
README.md

RE-TEST (Round 2, same 3 SceneBeans tasks): debuggability P0 VERIFIED FIXED —
every run now ends with a synthesized fail report + transcript; diagnosed all 3
from outside. bx_js used hard (59x on the Opus build; reads
__studio.getState().project.scenes). Tasks still 0/3, but for now-visible
reasons: (A) walkable-trail home = no DOM/affordance to open a game, blind
agent can't find the node; (B) StickerShelf pointer-intent drag (touch-none +
mostly-vertical-pull) no-ops under Playwright mouse.* drag; (C) cost inverted —
3-rung ladder to exhaustion = $0.72-$1.65/run (build 10.7min). New P0 = cost
governance (--budget + stall-detected early escalation) + a pointer-event drag
mode + canvas *wayfinding* guidance (prefer app-nav handles over blind clicks).
Full write-up + Round 3 bar in plans/2026-08-06-scenebeans-canvas-gamedev-test.md.

## 2026-08-06 — shakedown fixes, tab isolation, canvas verbs, landing site
Real-app shakedown (Coterie) drove the roadmap: fixed --save flows (passing
expects now logged + synthesized; bx run resolves "bx/flow" anywhere via
entry-file onLoad rewrite — Bun onResolve can't see bare specifiers), MSYS
path-mangling auto-repair, --help short-circuit, --json ms + BX_TIMING=1.
Made agent concurrency a real guarantee: stable tab ids, per-page ref
registries, every agent pinned to its own tab (closed in finally). Added
canvas/gamedev verbs (mouse/drag/key/wheel, element-relative via --in) +
fixture #/game + 3 smoke tests (18/18 green). Rewrote SKILL.md agent-first.
Built site/ (Vite+React+Tailwind) — interactive terminal, transcript race
with live app screens, no-magic artifacts, agent-mode showcase — and DEPLOYED
to https://bx.dested.com via drydock (project "bx", static/xs, rootDir site;
drydock owns root Dockerfile/drydock.yaml/.github). bx linked globally +
skill installed.
Touched: src/** (protocol, session, daemon, cli, flows, agent), fixtures/,
tests/, skill/, site/**, README.md

## 2026-08-06 — recording pipeline + comparison blog post
Landed record start/stop: relaunch-cycle video capture, in-browser
video-to-prompt distill via /harness routes, action log grafted as timed
transcript (passwords redacted). E2e verified on fixture: full package
(raw.webm + keyframes + contact sheet + report.md) in 3.4s at record stop.
Blog post drafted+committed in casualdeveloper.net (not deployed).
Touched: src/daemon/record.ts, src/daemon/harness/harness.ts, session.ts,
daemon.ts, scripts/build-harness.ts
Per plans/2026-08-06-bx-architecture.md (now done).

## 2026-08-06 — build bx v1 (fable-opus, 5 Opus agents)
Full v1: node daemon + distiller + observers, CLI + flows + synthesis, Agent
SDK driver (Haiku→Sonnet), bench + 10-test smoke suite, skill + docs + fixture.
Fixed: daemon must run under Node (Bun CDP pipe broken on Windows) and be
spawned detached via node:child_process. Measured: 730ms cold start, els 61×
cheaper than raw DOM, flow replay 0 tokens, Haiku agent pass $0.037.
Touched: src/**, fixtures/, flows/, skill/, tests/, scripts/ (initial build)
Per plans/2026-08-06-bx-architecture.md (recording + blog still open).
