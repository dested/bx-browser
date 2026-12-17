---
name: bx
description: "Drive, verify, and record web apps through the bx CLI (token-budgeted browser automation). Use INSTEAD of browser MCP tools (claude-in-chrome/computer-use) whenever the task is: open a page, click through a UI, fill forms, verify a fix or behavior, capture console/network errors, record a workflow, run/author a regression flow, or drive a canvas/game. Trigger on: 'open the app', 'click through', 'verify in the browser', 'check the console', 'record this flow', 'test the game', URLs of local dev servers."
---

# bx — browser automation as a CLI

A background daemon owns a real Chrome with a persistent profile (logins survive
between sessions). Every verb is a plain Bash call — no tool schemas, no
screenshot loop. Output is budgeted at the source (`els` ~800 tokens, `text`
~2000, console/net 30 entries), so never ration `bx els`. Act on text, not
pixels; screenshot only when the question is genuinely visual.

## `bx agent` is the default. Hand-driving is the exception.

If the work can be phrased as a task with a checkable outcome — "log in and
check the invoice list", "add an item and verify the total", "reproduce the
toggle bug" — delegate it. Do not drive step by step first "to see the page";
the agent orients itself faster and cheaper than you can, and your context
stays clean. Hand-drive ONLY for: a single quick lookup (one `els`/`text`),
ground-truth setup before judging an agent, or interactive debugging where you
must see each intermediate state. When in doubt, delegate.

```bash
bx agent "log in as demo@acme.test and verify the invoice list loads" --save invoices
```

- Runs on **Haiku** (one-shot Sonnet escalation on failure) and returns a
  ~300-token pass/fail report with evidence. Ends with a trailer —
  `tier=haiku turns=6 wall=25.9s est=$0.0021 sdk=$0.1034` — quote it when reporting.
- Quote `est=$`, always: it is the dated price table in `src/agent/pricing.ts`
  applied to metered tokens, and includes an aborted rung's spend. `sdk=$` is the
  Agent SDK's own price table, which has lagged new models — don't quote it.
- `--opus` allows one FINAL escalation Sonnet → Opus 5.5. Complex flows only
  (long multi-page journeys, gnarly canvas work) — ~2.5× Sonnet cost. Don't pass
  it by default; add it when a Sonnet attempt already failed on a task that
  genuinely needs the extra reasoning. `--model opus` runs Opus directly.
- Measured (bench suite, 2026-10-12): Haiku 5.5 passed 12/12, median 7.5
  turns (p90 9), ~15s, ~$0.002 per task at list price; Sonnet 5.5 12/12 at
  ~$0.04; Opus 5.5 12/12 at ~$0.09. Canvas and drive tasks run ~140s — raise the budget with
  `--max-turns 60` for multi-step game work.
- Every run writes a full turn-by-turn transcript to `~/.bx/agent-runs/` (path
  in the trailer); `--verbose` streams it live to stderr; a heartbeat line
  (turn · est cost · last action) prints every ~10 turns regardless. A failed
  run's report says where it got stuck — read it before re-running.
- **Set `--budget <usd>` on anything exploratory** (e.g. `--budget 0.25`) and
  `--max-wall <s>` on anything unattended — the run aborts cleanly with a fail
  report instead of burning the full escalation ladder. Stalled rungs (same
  actions repeating, no progress) end early and escalate on their own.
