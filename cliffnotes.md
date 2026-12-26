# bx — cliffnotes

Last updated: 2026-12-25

Purpose-built browser automation for Claude Code. A per-profile **daemon**
(runs under **Node** — not Bun; see decisions.md) holds one real Chrome via
playwright-core persistent contexts; the **CLI and flows** (run under Bun)
talk to it over localhost HTTP. Everything is token-budgeted at the source.

## Directory tree

```
src/
  protocol.ts        THE contract: Cmd union, results, budgets, targets
  constants.ts       dirs, headers, DEFAULT_DEADLINE_MS — zod-free so the CLI imports it cheaply
  cli.ts             bx entry: process concerns only (stdin, batch loop, timing) + the
                     CLI-only verbs (run install-skill doctor gc profiles stop help)
  client.ts          daemon discovery/spawn (node, detached), cmd<T>() fast path;
                     re-exports parseTarget/formatAction/CliError from src/argv
  script.ts          batch splitting: splitScript / splitWords (shell-style quoting)
  argv/              ⚠ shared with the daemon (Node type stripping: node:* only, no Bun.*)
    parse.ts         argv → Globals (+ MSYS repair, LOCAL_VERBS, deadlineFor, client tag)
    verbs.ts         every daemon verb: args → Cmd → result → stdout/stderr/exit (VerbIO)
    serve.ts         daemon POST /argv: whole command line in, CLI bytes out, or {fallback}
    format.ts        human renderers (actions, els, status, console/net, tabs)
    paths.ts         localFile / callerFile: a typed path → one this OS opens (/w, /mnt/c, \\wsl.localhost, both
                     directions); pathsForCaller: result paths back in a WSL caller's own form
    sizes.ts         phone / tablet / desktop / WxH, for viewport, check --at and b.check
    target.ts        parseTarget; envelope.ts response check; usage.ts USAGE; errors.ts CliError
  maintenance.ts     bx doctor / bx gc (Bun side; dry run unless --fix / --yes; never follows links)
  chromeInstall.ts   bx chrome install: Bun.build of extension/ into ~/.bx/extension
  daemon/            ⚠ Node runtime: no Bun.*, no non-erasable TS syntax
    daemon.ts        node:http server, routes (/health /cmd /debug* /shutdown /fixture /harness*)
    session.ts       browser lifecycle + self-heal relaunch, every command, adaptive settle,
                     action deltas, active tab by identity, step() labels for deadlines
    resolve.ts       target resolution: identity refs (in-page window.__bx), one ranked pass,
                     ambiguous ties, visible-only; scanEls for els/open/then
    serialize.ts     js: statements-or-expression wrapping + in-page JSON serializer
    orphans.ts       orphan Chrome per profile, profile-lock clearing, snap pruning
    actionLog.ts     the action log, capped at the newest 1000 entries; absolute indexes, held during a recording
    debug.ts         /debug: Journal of every /cmd (in flight, last 200, totals, clients), process + loop counters, gc, heap snapshot
    journalFile.ts   the command log on disk: ~/.bx/journal/<day>.jsonl, every finished command, repeats within a
                     minute counted; 30 days, 50 MB a day (then only failures and --chrome), 500 MB in all
    expiry.ts        profiles that go away: bx.json stamp on a new one, the sweep 30 s after a daemon starts, keep
    input.ts         did the page get the click or key? performance.eventCounts before and after, resend, then error
    hideWindows.ts   forces windowsHide on every child_process.spawn (imported first; stops ffmpeg console windows)
    upload.ts        bx upload: file checks, finding the (hidden) file input behind a target, what it received
    check.ts         bx check's in-page half: too wide, cut off, sticking out, broken images. Everything people do on
                     purpose (ellipsis, clamp, mask, clip-path, scrollers, closed or off-screen parts) stays quiet
    distill.ts       els in-page scan: shadow DOM, same-origin iframes, modals, --clickables
    observe.ts       console/net circular buffers tagged by tab, net ids + netBody, per-action error marks
    osPassword.ts    pre-launch seed of Chrome's OS blank-password cache (stops failed Windows logons)
    gpu.ts           --gpu: DXGI adapter lookup (PowerShell) → --use-adapter-luid, per launch
    relay.ts         bx --chrome: WS relay on :7311 — /extension (the bx extension, Origin-pinned) and
                     /cdp/<token> (Playwright); fakes browser-level CDP, forwards tab sessions, aliases
                     newCDPSession; never forwards Browser.close, closes only bx-opened tabs. Asks every tab
                     a question first and shows Playwright only those that answer (RelayTab.askedAt)
    relayWire.ts     extension ⇄ relay JSON messages (zod), BRIDGE_PROTOCOL, EXTENSION_ID; also bundled
                     into the extension
    record.ts        recording V1: start/stop/mark/save/status/distill, ring buffer, follow,
                     package (video.webm, transcript.txt, recording.json), background distill
    screencast.ts    CDP Page.startScreencast per tab → paced frames → our own ffmpeg (VP8, or VP9 on ffmpeg-1013)
    harness/harness.ts  browser-side: runs video-to-prompt distill() in-page
  flows/
    api.ts           flow() + FlowContext (what "bx/flow" resolves to)
    runner.ts        bx run: one flow (runFlow: steps, then PASS/FAIL, which Game Creators Club's runner parses) or
                     many (runSuite: a line each, --parallel, --json); flowFiles turns folders and names into files
  bench/bench.ts     bun run bench → bench-results.json
extension/           the bx Chrome extension (MV3): manifest.json (key pins the id), src/background.ts
                     (lend/take back, chrome.debugger, CDP forwarding, judge() = what the button says; own
                     tsconfig), src/board.ts + boardWire.ts (the line to Sal Widgets' bx panel), icons/
fixtures/app/        "TaskBox" test app served by the daemon at /fixture; layout-broken.html and layout-fine.html (bx check); upload.html (?case=hidden|button|label|late|two)
flows/examples/      canonical user-facing flow examples
skill/SKILL.md       the Claude Code skill (installed via `bx install-skill`): the everyday loop only
skill/topics/*.md    `bx help <topic>`: flows, games, record, upload, chrome, setup (a new file is a new topic)
scripts/build-harness.ts  Bun.build bundle of harness.ts (+ self-heals dep dist)
scripts/build-frontdoor.ts  on Windows: dotnet publish → dist/bx.exe (no build servers: no console windows); in
                     WSL: the same source in the .NET SDK container → dist/linux/bx, and ~/.bx/windows-home
dotnet/bx/           the NativeAOT front door (Program.cs), one source for both. Posts argv to /argv; for
                     LOCAL_VERBS, no daemon, or {fallback} it runs `bun src/cli.ts` (in WSL: execs bx.exe)
tests/smoke.test.ts  live daemon suite (bun test), profile "bxtest"
tests/answers.test.ts  what bx says: popups, HTTP errors, page-scoped console/net, cut text, rows and values,
                     viewport, b.until (live daemon, profile "bxtest-answers", fixtures/app/answers.html)
tests/wsl.test.ts    BX_WSL_LIVE=<p>, in WSL: dist/linux/bx against a Windows daemon (paths, stdin, exits, session)
tests/journal.test.ts  the command log: repeats, caps, old days (no browser)
tests/flows.test.ts  the runner's pure parts + the bx/flow alias (no browser)
tests/record.test.ts recording unit tests; BX_RECORD_LIVE=<p> adds live start/mark/save/follow/mp4
tests/screencast.test.ts  frame pacing, ring caps (no browser)
tests/encoder.test.ts  live encoder on Playwright's ffmpeg: mixed frame sizes, stop before any frame (skips without it)
tests/argv.test.ts   argv core unit tests; BX_PARITY_PROFILE=<p> adds live bx.exe vs bun parity
tests/actionLog.test.ts  action-log cap: absolute indexes across trims, recording hold (no browser)
tests/resolve.test.ts    resolver scenarios in a real headless Chrome (re-runs itself under Node)
tests/serialize.test.ts  js wrapping + serializer (no browser)
tests/observe.test.ts    ring wrap, tab filter, net entry lifecycle (no browser)
tests/maintenance.test.ts  doctor/gc incl. junction safety (no browser)
tests/gpu.test.ts    --gpu adapter parsing/choice, daemon launch argv (no browser, no DXGI)
tests/chrome.test.ts bx --chrome end to end: Playwright's Chromium with the extension loaded, a lent
                     window driven through a real chrome daemon (relay port 7381, panel 7382; skips without Chromium)
tests/relay.test.ts  the relay alone: a fake extension and a fake Playwright, message order forced (port 7383)
tests/paths.test.ts  Windows ⇄ WSL path spelling (no browser)
tests/script.test.ts, tests/target.test.ts  batch splitting, parseTarget (no browser)
site/                bx.dested.com landing ("lines, not pages"; plans/2026-11-10-site-launch.md
                     has the visual system and where every number comes from). Vite + React +
                     Tailwind v4, prerendered at build and hydrated.
  src/App.tsx        section order only
  src/components/    Hero (printing session), Evidence (turn cost, page stacks, the four
                     replies, call strips), Product (flow replay, how it works, extras),
                     Closing (limits, install, footer), Slip (a printed reply), CopyButton
  src/data/          session.ts (hero capture), bench.ts (head-to-head numbers),
                     replies.ts (verbatim tool replies, flow + replay); skill-source.ts is generated
  src/index.css      @theme tokens + the slip, stack and print-animation classes
  og.html, src/og.tsx  dev-only social card; public/og.png is a 1200x630 screenshot of it
Dockerfile, drydock.yaml, .github/  DRYDOCK-MANAGED (portal regenerates — don't hand-edit)
```

