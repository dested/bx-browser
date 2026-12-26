# Decisions

Newest first. Append-only; supersede, never delete.

## 2026-12-26 — `bx check` reports only what nobody does on purpose; `bx run` is lenient unless `--strict`

**Why:** a check that cries wolf gets ignored. The first version raised over 20 false hits on ten real sites: line clamps, code
blocks that scroll, hidden labels on icon buttons, another site's tracker. They are now left alone. What still counts and
may be meant: demo cards cropped on purpose, as on tailwindcss.com. Failing every flow on a 404 or a cancelled popup would have broken flows that pass today.
`bx run <one file>` prints exactly what it did before, because Game Creators Club's runner reads that text.
**Rejected:** a layout score or a visual diff (needs a baseline and a model to judge), a separate `bx suite` verb.

## 2026-12-26 — `bx agent` and `els --diff` are gone

**Why:** 37 agent runs in over six weeks against 10,000 hand-driven turns, a third of them failed. It was 2,200 lines
that drifted from the verbs each time those changed, and the only code here that could bill an API key. The session that
wants the page driven is a better driver than Haiku, and bx's answers cost it little. `els --diff` had no use at all.
Flow synthesis went with it (`agent --save` was its only caller), so the action log keeps sentences, not commands.
`bx agent` still answers, with what to do instead. Sal, 2026-12-26.
**Rejected:** keeping it frozen (it broke anyway: no popup answers, no viewport); a `flow save` verb over the action log
(an agent writes a better flow from what it just did).

## 2026-12-26 — A headless flow gets its own window; `expect visible` finds what a click finds

**Why:** Chrome throttles a tab behind another one to a frame a second once it has been clicked, so a flow's game ran at
a quarter of its speed and each `b.mouse` took a second. Game Creators Club had written its own runner around it. In a
window of its own a tab is behind nothing; two flows and the caller's own tab all draw at 120.
`expect not-visible testid:x` passed while x was on screen, because anything but a selector was looked up as text. It now
passes only when no text, no selector and no click target by that name shows.
Found by Gemini 4 Neon's audit of board #1335, or while fixing what it found. Its full report: plans/2026-12-26-neon-ideas.md.
**Rejected:** bringing the flow's tab to the front (two flows in one browser would fight over it); counting input events
only in the frame under the pointer (a closed shadow root hides which one that is, and a wrong guess clicks twice).

## 2026-12-25 — The skill teaches driving by hand; `bx agent` is a help topic

**Why:** In the 6.6 weeks the third evaluation measured, agents ran 10,056 turns by hand and 37 through `bx agent`, 12
of which failed, while the skill opened with "`bx agent` is the default". It now covers open, act, read the answer, look
only when the question is visual; the rest is `bx help <topic>`. `bx agent` is frozen: fixes only.
Supersedes the "Haiku drives" half of 2026-08-06 (model tiers).
**Rejected:** removing `bx agent` (it works, and `--save` writes flows); topics inside the skill folder only (the
installed skill is one copied file, and `bx help` works everywhere bx does).

## 2026-12-25 — Profiles bx creates expire after 14 unused days; older ones are Sal's to delete

**Why:** Agents name a profile per task and never return: 834 profiles, 86 GB, 698 of them untouched for two weeks. A
stamp written when bx makes the folder says it is bx's to delete. Anything from before has no stamp, because it may
hold a login Sal cares about, so it only goes through `bx gc --yes`. A folder is moved out before it is deleted:
Windows refuses the move while anything has it open. `bx profiles keep <name>` opts out.
**Rejected:** expiring by age alone (would have taken 698 profiles unseen); temporary profiles behind a flag (nobody
would pass it).

## 2026-12-25 — The command log counts repeats and has a ceiling

**Why:** One project's polling flows wrote 160 MB a day, about 94% of it the same command again. A repeat within a
minute is held and written once with a `count`, before whatever follows it, so the order in the file still holds. That
leaves about a quarter of the bytes. Past 50 MB a day only failures are written, past 500 MB in all the oldest days go.
Sal's own Chrome is exempt from all of it: that log is there so he can see every command.
**Rejected:** sampling (loses failures); dropping `js` and `wait` (they are how agents verify).

