bx --chrome: the user's own Chrome

Only when the user asks for their own Chrome in this conversation. Never on your
own, and never because a window happens to be lent.

Use --chrome in place of --profile. bx reaches only the windows the user lent
it: they click the green bx button in Chrome's toolbar on a window, and click it
again to take it back. You can't lend yourself a window, so never try. Every
command works the same (bx --chrome els, open, click, snap, tab new, record).

  - no_chrome (exit 3): nothing is lent, or the extension is missing or out of
    date. Ask the user to click bx on the window you may use, and wait. Never
    work around it with a profile.
  - The tab the user is looking at is the active tab. `tab new <url>` opens a
    background tab in the window you're working in. Several windows can be
    several accounts: `bx --chrome tab <n>` on a tab of the right one first.
  - `tab close` closes tabs bx opened. On the user's own tabs it only lets go.
  - `bx --chrome stop` lets go of every window. It never closes Chrome or a tab.
  - A popup (alert, confirm, "Leave site?") on the user's own tab is left for
    them, so a command that trips one runs into its deadline: tell the user.
  - A tab that doesn't answer is left out. `bx --chrome status` lists it under
    "stuck". It comes back by itself.
  - viewport, --headless, --gpu, --sound and --chrome-arg don't apply.

Once per machine: `bx chrome install`. Then in each Chrome profile the user
opens chrome://extensions, turns on Developer mode and loads ~/.bx/extension
unpacked. After a bx update, `bx chrome install` again; the extension reloads
itself the next time bx connects.