## Concept → file

| Want to change… | Edit |
| --- | --- |
| A command's wire shape / add a verb | protocol.ts, then session.ts (impl), argv/verbs.ts (parse+print), argv/usage.ts, skill/ |
| Element list contents/format | daemon/distill.ts |
| Target matching order | daemon/resolve.ts + the Targets comment in protocol.ts |
| Post-action settle / deltas | daemon/session.ts settle(), runAction |
| Cleanup (orphans, locks, disk) | daemon/orphans.ts, maintenance.ts |
| A verb's flags, Cmd mapping or human output | argv/verbs.ts (+ format.ts); the CLI and bx.exe both pick it up |
| Which verbs bx.exe hands to bun | LOCAL_VERBS in argv/parse.ts AND LocalVerbs in dotnet/bx/Program.cs |
| How long profiles last | daemon/expiry.ts |
| What `console`/`net` count as "this page" | daemon/observe.ts DocTracker, queryConsole/queryNet |
| What becomes of a popup | daemon/session.ts onDialog/withDialogs, argv/format.ts formatDialog |
| Page size | daemon/session.ts viewport/applyView; presets in argv/verbs.ts |
| Upload: which input a target means | daemon/upload.ts + session.ts uploadTarget() |
| Output budgets | protocol.ts BUDGET |
| Flow verbs | flows/api.ts |
| Recording/distill package | daemon/record.ts + daemon/harness/harness.ts |
| What the toolbar button or Sal Widgets' bx panel says about a window | extension/src/background.ts judge() + BUTTON; contract in plans/2026-12-16-bx-widget.md |
| The command log's fields | daemon/journalFile.ts JournalLine (add only: Sal Widgets reads it) |
| bx --chrome (lending, attach, relay) | extension/src/background.ts, daemon/relay.ts, relayWire.ts (bump BRIDGE_PROTOCOL on a break) |
| What a monitor sees (/debug payload) | protocol.ts "Debug surface" types, daemon/debug.ts collectDebug, session.ts debugInfo |

