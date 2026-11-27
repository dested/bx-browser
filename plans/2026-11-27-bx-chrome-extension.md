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

## Phases

1. **Spike + build.** Done 2026-11-27. Extension (`extension/`), relay, Session backend, `--chrome` in the
   CLI and bx.exe, `bx chrome install`, `no_chrome` error code, status lines, skill section.
   `tests/chrome.test.ts` (6 tests) drives Playwright's Chromium with the extension loaded: lend, els, fill,
   click, expect, js, snap, status, tab new/close, let go of Sal's tab, take back, re-lend, stop, and the
   relay refusing a web page's Origin and a guessed token. 5 of 5 runs green after the re-lend fix.
2. **Live check on Sal's Chrome.** Load unpacked in one profile, lend a throwaway window, run els, snap,
   tab new, a recording; note where the debugging bar shows (every tab, or only driven ones) and whether
   anything takes focus.
3. **Later, if it earns it:** detach after a few idle minutes so the debugging bar doesn't sit there until
   the daemon's 15-minute idle exit; an unlisted Web Store listing so updates arrive without a reload.

## Known limits

- Unpacked extensions don't update themselves: `bx chrome install` then reload in chrome://extensions.
  The protocol number in `src/daemon/relayWire.ts` makes a stale extension fail with `no_chrome` and says so.
- Downloads go to Chrome's normal folder; Playwright's download events don't fire.
- `context.cookies()` answers empty: Sal's cookies stay in Chrome.
- A minimized lent window can't screenshot (11-11 spike finding).
- The recording distill harness opens an internal tab, which in `--chrome` appears briefly in the lent window.