- Canvas wayfinding caveat: the agent verifies canvas state well via `bx_js`,
  but it cannot FIND an unlabeled target on a canvas it can't see. For
  canvas-first apps, put an app-exposed handle in the instruction (e.g. "use
  window.__studio to open the first game's editor") — that is the intended
  path, and blind pixel-guessing is what burns budgets.
- **Fan out freely.** Every agent run is pinned to its own browser tab with its
  own element refs — concurrent agents cannot interfere with each other or with
  your own bx commands (which use the active tab). Tested 5-wide; launch
  independent read/verify tasks in parallel, one Bash call each.
- `--save <name>` writes the actions AND passing assertions to
  `flows/<name>.flow.ts` — replayable forever at zero model tokens.

Drive verb-by-verb only for quick single lookups, exploratory poking, or when
you must see intermediate state yourself.

## Driving by hand

```bash
bx open https://myapp.localhost      # navigates, prints title + numbered elements
bx els                               # [1] link "Home"  [3] button "Save changes"
bx click 3                           # act on the ref
bx fill 5 "me@example.com"
bx expect text "Saved"               # exit 1 if it fails
```

A ref names the element itself: it survives later `els` scans and goes stale
(`stale_ref`) only when that element leaves the page, e.g. after navigation.
Text targets (`bx click "Save changes"`) survive re-renders too.

**Target syntax** (auto-detected): `@3` → ref (a bare `3` is a ref when that ref
exists, otherwise text); `#id`, `.class`, `[attr]`, `//xpath`, `css=`, `xpath=`
→ selector; `text:`, `testid:`, `label:`, `role:<role>[:<name>]` force a kind;
anything else → text. Only visible elements match. The best match wins (exact
name > exact text > prefix > substring); a **tie answers `ambiguous` with the
candidates as refs** — pick one with `@N`, or pass `--first` / `--exact`. With
a modal open, matching is scoped to the modal.

**Every action reports what changed** — url, title, dialog, alerts, `dom +N −M`,
focus, a new background tab — so you rarely need a follow-up `els`. Chain the
look into the same call with `--then els|text|snap`, or wait for the outcome
with `--until "<text>"`. Actions settle adaptively (DOM + the action's requests
go quiet, capped at 1s); `--settle 0` skips it.

| Verb | Syntax | Notes |
| --- | --- | --- |
| open | `bx open <url>` | navigate; prints title + element list |
| els | `bx els [--all] [--filter <text>]` | numbered interactive elements |
| click / fill / select | `bx click <target>` · `bx fill <t> <v>` · `bx select <t> <v>` | auto-wait |
| upload | `bx upload <target> <file...>` | local files into a file input, any size; see "Upload files" |
| press | `bx press <key>` | one-shot key/chord: `Enter`, `Control+a` |
| wait | `bx wait <text\|selector\|ms>` · `--idle` · `--gone <t>` · `--url <part>` · `--js <expr>` | number = sleep, else wait visible |
| expect | `bx expect text\|url\|visible\|not-visible <value>` | exit 1 on fail; `--timeout <ms>` |
| els | `bx els --diff` · `bx els --clickables` | only what changed · include cursor:pointer divs |
| text / js | `bx text [target] [--md]` · `bx js <code \| - \| @file.js>` | budgeted reads; js takes statements, last expression is the result |
| console / net | `bx console [--filter <re>]` · `bx net --failed` · `bx net body <id>` | errors first; a pinned agent sees only its tab (`--all-tabs` for every tab) |
| snap | `bx snap [path] [--full] [--el <target>] [--jpeg]` | downscaled image path — `Read` it only if needed |
| tabs | `bx tabs` · `bx tab <n>` · `bx tab new [url]` · `bx tab close [--others\|--all]` | `--others` keeps the active tab, `--all` closes every tab — clean up when done |
| run | `bx run <flow.ts> [--record]` | replay a flow; zero model tokens |
| drive | `bx drive --install "<js>" --until "<expr>" [--timeout <ms>] [--poll <ms>]` | in-page controller + poll; exit 1 on timeout |
| agent | `bx agent "<task>" [--model haiku\|sonnet\|opus] [--opus] [--save <n>] [--max-turns <n>] [--budget <usd>] [--max-wall <s>] [--url <u>] [--enter <js>] [--win <expr>] [--verbose]` | delegate |
| record | `bx record start [slug] [--follow\|--tab <id>] [--ring <s>]` · `mark "<t>"` · `stop [--distill] [--mp4]` · `save --last <s>` · `status` | see "Record a walkthrough" |
| batch | `bx do "click Save; expect text Saved"` · `bx -` (stdin, one per line) | one process, ~1–3 ms per command after the first; stops at the first failure |
| admin | `bx status` / `bx profiles` / `bx stop [--all]` | daemon lifecycle; idle daemons exit after 15 min |
| upkeep | `bx doctor [--fix]` · `bx gc [--older-than 14d] [--caches] [--yes]` | orphaned Chromes, stale locks, old profiles; dry run unless `--fix` / `--yes` |

Global flags: `--profile <name>` (default `default`), `--chrome` (the user's
own Chrome, below), `--headless`, `--json`
(includes an `ms` timing field), `--timeout <ms>`, `--deadline <ms>`.
`BX_TIMING=1` prints wall time to stderr per command. The daemon starts on
first use, one per profile. Every command runs under a deadline (10s, or
`--timeout` + 5s): a page stuck in a busy loop answers `deadline … during
<step>` instead of hanging. A crashed browser relaunches on the next command
(old tab ids then answer `no_page`).

**WebGL on the wrong GPU (Windows, iGPU + discrete card):** Chrome puts all
WebGL on one adapter, and `powerPreference` can't move it. Start the daemon
with `--gpu high-performance` (or `--gpu nvidia`, `--gpu 4090`, any part of
the adapter name; `low-power` for the iGPU): bx pins Chrome with
`--use-adapter-luid`, read from DXGI at every launch. It applies only when that
command starts the daemon, so `bx --profile <p> stop` first; `bx status` shows
the adapter. `BX_GPU` sets a default; `--chrome-arg <switch>` (repeatable) or
`BX_CHROME_ARGS` passes any other Chrome switch.

**Sound:** headless Chrome is muted, tab capture included. `--sound` on the
command that starts the daemon leaves it unmuted.

## Upload files

```bash
bx upload 'input[type=file]' /w/junk/app/a.mp4 'W:\junk\app\b.mp4'   # hidden inputs match too
bx upload "Select files" ./photo.png                                  # a button: bx clicks it and answers the chooser
```

`<target>` is the input (by selector, or by its name, id, test id or label), or
the button that opens the file chooser. When nothing matches and the page has
exactly one file input, bx uses that one and says so. Chrome opens the files
itself, so size doesn't matter. All the files for one `multiple` input go in one
call. The result lists what the input received, and that is all it proves: wait for the
app's own sign that the upload finished (`--until "<text>"`, `bx wait`).

- A missing file exits 1 (`file_not_found`) before the page is touched.
- If the target opens a menu or a dialog rather than a chooser, `bx click` it
  first, then `bx upload 'input[type=file]' …`.
- `bx agent` can't upload: do that step yourself.

## The user's own Chrome: `bx --chrome`

Only when the user asks for their own Chrome in this conversation: never on
your own, and never because a window happens to be lent. Then use `--chrome`
in place of `--profile`. It drives only the windows the user lent bx: they click the green
**bx** button in Chrome's toolbar on a window, and click it again to take it
back (or use that window's switch in Sal Widgets' bx panel). You can't lend
yourself a window, so never try. Every verb works the same (`bx --chrome els`, `open`, `click`, `snap`,
`tab new`, `record`, `agent`).

- `no_chrome` (exit 3) means nothing is lent, or the extension isn't installed
  or is out of date. Ask the user to click bx on the window you may use, and
  wait. Never work around it with a profile.
- The tab the user is looking at is the active tab. `tab new <url>` opens a
  background tab in the window you're working in. Several lent windows can be
  several accounts: `bx --chrome tab <n>` on a tab of the right one first. `tab close` closes tabs bx opened;
  on the user's own tabs it only lets go, and the tab stays open.
- `bx --chrome stop` lets go of every window; it never closes Chrome or a
  tab. Chrome shows "bx started debugging this browser" while bx is attached.
- A JS dialog (alert, confirm, "Leave site?") on the user's own tab is left
  for them, so a command that trips one runs into its deadline: tell the user.
- A tab that doesn't answer (an alert left open, a hung page) is left out and
  holds nothing up; `bx --chrome status` lists it under `stuck`, and it comes
  back by itself. If it's the one you need, tell the user what to close.
- `upload` needs the extension's "Allow access to file URLs" switch (on by
  default for an unpacked extension). If it's off, the command exits 3 and names
  it; only the user can turn it on, and then they lend the window again.
