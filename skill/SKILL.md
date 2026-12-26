---
name: bx
description: "Drive, verify, and record web apps through the bx CLI (token-budgeted browser automation). Use INSTEAD of browser MCP tools (claude-in-chrome/computer-use) and instead of writing a Playwright or Puppeteer script, whenever the task is: open a page, click through a UI, fill forms, verify a fix or behavior, check a phone or tablet layout, take a screenshot, capture console/network errors, record a workflow, run/author a regression flow, or drive a canvas/game. Trigger on: 'open the app', 'click through', 'verify in the browser', 'check it on mobile', 'screenshot the page', 'check the console', 'record this flow', 'test the game', URLs of local dev servers."
---

# bx

A real Chrome that stays open between commands, driven one Bash call at a time. Logins survive in its
profile. The loop is **open, act, read the answer**. Every answer is text, already cut to size.

```bash
bx --profile myapp open http://localhost:7421 --until "Sign in"    # title, url, numbered elements
bx --profile myapp fill Email me@example.com
bx --profile myapp click "Sign in" --until "Welcome"
bx --profile myapp expect url /home              # exit 1 if it isn't
bx --profile myapp stop                          # when you're done
```

Use the project's name as the profile, and the same one every time. `--headless` on the first command keeps the
window off the desktop.

## An action's answer is usually all you need

`click`, `fill`, `press` and the rest say what changed: the url and title, an HTTP error, a popup, an alert, a
dialog, `dom +14 −7`, the focus, a new tab. Read that before you run anything else.

- **Wait for the outcome, not for time.** `--until "Saved"` on the action itself, or `bx wait "Saved"`,
  `--gone Spinner`, `--url /orders`, `--js "window.ready"`, `--idle`. Never `sleep` or `wait 2000`.
- **`open` waits too:** `--until "Orders"`, `--js "window.ready"` or `--idle`, up to 10 s. A miss says what the page
  shows instead, with its errors.
- **See the page in the same call:** `--then els`, `--then text` or `--then snap`. `open` lists the elements unless
  you ask for one of the others, or `--then none`.
- **Popups are cancelled unless you say otherwise.** `⚠ confirm "Delete 3 items?" was cancelled` means nothing was
  deleted: run it again with `--accept`. `--answer "text"` fills in a prompt.
- **Several steps in one call:** chain them: `bx fill Email a@b.c && bx click Save && bx expect text Saved`. It stops at
  the first failure and is faster than `bx do`.

## Read state before pixels

| Question | Command |
| --- | --- |
| What can I click, and what do the fields hold? | `bx els` (`--filter <word>`, `--all`) |
| What does it say? | `bx text`, `bx text "#invoice"` (`--md` for tables and links) |
| Is it right? | `bx expect text\|url\|visible\|not-visible <value>` |
| What does the app think? | `bx js "store.getState().cart.length"` |
| Did anything break? | `bx console` and `bx net --failed` |
| Is the layout sound, on a phone too? | `bx check --at desktop,phone` |
| What did the server answer? | `bx net`, then `bx net body <id>` |
| How does it **look**? | `bx snap`, then Read the file |

`check` finds what is broken without a picture: a page wider than the screen, text cut off or sticking out of its box,
images, scripts and requests that failed. It exits 1 and names the element. It can't tell you whether the page looks good.

`snap` is for that: composition, colour, images and canvas. If the question is whether something is there or what it says, a
screenshot costs an extra turn and answers it worse. `--el <target>` crops, `--full` takes the whole page.

`js` takes an expression, or statements whose last expression is the result. For anything with quotes in it, pipe
it: `bx js - <<'EOF'`, or `bx js @check.js`.

`console` and `net` cover **the page on screen**, and say how much they left out. `--all` is everything since bx
started. Text that was cut says how to read on (`--from 8000`).

## Targets

`"Save"` matches by name, exact before partial. `@3` is a ref from `els`; it stays good until that element leaves the
page. `#id`, `.class`, `[attr]` and `//xpath` are selectors. `testid:`, `label:`, `text:` and `role:button:Save` force a
kind.

Two equal matches are an error listing both, with the row each one is in: `[4] button "Edit" in "Alpha"`. Pick with
`@4`. An open dialog is searched first. Not found? The error lists near
matches. `bx els --filter <word>` beats guessing.

## Phone, tablet and other sizes

```bash
bx viewport phone          # 390x844 at 3x, touch; also tablet, desktop
bx viewport 1440x900       # --dpr 2, --touch
```

It holds for the tab and the ones opened after it. To look for breakage at several sizes, `bx check --at` does the
resizing and puts it back. Don't start a browser of your own for this.

## Verify a fix

```bash
bx open http://localhost:7421/orders --until "Place order"
bx click "Place order" --until "Order placed"
bx check --at desktop,phone      # layout, console and requests in one go
```

Report what you saw, with the text or the exit code. To keep the check, write it as a flow: `bx help flows`.

## When something goes wrong

Exit codes: 0 fine, 1 the command or check failed, 2 wrong usage, 3 no browser.

- `deadline`: a command gets 10 s. Give a slow one `--deadline 60000`, or `--timeout` for what it waits on.
- `stale_ref`: the element left the page. Run `els` again or use its text.
- `expect` and `wait` try for 5 s. To check that something is absent, `expect not-visible X`, or `--timeout 500`.
- "Chrome took the click 3 times but the page was never sent it": nothing happened, so just run it again.
- Clicks are real ones, so routers and popovers react as they do for a person.

## Leave it clean

`open` reuses the tab, so most tasks leave nothing behind. If you used `tab new`, run `bx tab close --others`.
Always end with `bx --profile <p> stop`. A profile nobody uses for 14 days is deleted,
logins included; `bx profiles keep <name>` prevents it.

## The rest

`bx --help` lists every command. These have a page each:

| `bx help` | For |
| --- | --- |
| `flows` | regression tests that replay with no model |
| `games` | canvas, coordinates, held keys, real-time play |
| `record` | a video of a tab, with a transcript and a report |
| `upload` | files into a file input or chooser |
| `chrome` | the user's own signed-in Chrome, **only when they ask for it** in this conversation |
| `setup` | GPU choice, sound, Chrome switches, old profiles, WSL and Windows |