## 2026-12-25 — WSL gets its own native front door, from the same source

**Why:** `bx.exe` through WSL interop cost 116 ms a call idle. On a busy machine, side by side, it took 381 ms against 52 ms
for the Linux build. It also lost the Claude session id. The Linux build reads the Windows run files, posts
to the same daemons over the shared localhost, and lets the daemon translate paths, since only that side knows which
results hold them. What it can't serve it becomes (`exec`) bx.exe for, so stdio, signals and exit codes need no relay.
Output goes to `dist/linux/`, because Git Bash would pick a `dist/bx` over `dist/bx.exe`.
**Rejected:** a shell alias with WSLENV (fixes the session id, not the speed or the paths); daemons in WSL (no Chrome
there, no GPU to speak of).

## 2026-12-25 — bx says what went wrong: popups, HTTP errors, this page's console, dropped input

**Why:** Agents report fixes as verified on the strength of bx's output, and it said ✓ over a cancelled confirm, a 404, a
click Chrome never delivered, and another page's errors. `console` and `net` now mean the page on screen; `--all` is
the old view, and both say how much they left out. Popups are still cancelled by default, since that is the safe
answer, but the result says so and names `--accept`. A 404 is a warning with exit 0: the page did open. Dropped input is
detected by `performance.eventCounts`, which counts what the document was sent whatever its listeners do. An event that
was never sent can be sent again without a double click.
**Rejected:** accepting popups by default (deletes things); waiting for an answer to a popup (hangs the flow that didn't
expect one); a capture listener to detect input (a page's own listener can swallow the event first).

## 2026-12-16 — `upload` passes paths to Chrome, falls back to the page's only file input, and isn't an agent tool

**Why:** The files are 200 MB videos, so Chrome opens them itself (DOM.setFileInputFiles) in every mode. Real upload
dialogs hide their input and tie no visible text to it, so when nothing matches and there is exactly one, that is
the one meant; the result says it was a fallback. Refs never fall back: they name one element. `bx agent` doesn't
get the verb: a cheap model reading an untrusted page could be talked into sending it a local file.
**Rejected:** Playwright's buffer route (base64 through the relay, capped at 50 MB); picking one of several inputs.

## 2026-12-16 — The bx panel lives in Sal Widgets; every command goes to disk; bx can't lend itself a window

**Why:** Sal didn't trust the toolbar button ("it's told me that it's working. It hasn't") and wanted every
command, every window and a switch for each in one place; asked where, he said "sal widget but make it big". The
extension talks to the panel directly (ws :7312), because no daemon runs most of the time and the switches have to
work then. The log is a JSON line per command in ~/.bx/journal, since a full log has to outlive the daemon that
ran it: this replaces the 2026-10-08 choice not to log commands to disk. Typed values and URL queries are left out.
Lending stays a click of Sal's (button or panel switch): the daemon and the CLI can't do it, so no session can.
The button judges the tab in front of him (on, run, !) instead of the socket.
**Rejected:** a tray app of its own (Sal's pick was the widget); the panel reading windows from the chrome daemon
(it would need one running all day, with its debugger on 77 tabs, and any session could flip a switch with the
daemon's token); a `bx log` verb (nobody asked; the files are plain JSON lines).

## 2026-11-27 — `bx --chrome`: a bx extension relays the windows Sal lends; Playwright stays in the daemon

**Why:** Sal wants bx on his real, signed-in Chrome, on windows he picks. A bx extension does that by
construction: `chrome.debugger` attaches to the tabs of a lent window and nothing else, works in any profile
that has the extension, and needs no Allow dialog per connection. The extension is a CDP pipe to a relay in
the daemon, which looks to Playwright like a browser holding only the lent tabs, so every verb (resolve,
distill, settle, record, agent) runs unchanged. Lending a window is the approval, for `bx agent` too.
Supersedes the playwright-crx half of 2026-08-06 (Playwright inside the extension would have moved the
daemon's code into the browser) and the 2026-11-11 remote-debugging route (Allow on every connection, one
socket exposing all 104 tabs, a filter proxy needed, no new tab in a non-Default profile).
**Rejected:** baton, a relay to Claude in Chrome (a second AI behind a mailbox, none of bx's verbs; Sal called
it a failure, removed and archived 2026-11-27); Chrome's remote-debugging switch (above); a Web Store listing
for now (unpacked is enough for one user; revisit if updates get annoying).

## 2026-11-20 — `--gpu` pins the adapter by LUID, read from DXGI at every launch

**Why:** Chrome's GPU process runs every WebGL context on one D3D11 adapter, so `powerPreference` can't
leave it, and the per-app Windows GPU preference (UserGpuPreferences, GpuPreference=2 for chrome.exe) didn't
move it when the iGPU enumerated first. `--use-adapter-luid=<high>,<low>` (decimal) does, tested in both
directions. LUIDs are assigned at boot and can change on a driver reset, so bx looks them up per launch
(IDXGIFactory6::EnumAdapterByGpuPreference through PowerShell Add-Type over raw vtable slots) instead of
storing one. A `--gpu` that matches nothing fails the launch: quietly falling back to Chrome's pick is the
bug being fixed.
**Rejected:** a machine-wide registry preference (didn't work, and touches every Chrome); a DXGI verb in
bx.exe (the daemon would depend on a built exe; PowerShell is always there). `--force_high_performance_gpu`
was not tested: the Intel-first state didn't reproduce, and the LUID pin holds whatever the OS order is.

## 2026-11-10 — The site sells with captured evidence, not plain HTML and not the Claude in Chrome race

**Why:** Sal rejected the plain "no-slop" page (2026-08-14) as unsellable for a public launch. The field
moved since August: CLI + daemon + skill is now what every rival ships, so "not MCP" and "not screenshots"
no longer set bx apart. What does is measured in the 2026-11-09 bench: every read is capped and every action
replies with what it changed. The page leads with that, shows verbatim output from all five tools, and lists
bx's own limits, because a Hacker News reader checks claims.
**Rejected:** keeping the August race against Claude in Chrome as the centrepiece (one run, before that
product's GA); quoting the agent bench's "12 of 12 on Haiku" (three of three runs escalated on 2026-11-10);
a dark terminal look (the house rule is one theme, and near-black with green is what every CLI site does).

## 2026-11-02 — Chrome always launches with its sandbox on

**Why:** Playwright passes --no-sandbox unless `chromiumSandbox: true`, and bx points a
persistent, signed-in profile at arbitrary sites. Unsandboxed, any renderer RCE (the
CVE-2026-118306/118331/118344/118348 class, fixed in Chrome 156.0.8078.73) runs as Sal.
The Windows sandbox needs no setup; the smoke suite passes unchanged.
**Rejected:** relying on Chrome's auto-update alone.

## 2026-10-12 — Recording is a CDP screencast of one tab, never a relaunch

**Why:** recordVideo is a context-creation option, so every start and stop
relaunched Chrome (fleet medians 1.06 s start, 5.6 s stop) and lost tab state.
Page.startScreencast on the chosen tab, piped into our own ffmpeg, starts in
~50 ms and stops in ~25 ms with tabs, typed values and page ids intact. Every
frame is captured (everyNthFrame 2 dropped single repaints); distill runs in
the background after stop. Adds ring mode (`record save --last N`), marks and
`--follow`.
**Rejected:** Playwright's page.screencast (its frame callback never fires
headed); keeping recordVideo with a smarter tab pick; everyNthFrame 2 plus a
quiet-page screenshot (the screenshot repaints and loops).
Supersedes the relaunch-based recording and its activity-based tab selection.

## 2026-10-12 — A NativeAOT bx.exe front door, not a .NET rewrite

**Why:** per-call cost was the Bun CLI's process start (~70 ms of ~90). bx.exe
(dotnet/bx, 1.9 MB) posts the raw argv to the daemon's /argv, which parses and
renders with the same src/argv code the CLI uses, so output stays
byte-identical (parity test); ~50 ms saved per call. Verbs that need the
caller's process (stdin, run, agent, gc…) fall back to `bun src/cli.ts`.
**Rejected:** a .NET daemon (Playwright parity, two codebases, no measured
win once Chrome dominates); `bun --compile` (78 ms); job objects (Chrome
already dies within 363 ms of the daemon).

## 2026-10-12 — Refs are element identities, not scan generations

**Why:** a ref that expired on every `els` scan or navigation forced a re-scan
before nearly every click. The page keeps `window.__bx` (ref → WeakRef, element
→ ref) with numbers that grow per tab and are never reused, so a ref is stale
only when its element left the page. The winner of a resolution gets
`data-bx-ref` and the locator targets that attribute.
**Rejected:** CSS-path re-resolution (quadratic on big DOMs and wrong after
re-renders); keeping generations (the main source of `stale_ref` churn).
Supersedes the "refs go stale on navigation and els scans" behavior.

## 2026-10-12 — Target resolution ranks and reports ties

**Why:** first-match-wins picked "Save draft" for "Save" and hidden test-id
twins. One in-page pass scores visible candidates (exact name > exact text >
prefix > substring; dialog and viewport break ties); a tie at the top is
`ambiguous` with the candidates as refs unless `--first`. Only a modal
(`:modal` or aria-modal) restricts matching to itself.
**Rejected:** Playwright locator chains tried in order (fast to write, wrong on
real pages, no tie detection).

## 2026-10-12 — Batch is client-side only

**Why:** `bx -` and `bx do` loop POST /cmd inside one CLI process, which already
removes the per-command process start (~45 ms floor). A /batch endpoint would
add a second dispatch path and partial-failure semantics for ~1 ms more.
**Rejected:** a daemon /batch route.

## 2026-10-12 — Every command has a daemon-side deadline

**Why:** a busy-looping page hung `js`, `status` and everything behind them.
The client sends `x-bx-deadline-ms` (default 10 s, raised to timeoutMs + 5 s);
the daemon answers `deadline … during <step>` and discards the abandoned work,
since Playwright can't interrupt a hung evaluate. Drive and recordings size
their own.
**Rejected:** client-only timeouts (the daemon stays wedged); killing the tab
(loses the user's state).

## 2026-10-12 — Agent escalation only on capability failures; cost quoted from our own table

**Why:** escalating after a budget or wall-clock stop just spent more on the
same failure. A rung escalates only on the model's own fail report or a stall,
and hands up the full tab action log. The Agent SDK's bundled price table
predates the 5.5 models (Haiku billed at $5/$25), so `est=$` comes from
src/agent/pricing.ts on metered tokens and `sdk=$` is shown beside it.
**Rejected:** trusting `total_cost_usd`; escalating on any non-pass ending.

## 2026-10-12 — The active tab is held by identity

**Why:** an index shifted whenever tabs opened or closed, and any popup became
active, so an agent's popup hijacked the operator's next unpinned command. A
popup becomes active only when the active tab opened it.
**Rejected:** never activating popups (breaks the human "click opens a tab"
expectation).

## 2026-10-08 — The action log keeps the newest 1000 entries, with absolute indexes

**Why:** The log grew without limit, and some daemons run for hours. Every
reader already works from an index (an agent's start index, a recording's
start), so trimming moves a base offset instead of renumbering. An old index
just reads whatever is left. A recording holds its start index, so its
transcript is never trimmed mid-take. 1000 covers any agent run (their action
budgets are far smaller) and any realistic `bx flow` session.
**Rejected:** trimming by age (a slow manual session would lose its own
history); renumbering on trim (breaks every outstanding `sinceIndex`); no cap
plus a reset verb (nobody would call it).

## 2026-10-08 — The daemon serves /debug; the monitor lives in destedtui

**Why:** Hunting memory growth across a dozen daemons needs what only the daemon
knows: what's in flight, who sent it, per-page DOM/heap counters, ring and
action-log sizes. A process scan alone sees memory, not cause. So the daemon
keeps a bounded journal (last 200 commands, 50 clients) and serves it at GET
/debug, with POST /debug/gc and /debug/heapsnapshot for one-key experiments.
The TUI that reads it is a destedtui screen (`--bx`), next to the Procs screen
and its Win32 process scanner, not a bx verb. Reading /debug never counts as
activity, so watching doesn't defeat the idle exit. Callers identify themselves
through `x-bx-client` (Claude session id, else cwd) instead of a registration
step.
**Rejected:** a `bx top` verb inside bx (bx stays the automation tool; the
process-tree and session-label code already lives in destedtui); streaming
/debug over SSE (2s polling of a few KB is plenty and survives daemon
restarts); logging every command to disk in the daemon (the monitor's
`--log` memlog covers trend capture without adding daemon I/O).

## 2026-09-29 — Seed Chrome's OS-password check; idle daemons exit after 15 min

**Why:** On Windows, Chrome checks whether the OS account has a blank password by
calling `LogonUser(user, ".", "")`. That is an interactive logon (type 2), so
every check logs a failed logon: Security event 4625, `C000006A`, process
`chrome.exe`. Chrome stores the answer in the user-data-dir's `Local State`
(`password_manager.os_password_blank` / `os_password_last_changed`). Every bx
profile is its own user-data-dir, and agents create profiles freely: there were
about 215. On 2026-09-29, 67 of these failed logons in one day repeatedly locked
the Windows account (the lockout policy is 10 failures in 10 minutes), which
also blocked RDP. The first one in the Security log is that same day, when
Chrome and WebView2 updated to 154. The daemon now copies the already-computed
answer into the profile's `Local State` before every launch
(`daemon/osPassword.ts`). It takes the value from the user's real Chrome first,
since that recomputes after a password change, and falls back to any other bx
profile. Separately, daemons never exited, so dozens of Chromes piled up. The
daemon now shuts itself down after `BX_IDLE_MINUTES` (default 15) with no
`/cmd` activity and no recording in progress. `bx stop --all` is the manual
sweep.
**Rejected:** launching Playwright's bundled Chromium instead of Chrome. The
check lives in `chrome/browser` and runs in Chromium too. Also rejected:
relying on fewer profiles. That lowers the rate but gives no guarantee, and one
burst of agents still locks the account.

## 2026-08-07 — Recording selects the captured tab by action activity, not byte size

**Why:** Playwright's `recordVideo` writes one webm per page in the context;
`recordStop` used to ship the largest file by bytes. An idle tab with a looping
animation (a marketing hero rotator) encodes to a bigger webm than a busy tab of
mostly-static admin pages, so recording while a `bx agent` ran silently shipped
the wrong tab — a blank/idle video that looked fine by frame count. The action
log already stamps every entry with its tab id, so selection now tallies actions
per tab and picks the most-driven tab; bytes only break ties. A loud guard
throws when the winning tab saw zero actions but another tab was driven, so the
failure mode is an immediate error instead of a plausible-looking blank video.
The persistent ffmpeg console window during a record is Playwright's own
recordVideo encoder — bx cannot pass `windowsHide` into that internal spawn. The
real fix for BOTH bugs is to drop recordVideo and capture via CDP
`Page.startScreencast` on one chosen page + our own `windowsHide:true` ffmpeg,
which makes wrong-tab capture structurally impossible (record one known tab, not
"record every page then guess"). Deferred; `runCommand` got `windowsHide:true`
in the meantime so bx's own helper spawns stop flashing cmd.exe.
**Rejected:** byte-size selection (the bug), frame-count selection (falls into
the same trap — an idle animation has plenty of frames), silently shipping
whatever webm wins when a driven tab exists (must fail loudly).

## 2026-08-07 — npm package name is `bx-browser`; the bin and brand stay `bx`

**Why:** `bx` is squatted on npm. `bx-browser` keeps the brand first
(`bun add -g bx-browser`, `bunx bx-browser`) and the bin map still installs a
`bx` executable, so nothing user-facing changes. The `bx/flow` import alias in
flow files survives the rename via a tsconfig `paths` mapping (the runtime
alias was always the runner's onLoad rewrite, never package self-reference).
Skill installation is a first-class CLI verb — `bx install-skill` copies the
packaged skill to `~/.claude/skills/bx` cross-platform — because the two-line
install (`bun add -g bx-browser && bx install-skill`) is identical on macOS,
Linux, and Windows, and the website leans on that.
**Rejected:** `claude-bx` (trademark-adjacent), `browx`/`usebx` (renames the
brand), an npm postinstall hook for the skill (silent writes into ~/.claude
are hostile; an explicit verb is one command and auditable).

## 2026-08-07 — Real-time games are driven by in-page controllers, not model turns

**Why:** Round 4 proved a turn-based agent structurally cannot win a 60fps
game (read→decide→keypress is seconds per decision), while an agent-authored
controller injected through the app's per-frame hook won for $0.16 — and the
whole gap between that win and a $0.60 failure was entry discovery, not
gameplay. So: `drive` is a first-class primitive (install once, poll a
predicate daemon-side, replace-in-place to iterate at zero model cost) and
`bx agent` takes the entry recipe (--url/--enter) and win signal (--win) as
inputs instead of budget-burning discovery. --win is driver-verified before a
pass is accepted — the model's claim is not the evidence, the predicate is.
**Rejected:** letting the agent hand-poll via bx_js loops (a turn per poll,
the exact cost sink drive removes); trusting a model-reported pass when a
machine-checkable predicate exists.

## 2026-08-07 — Agent trailer reports metered AND estimated cost, rebased per rung

**Why:** "estimator ~3× pessimistic" was mostly a metering gap: an aborted
rung's spend never gets an SDK result message, so the trailer's metered cost
under-reported exactly when --budget fired. Est is now rebased to metered
truth at every completed rung boundary (drift cannot compound), cache writes
are billed (1.25×), and the trailer prints both `cost=$` and `est=$` — est is
the number to trust on aborted runs. Live check: est $0.04 vs metered $0.037.
**Rejected:** trusting per-message estimates across a whole ladder (drifts),
hiding est once metered exists (conflates the two on aborted runs).

## 2026-08-07 — Pointer drag mode = press-and-settle timing, not event type

**Why:** The SceneBeans Round 2 hypothesis ("touch-none DnD never sees
Playwright mouse events") turned out false — Chrome synthesizes real
PointerEvents from CDP mouse input. The actual failure mechanism: Playwright's
drag reaches its first move ~30ms after mousedown, which pointer-intent DnD
reads as a flick/scroll, and capture delivery matters. `drag --pointer`
dispatches synthetic PointerEvents with a default 120ms hold-then-pull,
per-step delays, and all moves/up delivered to the pointerdown element
(emulating setPointerCapture). Verified: pointer mode arms a
press-and-settle shelf every run; default mouse drag never does.
**Rejected:** trying to slow Playwright's mouse drag with waits (no capture
semantics, and mouse-mode timing under load is not a contract).

## 2026-08-06 — Concurrency = tab pinning with per-page ref registries

**Why:** A real-app shakedown ran 5 concurrent `bx agent`s and inferred an
isolation guarantee that didn't exist — all commands hit the single active
tab; results stayed coherent only because Haiku's open→read pairs are
adjacent. Made it real: stable per-page ids, optional `tab` field on
page-scoped commands, per-page ref registries/generations; every agent run
creates and pins its own tab and closes it on exit. Unpinned commands (the
human CLI) keep active-tab semantics.
**Rejected:** serializing agent runs (kills the fan-out value); documenting
the race as a caveat (a guarantee people rely on must be enforced).

## 2026-08-06 — "bx/flow" resolves via an entry-file onLoad rewrite

**Why:** Flow files import "bx/flow", unresolvable outside this repo. The
obvious fix — Bun `onResolve` aliasing the bare specifier — does not work:
on Bun 1.3.10 runtime plugins never receive bare specifiers (verified with a
catch-all filter). Instead `bx run` registers an onLoad hook filtered to the
exact flow file path and rewrites the quoted specifier to src/flows/api.ts.
Scoped per-file because onLoad must return contents for everything it
matches. Limitation: helper modules importing "bx/flow" are not aliased —
flows are single-file by design.
**Rejected:** onResolve (broken for bare specifiers), emitting absolute
import paths at synthesis time (machine-specific artifacts).

## 2026-08-06 — Action-log transcript is grafted post-distill, not a Transcriber

**Why:** video-to-prompt's `distill()` only invokes a `transcriber` when the
video has an audio track; Playwright recordings are silent, so a fake
Transcriber injecting the action log would simply never run. Instead the
harness runs distill without one, then rewrites `take.meta.transcript` and
re-derives transcript.txt / recording.json / report.md / MANIFEST.txt via the
library's exported builders (`buildReport` et al. exist for exactly this).
**Rejected:** synthesizing a silent audio track to trigger the transcriber
(wasteful, fragile); patching video-to-prompt (user's repo, and the builder
exports already cover it).

## 2026-08-06 — Daemon runs under Node; everything else under Bun

**Why:** Playwright's default CDP pipe transport uses stdio fds 3/4, which Bun
on Windows does not wire up — Chrome launches but the handshake times out
(180s); under Node it connects in ~400ms. The websocket fallback also fails
under Bun (`node:http` never emits `upgrade` to Playwright's `ws`). The daemon
(src/daemon/**) is therefore runtime-neutral (node:http/node:fs, zero `Bun.*`),
spawned as `node daemon.ts` — Node 22.18+ type stripping runs the .ts files
directly, no build step. Constraint: no non-erasable TS syntax in src/daemon/**
(no parameter properties, enums, namespaces). CLI, flows, agent driver, bench
stay on Bun.
**Rejected:** running the daemon under Bun (CDP pipe broken), connectOverCDP
websocket bridge under Bun (upgrade event never fires; shimming got the
handshake but no data), bundling the daemon to JS (adds a build step for no
gain).

## 2026-08-06 — Self-healing in-place build for the video-to-prompt git dep

**Why:** `github:dested/video-to-prompt` declares `main`/`types` into `dist/`
but ships only `src/` (no build on git install), so the package is unresolvable
as installed. `scripts/build-harness.ts` detects a missing dist and runs
`bun x tsc -p tsconfig.build.json --rootDir src` inside the dep before
bundling; `skipLibCheck` keeps its emitted declarations out of our strict
program. Durable fix is a `prepare` script in the video-to-prompt repo.
**Rejected:** bundling the dep's raw src into our TS program (~25 errors under
`noUncheckedIndexedAccess`), vendoring the source (drift), publishing to npm
now (user's call, separate repo).

## 2026-08-06 — video-to-prompt runs in-browser via harness page

**Why:** `dested/video-to-prompt` is browser-only by design; bx already
controls a browser, so `distill()` runs in an internal page and writes the
package via exposed bindings. bx's action log doubles as the transcript.
**Rejected:** porting it to Node (pointless), external ffmpeg pipeline
(duplicate of a tool that already exists and is battle-tested).

## 2026-08-06 — Agent SDK for the driver session

**Why:** typed tool definitions for bx verbs, persistent session (no 2–4s
`claude -p` spawn per step), mid-session model switching for the escalation
ladder, subscription auth.
**Rejected:** `claude -p` process-per-step (spawn latency), raw stream-json
(more plumbing, fewer types).

## 2026-08-06 — Two backends: managed profiles (v1) + playwright-crx bridge extension (v2)

**Why:** Chrome 136+ blocks CDP on the default user-data-dir and app-bound
encryption blocks cookie import, so real daily-driver profiles are reachable
only from inside an extension. playwright-crx gives full Playwright semantics
via `chrome.debugger`; a self-hosted sideloaded extension per profile connects
to bx's local daemon and registers by profile name (`bx --chrome work`).
Managed persistent profiles stay the default (headless, CI, no banner).
**Rejected:** CDP-attach to real profiles (blocked by Chrome), cookie import
(blocked by app-bound encryption), extension-only design (loses headless/CI).

## 2026-08-06 — Model tiers: Haiku drives, Sonnet escalates, main model judges

**Why:** distilled ~800-token DOM snapshots + a ~12-verb action space make
compilation a constrained translation task Haiku 4.5 handles; Sonnet takes
first-failure retries and indirection; visual verdicts go to the main session
as keyframes. Tier resolution is logged per task to tune with data.
**Rejected:** Sonnet-everywhere (slower, burns quota), Haiku-only (weak on
repair/judgment).

## 2026-08-06 — CLI + teaching skill, not an MCP server

**Why:** zero schema overhead (~10 tokens per Bash call vs hundreds per tool
schema), composable, output token-budgeted at the source.
**Rejected:** MCP server (schema weight, the exact failure mode of Claude in
Chrome).

## 2026-08-06 — Flows are typed TS artifacts

**Why:** tsc catches drift, flows double as regression tests, replay costs
zero model tokens.
**Rejected:** YAML (no type safety), re-driving flows with a model every run
(the Claude-in-Chrome cost model).
