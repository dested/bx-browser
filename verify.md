# Verify

- **[cheap] Typecheck:** `bun x tsc --noEmit` — must be silent. Always run.
- **[cheap] CLI alive:** `bun src/cli.ts help` exits 0.
- **[cheap] Debug surface:** with a daemon up (`bx els` spawns one),
  `curl -s -H "x-bx-token: <token>" http://127.0.0.1:<port>/debug`
  using `token`/`port` from ~/.bx/run/<profile>.json — expect `"ok":true`,
  `gcExposed:true`, the last command in `recent` with your Claude session in
  `clients`. Or just run `destedtui --bx` and look.
- **[cheap] Unit tests, no browser:** `bun test tests/actionLog.test.ts tests/record.test.ts tests/flows.test.ts`.
  Always after touching daemon/actionLog.ts, record.ts or flows/.
- **[medium] Smoke suite:** `bun test tests/smoke.test.ts` — 24 tests, ~30s,
  boots a headless daemon on profile "bxtest", drives the fixture app.
  Run after touching daemon/, cli, client, or flows. Needs an installed Chrome, which WSL doesn't have: run it
  (and tests/resolve.test.ts, tests/answers.test.ts) from Windows, `powershell.exe -NoProfile -c "cd W:\code\bx; bun test tests/smoke.test.ts"`.
  Each has its own profile, so run the three side by side.
- **[medium] What bx says:** `bun test tests/answers.test.ts` — 9 tests, ~20 s. After touching anything an agent reads.
- **[cheap] bx in WSL:** `bun run build:frontdoor` in WSL, then `BX_WSL_LIVE=<p> bun test tests/wsl.test.ts`.
- **[medium] Bench:** `bun run bench` — writes bench-results.json; compare
  cold start (~0.7s) and els economics against the committed baseline.
- **[heavy — ask first] Agent bench:** `bun run bench -- --agent` (or
  `bun src/bench/bench.ts --agent`) — spends real subscription tokens on a
  live Haiku run (~30k tokens).
- **[medium] Recording e2e:** on your own `--profile <p> --headless`:
  `bx open <fixture>/#/login`, type into email, `bx tab new <fixture>`, `bx tab 0`;
  then `bx record start t1` (answers in ~150 ms wall, "first frame in N ms"),
  a click and a fill, `bx record mark "signed in"`, `bx record stop` (~130 ms
  wall). Expect recordings/t1/ with video.webm (ffprobe: VP8, plays),
  transcript.txt (action log + "— mark: signed in", mm:ss.mmm stamps),
  recording.json; report.md lands a second or two later (`bx record status`
  lists it under "distilling" until then; no "spoken"/"speaker" in it). `bx tabs`
  still shows both tabs and the typed email survives. `bx record stop --mp4`
  adds video.mp4 (needs ffmpeg with libx264 on PATH). Ring: `bx record start t2
  --ring 30`, act, `bx record save --last 5`, `bx record stop`. Live suite:
  `BX_RECORD_LIVE=<p> bun test tests/record.test.ts`. Needs Playwright's
  ffmpeg (auto-installed on first use).
- **[cheap] Relay alone:** `bun test tests/relay.test.ts`, no browser. After touching daemon/relay.ts.
- **[medium] bx --chrome:** `bun test tests/chrome.test.ts` — 15 tests, ~25 s (over a minute on a loaded machine), in WSL. "a dialog on Sal's own tab is left for
  him" failed once on 2026-12-16 and then passed 34 times (26 under load): if it fails again, keep
  ~/.bx/logs/chrome.log, since it would mean bx answered one of Sal's dialogs. On the same evening "upload hands Chrome the paths" and
  that dialog test failed together four times in a row (22:24 to 22:27), then passed 16 of 16: the click was acknowledged by
  Chrome but the page saw no event at all, not even pointerdown. Not the cause: the tab being behind another, an
  upload or navigation just before, the chooser interception, the fast click. Traces: W:\junk\bx\chrome-flake.
  On 2026-12-25 the smoke suite failed the same way four runs in a row, then passed. bx now detects it (daemon/input.ts). Loads the extension into
  Playwright's Chromium, lends its window, drives it through a real `chrome` daemon on relay port 7381.
  Needs `~/.cache/ms-playwright/chromium-*` (full Chromium); skips without it. Run after touching
  daemon/relay.ts, relayWire.ts or extension/. `BX_RELAY_LOG=1` traces every relayed command into
  ~/.bx/logs/chrome.log. Live on Windows: `bx chrome install`, load ~/.bx/extension unpacked, click bx on a
  window, then `bx --chrome status` lists the extension and lent window.
- **[cheap] bx.exe parity:** `bun run build:frontdoor`, then
  `BX_PARITY_PROFILE=<p> bun test tests/argv.test.ts` — 0 diffs between
  `dist\bx.exe` and `bun src/cli.ts` (human and --json). In parts, side by side: `BX_PARITY_PART=1/3` (2/3, 3/3),
  a profile each. A profile's daemon must be stopped before its next run.

Test account (fixture only): demo@taskbox.test / hunter2.
