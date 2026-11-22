# bx.dested.com rebuilt for a public launch (Reddit, Hacker News, X)

- **Date:** 2026-11-10
- **Status:** active (site deployed 2026-11-21; the launch posts wait on the blockers below)
- **Type:** plan + launch kit
- **Board:** https://board.localhost/t/693
- **Screens:** `W:\junk\bx\site-review\hero.png`, `W:\junk\bx\site-review\desktop-full.png`, `W:\junk\bx\site-review\phone-full.png`

Sal: the plain "no-slop" page is terrible; make a page that sells why bx is better and how it works, for a
launch on Reddit, Hacker News and X.

## The idea: lines, not pages

What bx prints is a short slip. What it replaces is a stack of pages. Everything on the page follows from
that: bx output is shown on white paper slips with a torn edge (the tear marks where the output ends), rival
output is shown the same way so the lengths can be compared, and the head-to-head chart is literal stacks of
printed pages.

The argument, in page order:

1. Hero: the claim, the install line, and a real seven-call session printing beside the page it drove.
2. A tool call is a model turn (223,000 tokens re-read, 17.8 s, 6 to 7 cents), so what matters is small looks
   and answers that arrive in the call that raised the question.
3. Every read has a ceiling: first look at five public pages, bx 3,161 tokens against 33,550 to 230,529.
4. Every action replies with what it changed: the same click as four tools reply, verbatim; the calls each
   tool needed for one task.
5. A path that worked never needs a model again: a flow file and its real replay (760 ms, 7 steps).
6. How it works: agent, bx, daemon, Chrome; eight mechanisms.
7. Extras: recording, ring buffer, `drive`, console and network, `snap`, `bx agent`.
8. What bx gets wrong today: nine limits from the two audits, with links to both.
9. Install.

## Visual system (there is no ui.md in this repo yet; this is the record)

- One theme, light. Tokens are in `site/src/index.css` (`@theme`).
- Colour: pine `#07663a` (blocks, and green text on the light ground), leaf `#087f45` (the check mark on
  paper only), ground `#e9edea`, paper `#ffffff`, ink `#000000`, fail `#d92d20`, warn `#a86200`. Green and
  red mean what they mean in bx's output and nothing else.
- Type: Archivo Variable with its width axis (125% black for the wordmark, 112% extra-bold for headings,
  100% for text) and IBM Plex Mono for anything bx or a rival printed. Both self-hosted through fontsource.
- Motion: one moment, the hero session printing once on load. CSS only (`--t` delays), so it runs without JS
  and stops under reduced motion. Replay is the only control.
- House rules held: no eyebrows, no subtitles or helper text, no period on a heading, no dark mode.

## Where the numbers come from

| On the page | Source |
| --- | --- |
| Hero session, the three extra bx slips, the flow replay | Captured 2026-11-10 on the TaskBox fixture, bx at `c887c9f`; raw files in `W:\junk\bx\site-shots\` |
| First-look table, page stacks, call strips, the four replies | `plans/2026-11-09-bx-eval-fable/memos/bench.md` (run 2026-11-09; raw output in `W:\junk\bx\eval2\bench\out-main\`) |
| Turn cost (223,000 tokens, 17.8 s, 6 to 7 cents, 112-token reply, 2.8 commands per call) | `plans/2026-11-09-bx-evaluation-fable-report.md` sections 1 and 2 |
| Limits | The same report, section 3, and `plans/2026-11-09-bx-evaluation-report.md` |
| Screenshot cost (1,000 to 1,800 tokens) | Anthropic's computer-use docs, as cited in `plans/2026-11-09-bx-eval-fable/memos/field.md` [S19] |

Left off the page on purpose: the August "Claude in Chrome failed in 3.2 minutes" race (one run, before that
product's GA), the "12 of 12 on Haiku" agent bench (see blocker 3), and Sal's fleet totals in dollars.

## Before posting: blockers

1. **npm is three months behind.** `bx-browser@0.1.0` was published 2026-08-07 (266 KB unpacked). The tree
   today packs to 612 KB. `bun add -g bx-browser` installs a bx without identity refs, action deltas, `bx do`,
   recording V1, deadlines or `doctor`: most of what the page shows. Publish a new version first.
2. **macOS and Linux are untested as an install.** Most of Hacker News is on a Mac. The page says so plainly,
   but a failed install is the first comment. Smoke-test `bun add -g` + `bx open` on the Mac mini.
3. **`bx agent` did not hold up today.** Three runs of a sign-in-and-toggle task on the fixture all escalated
   from Haiku to Sonnet (26 to 64 s, $0.05 to $0.08 at list). In the first, Haiku ignored the page `--url`
   had opened and guessed `https://taskbox.test`. The October bench says 12 of 12 on Haiku, and
   `skill/SKILL.md` also claims Opus 12 of 12 where `bench-agent-results.json` has 0 of 12. The page gives
   `bx agent` one paragraph and calls it the least proven part. Re-run the agent bench before quoting it
   anywhere, and fix the skill's claim.
