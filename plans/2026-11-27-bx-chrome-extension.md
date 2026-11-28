# bx --chrome: a bx extension that lends Sal's windows to bx

- **Date:** 2026-11-27
- **Status:** active (built and green in test Chromium; waiting on Sal's real Chrome for the live check)
- **Board:** https://board.localhost/t/956
- **Supersedes:** `plans/2026-11-11-real-chrome-attach.md` (Chrome's remote-debugging switch) and baton
  (the Claude in Chrome relay, removed 2026-11-27, repo archived)

## Ask

Sal: the Claude-in-Chrome attempt was a failure. Build a bx Chrome extension instead: he picks which
windows bx may drive, and every bx verb works there, with his logins.

## Design

```
Sal's Chrome (any profile)                      bx daemon, profile "chrome"
  bx extension (MV3 service worker)               Relay (src/daemon/relay.ts), 127.0.0.1:7311
    toolbar button: lend / take back a window       /extension  ← one WebSocket per Chrome profile
    chrome.debugger on every tab of a lent window   /cdp/<token> ← Playwright connectOverCDP (in-process)
    forwards CDP both ways  ── JSON frames ──►      looks like a browser holding only the lent tabs
                                                  Session (unchanged verbs) on Playwright
```

- `bx --chrome <verb>` is `--profile chrome`; that daemon runs the relay instead of launching Chrome.
- The extension attaches only while a bx daemon is connected, and only to tabs in lent windows. A popup
  opened by a driven tab lends its window too. Discarded tabs and chrome://, extension and Web Store pages
  are skipped.
- The relay answers browser-level CDP itself (getVersion, setAutoAttach, createTarget, closeTarget…) and
  forwards tab sessions, including OOPIF/worker child sessions, through `chrome.debugger` (Chrome 125+).
  `newCDPSession(page)` (snap, screencast, /debug metrics) is an alias onto the tab's one session.
- Safety is in the relay and the extension, not in bx's verbs: `Browser.close` is never forwarded;
  `Target.closeTarget`/`Page.close` close only tabs bx opened, and only let go of Sal's; `bx stop` drops the
  connection and the extension detaches. Nothing ever launches, kills or relaunches Sal's Chrome.
- `/extension` accepts only Origin `chrome-extension://gfkmakpkaeipgjojafigkemjbchiejoc` (pinned by the
  manifest `key`); `/cdp` needs the daemon's random token and no Origin. A web page can reach neither.
- No focus stealing: bx's tabs open in the background, and `tab new --background` / `tab <n>` don't
  bring a tab to the front in `--chrome`.
- Cancel on Chrome's "started debugging this browser" bar takes back every lent window.
- JS dialogs: on Sal's own tabs bx registers a no-op listener, so Playwright doesn't auto-answer them
  (a "Leave site?" on unsaved work, his confirm()s stay for him); tabs bx opened, and their popups, keep
  the auto-dismiss. A command that trips a dialog on Sal's tab runs into its deadline.
- A popup lends its window only when that window is new (the popup alone in it), and is never where bx
  opens its own tabs.

## Phases

1. **Spike + build.** Done 2026-11-27. Extension (`extension/`), relay, Session backend, `--chrome` in the
   CLI and bx.exe, `bx chrome install`, `no_chrome` error code, status lines, skill section.
   `tests/chrome.test.ts` (6 tests) drives Playwright's Chromium with the extension loaded: lend, els, fill,
   click, expect, js, snap, status, tab new/close, let go of Sal's tab, take back, re-lend, stop, and the
   relay refusing a web page's Origin and a guessed token. 5 of 5 runs green after the re-lend fix.
   A fresh-eyes review then found 8 issues; fixed: a bad frame or socket reset could end the daemon (ws and
   upgrade-socket error listeners; the test watches the pid, since cmd() would start a new daemon), Sal's
   dialogs were auto-answered, an in-flight attach could outlive take-back/stop (re-checked after attach;
   the relay no longer asks for a reattach while closing), popups could lend an existing window, a failed
   `tab new` left its tab, a late reply could reach a newer Playwright connection, closing a bx tab that is
   a window's last tab would close the window. Left as is: a local process can fake the extension's Origin
   (it already owns the machine; a good connection now wins over a fake outdated one), and Playwright's
   rare Target.detachFromTarget on a bx tab lets go rather than closes. 8 tests, 8 of 8 three runs.
2. **Live check on Sal's Chrome.** 2026-11-28, Chrome 158: Sal lent his main window (21 tabs). Cold
   start 1.6 s (the extension attached 21 tabs in 122-204 ms, Playwright opened them in ~345 ms); the very
   first attach after loading the extension outran the 10 s deadline once, then never again. els and a
   1792x700 snap of a background tab (Crowsnest's App Store page, logged in), a background `tab new`
   (bx.dested.com) read and closed. Fixed from it: titles of tabs open before bx attached read
   "(untitled)" (now read at attach), and the deadline names the attach step and says to retry.
   Still to hear from Sal: where the debugging bar shows, and whether anything took focus.
   Two profiles (12 + 31 tabs): once, Playwright's connect hung 30 s while the second profile was still
   attaching. The relay now waits for every lending profile to be ready (3 s grace, then the ready ones
   go ahead) and logs `slow:` for any tab that sits on a request for 10 s. Three cold starts after: 43 tabs
   opened in ~0.5 s. Note: the extension connects only while a bx --chrome daemon runs, so a profile shows
   up in `bx --chrome status` only after a command starts the daemon.
3. **Later, if it earns it:** detach after a few idle minutes so the debugging bar doesn't sit there until
   the daemon's 15-minute idle exit; an unlisted Web Store listing so updates arrive without a reload.

## Known limits

- Unpacked extensions don't update themselves: `bx chrome install` then reload in chrome://extensions.
  The protocol number in `src/daemon/relayWire.ts` makes a stale extension fail with `no_chrome` and says so.
- Downloads go to Chrome's normal folder; Playwright's download events don't fire.
- `context.cookies()` answers empty: Sal's cookies stay in Chrome.
- A minimized lent window can't screenshot (11-11 spike finding).
- The recording distill harness opens an internal tab, which in `--chrome` appears briefly in the lent window.
