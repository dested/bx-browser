bx on canvas and in games

Coordinates. With --in, x and y are inside that element:

  bx mouse click 200 150 --in game-canvas     also dblclick, move, down, up
  bx drag 50 50 300 200 --in game-canvas      press, move, release
  bx drag 50 50 300 200 --in shelf --pointer  for drag and drop that wants a hold
                                              first; --hold <ms> tunes it
  bx key down w; bx wait 500; bx key up w     hold a key
  bx wheel -120 --in game-canvas              scroll or zoom

If a drag "succeeds" and nothing moved, try --pointer. Read what the game
exposes with bx js. Use bx snap when the question is what it looks like.

Real-time play. A command per key press can't keep up with 60 frames a second.
If the app has a per-frame input hook, put a controller in the page:

  1. Find the hook, and print one sample of the whole input it accepts.
       bx js "Object.keys(window).filter(k => k.startsWith('__'))"
  2. Install a controller and poll for the win.
       bx drive --install "window.__play.override = (r, gi) => { ... }" \
                --until "window.__play.runner.status === 'won'" \
                --timeout 15000 --poll 500
  3. Lost? Change the controller and run it again: it replaces the old one.

Inputs are often more than axes: a stick alone can't win a game that needs a
jump button. If holding a button does nothing, pulse it every few frames.
In a flow it is b.drive, so "level 4 can still be won" becomes a regression
test.

WebGL on the wrong graphics card: bx help setup.