## Runtime split (the #1 gotcha)

- `src/daemon/**` runs under **Node 22** via type stripping: node:* APIs only,
  no `Bun.*`, no enums/namespaces/parameter properties. Spawned detached via
  node:child_process (Bun.spawn children die with the parent on Windows).
- Everything else runs under Bun. scripts/build-harness.ts uses Bun.build; the
  daemon shells out to it rather than importing it.

## Gotchas

- ⚠ Every daemon on the machine runs straight from this tree, so a half-finished edit under `src/` stops other
  sessions' daemons from starting (2026-12-16: "does not provide an export named JOURNAL_DIR"; Bakeoff hit it;
  2026-12-25: an undefined name, for about a minute). Make a multi-file change with one script that typechecks and
  puts `src/` back when it's red.
- `console` and `net` answer for the document on screen (`page: true` on the wire) and count what they left out. The
  wire default without `page` is still everything, which is what flows use.
- Popups are cancelled unless the command says `--accept` or `--answer`, and every one is reported on the command it
  opened under. Under --chrome, one on Sal's own tab is left for him.
- In WSL, `bx` (dist/linux/bx) sends its cwd and paths in Linux form plus `wsl: <distro>`; the daemon translates both
  ways (argv/paths.ts). A verb that takes a file must go through `callerFile`, and one that prints a path must be in
  `pathsForCaller`. A new `BX_*` variable the Windows side reads goes in `HandedOver` in Program.cs.
