bx flows: checks that replay with no model

A flow is a TypeScript file. `bx run checkout` runs flows/checkout.flow.ts,
prints each step and exits 1 at the first failure. Commit flows to the project.

  bx run flows --parallel 4    every flow in the folder, four at a time, a line
                               each and why any failed. They share the logins
  bx run login checkout        these two
  --strict                     also fail on an HTTP error, a popup no step
                               answered, or an uncaught error on the page
  bx --json run flows          one object: passed, failed, and each flow

  import { flow } from "bx/flow";

  export default flow("checkout", async (b) => {
    await b.open("http://localhost:7421/cart");
    await b.click("Place order");
    await b.expectText("Order placed");
  });

Steps take the same targets as the CLI, as text, @refs or selectors:

  b.open(url, { until, js, idle, timeoutMs, status, accept, answer })
                                 b.click(t, { accept, answer })
  b.fill(t, value)               b.press(key, { accept, answer })
  b.select(t, value)             b.upload(t, files)
  b.expectText(s) / expectUrl(s) / expectVisible(t) / expectNotVisible(t)
  b.expectJs(code) / expectNoConsoleErrors()
  b.check("desktop", "phone")    fails when something looks broken (bx check)
  b.viewport(390, 844, { dpr: 3, touch: true })
  b.until(code, { timeoutMs, pollMs, orElse, label })
                                 waits until it is truthy and returns the value
  b.waitText(s) / waitFor(selector)
  b.js(code) / b.text(selector)  what it says, as a string (js: JSON)
  b.snap(path)                   a screenshot
  b.mouse / drag / keyDown / keyUp / wheel / drive      (bx help games)

Wait with b.until, never with a loop of b.js and b.sleep. It is one command
however long it takes. A miss tells you the last value it saw. It looks
every 100 ms and gives up after 5 s unless you say otherwise.

  const score = await b.until("window.game.over && window.game.score");
  const tour = await b.until("window.tour", { orElse: false });  a miss is an answer

It sees a state the moment it is there, which a slower loop used to miss. A list
about to redraw still has its old rows: wait for the new ones, not for any.

A flow has its own tab and closes it. Headless, the tab draws at full speed
whatever else is open; in a visible browser it sits behind the open tab, where
Chrome draws once a second. --record films the run (bx help record).