- `--profile`, `--headless`, `--gpu`, `--sound` and `--chrome-arg` don't apply.
- One-time setup: `bx chrome install`, then in each Chrome profile the user
  opens chrome://extensions, turns on Developer mode and loads
  `~/.bx/extension` unpacked. After a bx update: `bx chrome install` again; the
  extension reloads itself the next time bx connects.

On Windows, `bx` may be `bx.exe`, a native front door that answers in ~25 ms
and prints exactly what the Bun CLI would; commands it can't serve (stdin,
`agent`, `run`, `gc`…) hand off to Bun transparently. Nothing changes for you.

## Clean up when you're done

The browser is persistent — tabs you open by hand stay open across commands and
across sessions until something closes them. Leaving a pile behind is a mess for
whoever is watching the real Chrome window. So, at the end of a hand-driven
task:

```bash
bx tab close            # close the one tab you were driving
bx tab close --others   # done exploring across several tabs — keep this one, close the rest
bx tab close --all      # wipe every tab back to a single blank one
```

`bx open` reuses the active tab (it navigates, it does not spawn a tab), so a
straightforward open→check→verify leaves nothing to clean up. It's `bx tab new`
and multi-tab exploration that accumulate — close them before you report done.

**`bx agent` cleans up after itself:** every run drives its own tab and closes
it automatically when it finishes, pass or fail. You never close agent tabs by
hand — a leftover agent tab means the daemon was killed mid-run, so
`bx tab close --others` (or `bx stop`) is the recovery.

