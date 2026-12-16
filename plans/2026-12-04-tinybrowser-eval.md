# tinybrowser evaluation

Status: done (2026-12-04). Verdict: don't adopt; re-check around v0.1 or when it ships a JIT.

github.com/tinybrowser-dev/tinybrowser, v0.0.16 (2026-12-04), MIT. A browser engine written from scratch
in Rust: html5ever + Blitz/Stylo layout + QuickJS-ng (no JIT). One 18 MB binary that speaks CDP and
WebDriver Classic/BiDi on one loopback port, and also builds to WASM. One author, about 1,700 commits since
2026-08-21, plainly agent-built, 67 stars, 0 forks, 91 open issues, five releases in two days, and its
AGENTS.md says "breaking changes, churn, and rewrites are always welcome".

## What was run

Playwright 1.62 (`connectOverCDP`) against the tinybrowser daemon, then the same script on Chromium
headless shell 1255. WSL, 2026-12-04. Scripts and raw JSON: W:\junk\bx\tinybrowser-eval\scripts\,
screenshots: W:\junk\bx\tinybrowser-eval\*.png.

| | tinybrowser | Chromium headless shell |
| --- | --- | --- |
| TaskBox fixture (login, fill, Enter, getByRole, waitFor, console + 404, checkbox, ariaSnapshot, canvas click + keys, screenshots) | 11/11 | 11/11 |
| Real sites, load in 20 s | 6/8 (GitHub, Stripe time out) | 8/8 |
| Real-site interactions | 1/2 (Wikipedia search hidden at its 800x600 default viewport) | 2/2 |
| RSS idle / after the run | 24 MB / 97 MB | 401 MB / 658 MB |
| Daemon start | 0.94 s | n/a (launch) |
| example.com / HN / Wikipedia / react.dev load | 440 / 443 / 1320 / 2890 ms | 180 / 229 / 849 / 553 ms |
| BBC / Vercel / GitHub / Stripe load | 15.4 s / 9.5 s / 10.2 s / 17.4 s | 2.2 s / 0.6 s / 1.2 s / 1.4 s |
| bx site on Vite dev (ESM + React + Tailwind v4) | loads in 1.5 s, same text, no errors | 0.25 s |

Rendering: react.dev looks right. BBC paints its `<noscript>` markup as raw text. The bx site's h1 wraps
differently and the hero's page stack spills out of its frame over the body copy. It reports
`prefers-color-scheme: dark` by default, and its default viewport is 800x600.

## Why not for bx

- bx's job is verifying Sal's own apps the way people see them, plus recording (CDP screencast), `--chrome`
  on his real logins, and canvas/WebGL games. tinybrowser has no screencast, no WebGL, no extensions and no
  Chrome profile, and its screenshots aren't Chrome-faithful, so a pass or a screenshot from it proves
  less.
- JS-heavy pages run 2-12x slower (no JIT), and bx's settle and deadline logic is tuned for Chrome speeds.
- Bus factor 1, v0.0.x with churn welcomed, and the README itself says its sandboxing isn't battle-tested
  (QuickJS is C).
- Memory isn't bx's bottleneck: one daemon per profile, idle exit after 15 min.

## Where it could fit later

A `--engine tiny` read-only tier (fetch, read and extract on public pages, with many agents at once) where
~100 MB instead of ~650 MB matters. bx already connects over CDP for `--chrome`, so the plumbing is close.
Worth a re-check once GitHub and Stripe load inside a few seconds.