- A new profile gets a `bx.json` stamp and expires; one without a stamp never does. Don't stamp existing profiles.
- **One tree, two OSes (since 2026-11-04).** `W:\code\bx` is the only copy; Windows runs it through
  `\\wsl.localhost\sal\w\code\bx` links (bun global link, `W:\code\bx\dist` on the user PATH), so `node_modules` holds every
  platform's packages. Reinstall from scratch with `bun install --os='*' --cpu='*'`; never `bun install`
  from the Windows side, and a plain one in WSL only on an existing tree.
- `cmd<T>` trusts the daemon's payload shape — compile-time contract only. If a
  session.ts return shape changes, argv/verbs.ts and flows/api.ts break at runtime
  with no tsc error. Change protocol.ts first, then grep call sites.
- Refs are element identities (daemon/resolve.ts, in-page `window.__bx`): they
  survive els scans and go stale only when the element leaves the page; numbers
  grow per tab and are never reused. Resolution marks the winner
  `data-bx-ref="<id>"` (visible in the DOM; the 16 newest marks are kept per
  document). Flows never use refs. Commands honor the optional `tab`
  pin (stable page id); every flow is pinned to its own tab — that is the
  concurrency guarantee. A pinned console/net sees only its own tab.
- The active tab is held by Page identity, not index: a popup becomes active
  only when the active tab opened it; anything else opens in the background and
  the action's delta reports `newTab`.
- Every command runs under a daemon deadline (header `x-bx-deadline-ms`, default
  10 s, raised to timeoutMs + 5 s). A busy page answers `deadline … during <step>`
  instead of hanging; the abandoned work's result is discarded.
- The CLI posts straight to the run file's port and only spawns a daemon when
  the connection is refused — a request that reached a daemon is never resent.
- Verb parsing/rendering lives in src/argv/ and also runs inside the daemon
  (/argv for bx.exe). Keep it Node-safe; stdin reading stays in cli.ts. bx.exe
  output must stay byte-identical to `bun src/cli.ts`: a new served verb goes
  through runVerb, then `bun run build:frontdoor` and
  `BX_PARITY_PROFILE=<p> bun test tests/argv.test.ts`.
- bx.exe falls back to bun only when nothing ran (no run file, refused,
  {fallback}, 400/401/404). /argv's --json "ms" is daemon time only.
- ⚠ Nothing bx or its scripts spawn may open a window: windowsHide (Node/Bun),
  CreateNoWindow (.NET), no shell:true / cmd /c / start; dotnet builds only via
  scripts/build-frontdoor.ts (leftover MSBuild/compiler servers opened consoles).
- A dead browser is relaunched on the next command (`relaunched: true`,
  `status.relaunches`); its old tab ids answer `no_page … lost`.
- New session command handlers: `runAction(cmd, cmd.tab, perform)` +
  `pageFor(cmd.tab)` — never `ensurePage()` directly.
- A running daemon keeps the code it started with: a new option or verb reaches a profile after `bx stop`, or once it
  has idled out. An older daemon ignores an option it doesn't know.
- `bx check` was tuned on real sites (Wikipedia, GitHub, Stripe, MDN, Tailwind, Hacker News, the board). When it cries
  wolf, add the pattern to fixtures/app/layout-fine.html first. Another site's failed request, a 4xx to a script and
  an aborted request never fail it.
- `bx run`'s "bx/flow" alias rewrites the ENTRY flow file only (Bun onLoad
  hook); a helper module importing "bx/flow" won't resolve. Flows stay
  single-file.
- Git Bash mangles `/`-leading args (MSYS path conversion); cli.ts repairs
  exact-EXEPATH prefixes in main(). Belt-and-braces: MSYS_NO_PATHCONV=1.
- For minutes at a time Chrome can acknowledge a click or key the page is never sent (verify.md has the history).
  daemon/input.ts counts pointerdown/keydown in every frame before and after, sends it again and fails with "Chrome
  took the click 3 times". Drags aren't covered. A burst of click-flavoured smoke failures that says none of that is a
  real one.
