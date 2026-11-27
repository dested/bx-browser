# bx on Sal's real Chrome profiles (`bx --chrome`)

- **Date:** 2026-11-11
- **Status:** superseded 2026-11-27 by `plans/2026-11-27-bx-chrome-extension.md` (Sal chose a bx extension
  that drives only the windows he lends it). Kept for the findings: minimized windows don't screenshot,
  background tabs need focus emulation, Playwright must never see the whole browser.
- **Type:** spike findings + proposed design
- **Board:** https://board.localhost/t/708
- **Evidence:** `W:\junk\bx\chrome-attach-spike\spike.mjs`, `W:\junk\bx\chrome-attach-spike\result.json`,
  `W:\junk\bx\chrome-attach-spike\probe2.mjs`, `W:\junk\bx\chrome-attach-spike\result2.json`

## Ask

Sal wants bx to sometimes drive his real Chrome profiles (8 folders in one user-data-dir) so it has his
cookies and logins. Any of the 8 must be reachable. Agents may use it unattended only after he approves.

## Route

Chrome 144+ has a switch at `chrome://inspect/#remote-debugging` ("Allow remote debugging for this browser
instance"). It is browser-wide, stored in `Local State` as `devtools.remote_debugging.user-enabled`, so it
survives restarts. With it on, Chrome listens on `127.0.0.1:9222` and writes `DevToolsActivePort` (port, then
`/devtools/browser/<id>`) into the user-data-dir. playwright-core 1.62.1 can find it with
`connectOverCDP("chrome")`, but see "Why Playwright must not attach to the browser" below.

Dead routes, unchanged: a debug port on the default user-data-dir at launch (ignored since Chrome 136),
cookie copy or profile clone (app-bound encryption, drift, rotating refresh tokens).
The relay extension (Playwright MCP Bridge design) stays the fallback if this route stops working.

## Phase 1 findings (measured 2026-11-11, Chrome 157.0.8103.38, raw CDP, no Playwright)

| Question | Result |
| --- | --- |
| Does it connect | Yes. The socket upgrade is held until Sal clicks Allow (5.8 s and 2.4 s of human time); first reply 5 ms after |
| Is Allow asked every time | Yes, 2 of 2 connections prompted |
| One port or many | One. All profiles share one browser process, one switch, port 9222. Profiles are browser contexts on the one socket |
| What is exposed | Everything: 272 targets, 104 pages across the 5 loaded profiles, plus workers and extension pages |
| Open a tab in a named profile by CDP | Only in `Default`. `Target.createTarget` with any other profile's `browserContextId` fails: "Failed to find browser context with id". `Target.getBrowserContexts` lists none |
| Open a tab in a named profile at all | Yes: `chrome.exe --profile-directory="Profile 7" --new-window <url>` opens it in the running browser, loaded or not, and the new target shows up on the socket in that profile's context |
| More tabs in that profile | Yes: `window.open` from bx's own tab (`Runtime.evaluate`, `userGesture: true`) lands in the same context |
| Drive an owned tab that is not in front | Yes. Background tab: trusted click 3-10 ms, screenshot 143-262 ms. As opened it is `hidden` with rAF at 0; `Emulation.setFocusEmulationEnabled` on that one tab makes it `visible`, focused, rAF 33/s |
| Own window, behind other windows | Works the same (click, screenshot, rAF 33/s) |
| Own window, minimized | Click works, `Page.captureScreenshot` never answers. Do not minimize |
| Separate cookie jars | Yes: 31 Google cookies in `Default`, 4 in `Profile 7` |

Not answered yet:
- Playwright behind a filter that shows it only bx's tabs (phase 2).
- A reliable way to claim the launched tab. An `about:blank#<nonce>` marker did not survive; the tab came up
  as the new-tab page. Plan: launch to a daemon URL carrying a nonce, then match the target by URL.
- Whether the `chrome.exe` launch takes focus from what Sal is doing.
- Mapping the context ids of already-loaded profiles to folder names without opening anything (the launch
  gives it for the profile being used, which is all bx needs).

## Why Playwright must not attach to the browser

Read in `node_modules/playwright-core/lib/coreBundle.js` (1.62.1). `connectOverCDP` auto-attaches to every
page and, on each one: turns on focus emulation, takes over JS dialogs (auto-dismissed with no handler), and
routes default-context downloads to its temp folder. A `noDefaults` option skips the focus and download
parts, not the dialogs. On 104 of Sal's own tabs that is not acceptable.

## Proposed design

- **One attach daemon, one socket, one Allow.** The daemon holds the raw socket to Chrome and serves every
  `--chrome <profile>`. Profiles are picked by name (folder, label or account email; the two "quickga.me"
  labels differ by email), not by port.
- **A filter between Playwright and Chrome.** The daemon exposes a local CDP endpoint that reports only
  targets bx owns; Playwright connects to that. "Own tabs only" is enforced by the protocol, and every
  existing verb (resolve, distill, settle, record) keeps working on a normal Playwright context.
- **Owning a tab.** First tab in a profile: `chrome.exe --profile-directory=<dir> --new-window <daemon claim
  URL>`, claimed by URL. Later tabs: `window.open` from an owned tab. bx's window is never minimized.
- **Detach only.** Self-heal, `bx stop`, idle exit and orphan cleanup never launch, kill or relaunch real
  Chrome and never close a tab bx did not open. No `seedOsPasswordCheck` (no launch).
- **Opt-in.** `--chrome` is a flag, never the default. Chrome's Allow dialog is the approval for the session;
  `bx agent` needs a second flag to use it.

## Phases

1. Raw endpoint spike. **Done.**
2. Prototype the filter and run Playwright through it against an owned tab in a non-default profile.
3. Build `--chrome` in the daemon; record the decision (supersedes the playwright-crx half of 2026-08-06);
   skill, cliffnotes, QA flows.
