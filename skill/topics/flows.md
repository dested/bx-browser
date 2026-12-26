bx flows: checks that replay with no model

A flow is a TypeScript file. `bx run flows/checkout.flow.ts` runs it, prints
each step and exits 1 at the first failure. Commit flows to the project.

  import { flow } from "bx/flow";

  export default flow("checkout", async (b) => {
    await b.open("http://localhost:7421/cart");
    await b.click("Place order");
    await b.expectText("Order placed");
  });

Steps take the same targets as the CLI, as text, @refs or selectors:

  b.open(url, { accept, answer })  b.click(t, { accept, answer })
  b.fill(t, value)               b.press(key, { accept, answer })
  b.select(t, value)             b.upload(t, files)
  b.expectText(s) / expectUrl(s) / expectVisible(t) / expectNotVisible(t)
  b.expectJs(code) / expectNoConsoleErrors()
  b.viewport(390, 844, { dpr: 3, touch: true })
  b.until(code, { timeoutMs, pollMs })
                                 waits until it is truthy and returns the value
  b.waitText(s) / waitFor(selector)
  b.js(code) / b.text(selector)  what it says, as a string (js: JSON)
  b.snap(path)                   a screenshot
  b.mouse / drag / keyDown / keyUp / wheel / drive      (bx help games)

Wait with b.until, never with a loop of b.js and b.sleep. It is one command
however long it takes. A miss tells you the last value it saw. It looks
every 100 ms and gives up after 5 s unless you say otherwise.

  const score = await b.until("window.game.over && window.game.score");

A flow has its own tab and closes it. Headless, the tab draws at full speed
whatever else is open; in a visible browser it sits behind the open tab, where
Chrome draws once a second. --record films the run (bx help record).
`bx agent "<task>" --save <name>` writes a flow from what the agent did.