- A tab behind another one draws at full speed until its first click, then one frame a second (rAF, and with it every
  mouse move). So a background tab in a headless browser gets a window of its own (session.ts openWindow). A headed one
  doesn't: a window would pop up on the desktop.
- `click` is Playwright `locator.click()` — a **trusted** CDP click
  (`isTrusted=true`), NOT a synthetic `dispatchEvent`/`el.click()` (the only
  synthetic dispatch is the pointer-drag helper at session.ts ~786, which `click`
  never touches). It drives React delegation and SPA/Next `<Link>` routers exactly
  like a human click — proven against a Link-mimic fixture (delegated onClick
  fired, preventDefault ran, history route happened). So "bx doesn't follow an
  in-app link, a real click does" is app/timing-specific (popover unmounting the
  anchor on mousedown; or state read before the async client transition settled),
  never a harness synthetic-click limitation. Verify routes with `expect url`/
  `expect text` (they retry), not a bare `js location.pathname` right after.
- `video-to-prompt` (git dep) ships no dist; scripts/build-harness.ts builds it
  in place on demand. Durable fix = `prepare` script in that repo (user's).
- Recording never relaunches Chrome: it is a CDP screencast of one tab (or the
  active tab with `--follow`) piped into our own ffmpeg. Every frame is captured
  (everyNthFrame 2 dropped single repaints); pacing to 25 fps happens downstream.
  A still page sends no frames, so start races a screenshot against the first.
  Headed Chrome on a retina Mac returns that screenshot at 2x (2560x1600 for a
  1280x800 clip, devicePixelRatio 1); the encoder's filter scales any frame
  bigger than the recording size down, or `pad` fails with -22 and nothing is written.
  Never run Playwright's recordVideo or page.screencast on a recorded page.
- Distill runs in the background after `record stop` (status lists it under
  `distilling`); `--distill` waits. Report wording says "action log", never
  speech. Packages are local only; recordings/ is gitignored.
- expect returns pass:false as ok:true data — only the CLI turns it into exit 1.
- One daemon per profile; ~/.bx/run/<profile>.json is the discovery file.
- `--chrome` = profile "chrome" (CHROME_PROFILE, constants.ts): that daemon never launches Chrome; it runs
  the relay on fixed port 7311 (BX_CHROME_PORT; one per machine, Windows and WSL share localhost) and waits
  up to 3.5 s for the extension, then for a lent window (every lending profile ready, 3 s grace). Session.chrome guards every launch-only step
  (seedOsPasswordCheck, --gpu, profile locks, viewport) and every bringToFront. `context.close()` must
  never run in --chrome: it closes pages; close() drops the connection instead. An unpacked extension
  doesn't update itself: `bx chrome install` (bump the manifest version), and the daemon tells a connected one
  to reload (0.2.0 on; older ones need the reload click in chrome://extensions). Lent windows survive it.
- ⚠ --chrome: one tab that never answers (an alert left open, a hung page) used to block Playwright's connect and
  then cost 5 s on every command. The relay asks each tab `1` and announces it only once it answers; `status`
  lists the others as stuck and they join when they recover. Don't announce a tab any other way, and don't
  wait on page counts without a bound from `relay.announced().lastAt`.
- ⚠ `connectOverCDP` must keep `isLocal: true`. Without it Playwright treats Chrome as remote: upload files go through
  the relay as base64 and anything of 50 MB or more is refused. Chrome also answers `Not allowed` to DOM.setFileInputFiles
  when the extension's "Allow access to file URLs" is off (on by default when unpacked; changing it drops the lent windows).
- ⚠ chrome.debugger delivers answers and events on separate paths, so an event can overtake an answer. Playwright
  listens for execution contexts only after Page.getFrameTree is answered; one that slips in front is lost and
  every later evaluate on that page hangs. The relay holds a session's events while that answer is out.
- bx has no command that lends a window, on purpose: the toolbar button and the switch in Sal Widgets are Sal's
  approval. Never add one. `tab new` opens beside the tab bx is working on, else in the newest lent window.
- Daemons exit after `BX_IDLE_MINUTES` (default 15) with no /cmd and no active
  recording or background distill. `bx stop --all` sweeps every daemon and clears stale run files.
- ⚠ Every Chrome launch must be preceded by `seedOsPasswordCheck(profileDir)`.
  On a cold profile, Chrome checks for a blank Windows password with a real
  (failed) interactive logon, and a burst of those locks the Windows account.
  Any new launch path must call it.
- Launch prefs (`--headless`, `--gpu`, `--sound`, `--chrome-arg`, `BX_GPU`, `BX_CHROME_ARGS`) apply only when a
  command STARTS the daemon (client.ts launchArgs → daemon argv → Session). A running daemon keeps its
  own; a different `--gpu` gets a stderr note. `--gpu` re-resolves the adapter LUID on every launch,
  self-heal included. In WSL, `bx` hands them to bx.exe; a hand-typed `bx.exe` gets only what WSLENV names.
- `bx tab close --all` reopens one blank tab after closing every page — closing
  the last page of a persistent context can take the browser (and the daemon's
  usable context) down with it, so the blank keeps the context alive. Don't drop
  it. `--others` keeps the active tab; plain `tab close` is unchanged. A flow
  closes its own tab (FlowContext.close), not by these.
- `/debug` has outside consumers: destedtui's bx screen (`destedtui --bx`,
  `bxtop`, G:\code\destedtui src/lib/bx.ts) parses it with its own zod mirror,
  and sal-widgets' Fleet row (G:\code\sal-widgets\src\SalWidgets.Core\Health\BxWatch.cs)
  reads `data.pages.length` every 15 s plus the run files' pid/port/token.
  Keep changes additive (new optional fields are fine; renames and removals
  break it) and bump `DEBUG_VERSION` for a breaking change. Reading /debug must
  never touch `lastActivity`, or a monitor keeps every daemon alive forever.
- Every CLI request carries `x-bx-client` (Claude session id, cwd, pid, verb)
  so /debug can say who drives a daemon. It's informational: the daemon never
  rejects a request over it.
- Daemons spawn with `--expose-gc` (client.ts) so /debug/gc can force a full
  collection; a daemon from before 2026-10-08 reports `gcExposed: false`, and
  an older one 404s /debug entirely ("old daemon" in the monitor).
- The action log (`session.actions`, daemon/actionLog.ts) keeps the newest
  1000 entries. Readers hold ABSOLUTE indexes (`nextIndex`, `entry.index`):
  read through `actions.since(i)`, never by array position, or a trimmed log
  hands back the wrong entries. A recording calls `holdFrom(start)` so its
  transcript can't be trimmed mid-take; anything else that needs a long
  unbroken stretch must hold it the same way.

## Routes / URLs

- Sal Widgets' bx panel: ws://127.0.0.1:7312/chrome, served by Sal Widgets; the extension in each Chrome profile
  connects to it (board.ts).

- bx --chrome relay: 127.0.0.1:7311 — ws /extension (Origin chrome-extension://gfkmakpkaeipgjojafigkemjbchiejoc),
  ws /cdp/<token> (in-process Playwright only).
- Daemon: 127.0.0.1:<random port> — /health, /cmd (token), /shutdown (token),
  /debug, /debug/gc, /debug/heapsnapshot (token; heap snapshots land in
  ~/.bx/heaps/), /fixture/* (TaskBox), /harness* (recording distill page).
- Fixture views: #/login (demo@taskbox.test / hunter2), #/tasks, #/settings,
  #/game (canvas mini-game: window.__game state, keys hook, pointer shelf).

## Status

- v1 complete: verbs (incl. canvas mouse/drag/key/wheel + `drive` in-page
  controller), flows, recording+distill, bench, skill, bx.dested.com.
  Real-time-game driving live-proven (SceneBeans Round 4). `bx agent` was
  removed on 2026-12-26 (decisions.md); the verb answers with what to do instead.
- npm: publishes as `bx-browser` (bin `bx`); `bx install-skill` copies
  skill/SKILL.md to ~/.claude/skills/bx. ⚠ npm still has 0.1.0 from 2026-08-07: publish
  before pointing anyone at `bun add -g bx-browser`. Site build snapshots the skill via
  site/scripts/gen-skill.ts → src/data/skill-source.ts (nothing imports it today).
- Site dev: `bun run dev` in site/ (portless, name "bx"), or `bunx vite --port 7310` for a
  plain http://127.0.0.1:7310. Every number and transcript on the page is captured output;
  change one only with its source (see the plan above).
- `bx --chrome` (2026-11-27): the bx extension lends Sal's own windows to bx through the relay;
  plans/2026-11-27-bx-chrome-extension.md. v2 still planned: `bx watch`.