**Stop the daemon when you're finished, and reuse profile names.** Each profile
is its own daemon plus its own Chrome, and they don't go away when your task
ends. When you're done with a profile, run `bx --profile <name> stop`. Idle
daemons also exit on their own after 15 minutes (`BX_IDLE_MINUTES`, `0` =
never). `bx stop --all` stops every daemon at once. Don't invent a fresh
`--profile` name for every check: reuse the project's existing profiles, and
create a new one only when you truly need separate logins or concurrent
sessions. Every new profile is a new Chrome data directory that has to warm up
from cold.

## Canvas, games, non-semantic UIs

When there's no DOM to target, use coordinates — element-relative via `--in`
so positions mean "inside the canvas":

```bash
bx mouse click 200 150 --in "game-canvas"   # also: dblclick, move, down, up
bx drag 50 50 300 200 --in "game-canvas"    # mousedown → moves → mouseup
bx drag 50 50 300 200 --in "shelf" --pointer  # press-and-settle PointerEvents:
                                              # real DnD often needs a ~120ms
                                              # hold + capture-correct delivery,
                                              # not Playwright's instant drag
bx key down w                               # hold a key (WASD movement)
bx wait 500
bx key up w
bx wheel -120 --in "game-canvas"            # scroll/zoom
```

If a mouse-mode drag "succeeds" but nothing moved, the target's DnD likely
requires press-and-settle timing (a hold before the first move) — retry with
`--pointer`, and tune `--hold <ms>` if it still doesn't take.

Pair with `bx js` to read game state the app exposes, and `bx snap` when the
claim is visual. These log to the action log and synthesize into flows like
every other verb.

## Real-time games: the in-page controller pattern

Turn-based play cannot win a real-time game — a read→decide→keypress loop is
seconds per decision and the game runs at 60fps. Don't try. When the app
exposes a per-frame input hook, drive it in-page instead:

```bash
# 1. map state, find the hook, dump ONE sample of the FULL input it accepts
bx js "Object.keys(window).filter(k => k.startsWith('__'))"
bx js "window.__play.runner.getInstances().map(i => i.defId)"  # 1-of = hero, N-of = goals/hazards

# 2. install a controller + poll the win signal — zero model tokens during play
bx drive --install "window.__play.override = (r, gi) => { /* seek goal, avoid hazards */ }" \
         --until "window.__play.runner.status === 'won'" --timeout 15000 --poll 500

# 3. lost or timed out? revise and re-run bx drive — it replaces the controller in place
```

Mind the input schema: hooks often accept buttons (jump/flap/fire) as well as
axes — a joystick-only controller cannot win a game whose lift is a button.
Buttons may also be edge-triggered: if holding one has no effect, pulse it
every few frames instead.
`bx drive` logs to the action log and synthesizes into flows: "level N still
winnable" becomes a zero-token regression test.