4. **Three defects a visitor will find in the first hour**, all listed on the page: a cancelled `confirm()`
   prints a check mark, `bx open` prints a check mark on a 404, and `bx console` shows other pages' errors.
   Fixing them before the post turns three admissions into three removed lines.
5. **The GitHub repo has no description, homepage or topics**, and one local commit (`c887c9f`) is not pushed.

## Launch kit (drafts, Sal's voice, edit freely)

### Hacker News

Title: `Show HN: bx – a browser CLI for coding agents that answers in lines, not pages`

First comment:

> I use Claude Code all day and kept watching it do the same thing: click a button, then read the entire page
> again to find out what the click did. Each of those is a model turn, and a turn re-reads the whole
> conversation. Across about 15,000 turns of my own agents' work that was 223k tokens, 18 seconds and 6 to 7
> cents per turn at list prices, whatever the browser tool printed.
>
> bx is my attempt at the tool I wanted. It is a CLI over real Chrome (playwright-core underneath) with two
> rules. Every read is capped where it is produced, so one look is a few hundred tokens however big the page
> is. And every action replies with what it changed (new URL, DOM nodes added and removed, console errors,
> focus, dialogs), so the agent doesn't need a second call to look.
>
> I measured it against Playwright MCP, Playwright CLI, agent-browser and Chrome DevTools MCP, each driven
> the way its own docs teach. A first look at five public pages: bx 3,161 tokens, the others 33,550 to
> 230,529. The method, versions and every table are in the repo, including the parts where bx loses: with
> lean flags agent-browser reads less than bx on two small tasks, and bx's text cap returned 7% of a long
> Wikipedia article.
>
> The site has a "what bx gets wrong today" section, and the repo has both teardown reports. It drives its
> own Chrome profile rather than your daily browser, the viewport is fixed at 1280×800, and a native
> confirm() is dismissed. Built and used daily on Windows and WSL; macOS and Linux run the same code with far
> less mileage, so I'd like to hear what breaks.

### Reddit (r/ClaudeAI, r/ClaudeCode)

Title: `I measured what Claude Code reads after every browser click, then built a CLI that replies with what changed instead`

> Same body as the HN comment, opening with: "Every browser tool call is a full model turn. Mine averaged
> 223k tokens re-read and 18 seconds each." Add the install lines and the image
> `W:\code\bx\site\public\og.png` or a crop of the four receipts.

### X

1. Your coding agent clicks a button, then re-reads the whole page to learn what the click did. That second
   read is a full model turn. I built bx so the click answers the question itself. bx.dested.com (attach the
   four-receipt screenshot)
2. Same click on "Add task", four tools. bx: 3 lines, 14 tokens. agent-browser: "✓ Done", then a snapshot.
   Playwright MCP: the code it ran and a link to a file. Chrome DevTools MCP: the page again.
3. First look at five public pages: bx 3,161 tokens. The others 33,550 to 230,529. bx caps every read where
   it is produced, so the cost stops growing with the page.
4. A path that worked becomes a TypeScript flow. Replaying it costs no model tokens: 760 ms, 7 steps, exit 1
   on failure.
5. It gets things wrong too, and the site lists them: own Chrome profile only, fixed viewport, a cancelled
   confirm() still prints ✓. Both teardown reports are in the repo.
6. `bun add -g bx-browser && bx install-skill`, then tell Claude Code "use bx to verify your changes". MIT.

## After this

- `site/og.html` + `site/src/og.tsx` are dev only. To regenerate `site/public/og.png`: run
  `bunx vite --port 7310` in `site/`, then screenshot `http://127.0.0.1:7310/og.html` at 1200×630.
- The bench harness (`W:\junk\bx\eval2\bench\run.mjs` and its data) belongs in the repo so the numbers can be
  re-run by a stranger; the page links to the memo until then.
