bx setup and upkeep

WSL and Windows. The browsers run on Windows. `bx` in WSL and `bx` on Windows
drive the same ones. Each takes and prints paths in its own form.
`bx.exe` in WSL works too, more slowly.

Flags that count only on the command that starts a profile's browser (stop it
first: bx --profile <p> stop):

  --headless           no window
  --gpu <pref>         which graphics card draws WebGL on a PC with two:
                       high-performance, low-power, or part of the name (nvidia,
                       4090). bx status shows the one in use. BX_GPU sets a default
  --sound              don't mute a headless Chrome
  --chrome-arg <s>     any other Chrome switch, repeatable (or BX_CHROME_ARGS)

Profiles. One browser and one set of logins each. Reuse the project's; make
another only for separate logins or work side by side. The user signs in once by
hand and it lasts.

  bx profiles               list them
  bx profiles keep <name>   never expire this one (bx profiles unkeep <name>)
  bx gc                     list the ones unused for 14 days, with sizes. Show the
                            user that list before you add --yes, which deletes them
  bx doctor                 orphaned Chromes, stale locks, big logs; --fix cleans up
  bx stop --all             stop every browser

A profile bx creates is deleted after 14 days without use (BX_PROFILE_DAYS, 0 =
never); logs/expired-profiles.log says which. Older ones are only ever deleted by
bx gc --yes. An idle browser stops after 15 minutes (BX_IDLE_MINUTES, 0 = never).

  BX_TIMING=1          print each command's time to stderr
  ~/.bx/               state, snaps (7 days), logs, profiles. Never commit it

Install: bun add -g bx-browser && bx install-skill. From a checkout: bun link,
bx install-skill, and `bun run build:frontdoor` for the fast native bx
(dist/bx.exe on Windows, dist/linux/bx in WSL).