For `bx agent` on a canvas app, kill the entry-discovery cost sink with the
new flags — discovery of "how do I open X", not gameplay, is what burns
budgets:

```bash
bx agent "win Bee Dodge" --url https://app.localhost \
  --enter "window.__studio.getState().openProject('proj_x'); window.__studio.getState().setPlaying(true)" \
  --win "window.__play.runner.status === 'won'" --budget 0.30
```

`--enter` runs before the model's first turn (and re-runs on each escalation
rung); `--win` is handed to the model as the success predicate AND verified by
the driver before a pass is accepted.

## Verify a fix (the default trio)

```bash
bx expect text "Order placed"    # or: expect url /orders/, expect visible ...
bx console                       # errors + warnings only
bx net --failed                  # 4xx/5xx/aborted
```

## Record a walkthrough

```bash
bx record start checkout-bug --follow   # ~150 ms; the browser is NOT restarted
# …drive, or: bx run flows/checkout.flow.ts --record
bx record mark "total jumps here"        # chapter marker in transcript + report
bx record stop                           # ~120 ms; report.md builds in the background
bx record status                         # lists packages still distilling
```

Captures ONE tab: the active tab at start, `--tab <id>` for a specific one, or
`--follow` to move with whichever tab becomes active (tab select, popups).
Tabs, typed values and logins survive start and stop. Produces
`recordings/<slug>/`: `video.webm`, `transcript.txt` (the action log + marks,
timestamped; passwords redacted), `recording.json`, and — a second or two after
stop — `report.md` with deduped keyframes and 3×3 contact sheets. Point the
user at `report.md`; `bx record stop --distill` waits for it, `--mp4` adds an
mp4 (needs ffmpeg with libx264).

Something just went wrong and you weren't recording? Keep a rolling buffer:

```bash
bx record start --ring 60       # newest 60s in memory, nothing written
bx record save --last 30        # package the last 30s; capture keeps going
```

## Artifacts

- `flows/*.flow.ts` — typed regression tests; **commit them** to the project.
- `recordings/` — bulky; add to the project's `.gitignore`.
- `~/.bx/` — daemon state, snaps, logs, profiles. Never commit.

## Notes

- Exit codes: 0 ok · 1 command/expect failed · 2 usage · 3 daemon/browser.
  Unresolved targets list did-you-mean candidates — read them before retrying.
- If a target won't resolve, `bx els --filter <word>` beats guessing.
- Git Bash on Windows: bx auto-repairs MSYS path mangling of `/`-leading args
  (`expect url "/portal"` is safe). If something still looks rewritten, prefix
  the command with `MSYS_NO_PATHCONV=1`.
- First run of a profile: the user signs in once by hand; state persists.
- A failing `expect` waits its full timeout (default 5s) — pass `--timeout 500`
  when probing for absence.
- `bx click` is a **trusted** click (CDP-dispatched, `isTrusted=true`), not a
  synthetic `el.click()`/`dispatchEvent` — it drives React's event delegation and
  SPA client routers (Next `<Link>`, etc.) exactly like a human click. If an
  in-app link *seems* not to navigate, that's app/timing-specific — a popover
  unmounting the anchor on `mousedown`, or state read before the async client
  transition settled — **not** a harness synthetic-click limitation. Confirm the
  route with `expect url /path/` or `expect text …` (they retry until timeout);
  a bare `js location.pathname` right after the click can read the pre-transition
  URL and lie.
- Where bx wins, honestly: on an app that exposes state and hooks — your own
  instrumented app, the intended audience — bx beats screenshot agents
  decisively: real state reads, real-time driving via in-page controllers,
  deterministic verification, at cents. On an opaque third-party canvas with no
  exposed handles, a vision agent sees pixels and bx does not — hand-drive by
  coordinates or instrument the app.

Install: `bun add -g bx-browser && bx install-skill` (from a checkout:
`bun link`, then `bx install-skill`). Windows front door: `bun run
build:frontdoor` → `dist/bx.exe`, put `dist` first on PATH.
