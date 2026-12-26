bx agent: hand a whole task to a cheaper model

  bx agent "log in as demo@acme.test and check the invoice list loads"

Worth it for a long click-through whose steps you don't need to see, or several
independent checks at once. For most checks, driving bx yourself is quicker and
surer: of the 37 agent runs measured up to 2026-12, 12 failed.

It runs on Haiku, tries once more on Sonnet if that fails, and prints a short
pass or fail report with evidence. It uses the Claude Code login, never an API
key. Each run has its own tab and closes it, so runs can go side by side.

  --save <name>       write the steps and checks to flows/<name>.flow.ts
  --url <u>           open the tab there first
  --budget <usd>      stop at this estimated spend. Use it on anything open-ended
  --max-wall <s>      stop after this long. Use it on anything unattended
  --max-turns <n>     raise it for games (60)
  --model <m>         haiku, sonnet or opus; --opus allows one last try on Opus
  --enter <js>        run once before the first turn: open the right screen
  --win <expr>        what counts as success, checked before a pass is accepted
  --vision            let it see screenshots
  --verbose           print every turn

The last line has tier, turns, wall and est=$. Quote est=$, not sdk=$. The full
transcript's path is there too: read it before you run a failed task again.

It can't upload files or find an unlabelled thing on a canvas. Give
it a handle the app exposes ("use window.__studio to open the first game").
