// The same click on "Add task", as four tools reply. Verbatim from the bench
// run of 2026-11-09 (plans/2026-11-09-bx-eval-fable/memos/bench.md, task T2).
// `then` is the follow-up call each tool's own docs teach for seeing the result.

import type { Tool } from "./bench";

export type Reply = {
  tool: Tool;
  cmd: string;
  out: string[];
  then?: { cmd: string; out: string[] };
};

export const REPLIES: Reply[] = [
  {
    tool: "bx",
    cmd: 'bx click "Add task"',
    out: ['✓ clicked "Add task"', "dom +3 −0", 'focus button "Add task"'],
  },
  {
    tool: "ab",
    cmd: "agent-browser click @e3333",
    out: ["✓ Done"],
    then: {
      cmd: "agent-browser snapshot -i",
      out: [
        '- link "Tasks" [ref=e3336]',
        '- link "Settings" [ref=e3337]',
        '- link "Game" [ref=e3338]',
        '- button "Sign out" [ref=e3339]',
        '- heading "Tasks" [level=1, ref=e3331]',
        '- textbox "What needs doing?" [ref=e3332]',
        '- button "Add task" [ref=e3333]',
        '- button "Delete Buy milk ab-default" [ref=e3340]',
        '- button "Load slow widget" [ref=e3334]',
        '- button "Trigger error" [ref=e3335]',
      ],
    },
  },
  {
    tool: "pwmcp",
    cmd: 'browser_click {"element":"Add task","target":"f14e19"}',
    out: [
      "### Ran Playwright code",
      "```js",
      "await page.getByTestId('add-task').click();",
      "```",
      "### Page",
      "- Page URL: http://127.0.0.1:52707/fixture/#/tasks",
      "- Page Title: TaskBox",
      "### Snapshot",
      "- [Snapshot](.playwright-mcp/page-2026-11-10T02-07-54-271Z.yml)",
    ],
    then: {
      cmd: "Read .playwright-mcp/page-2026-11-10T02-07-54-271Z.yml",
      out: [
        "- generic [ref=f14e1]:",
        "  - navigation [ref=f14e11]:",
        '    - link "Tasks" [ref=f14e12] [cursor=pointer]:',
        '      - /url: "#/tasks"',
        '    - link "Settings" [ref=f14e13] [cursor=pointer]:',
        '      - /url: "#/settings"',
        '    - link "Game" [ref=f14e14] [cursor=pointer]:',
        '      - /url: "#/game"',
        '    - button "Sign out" [ref=f14e15] [cursor=pointer]',
        "  - main [ref=f14e2]:",
        '    - heading "Tasks" [level=1] [ref=f14e16]',
        "    - generic [ref=f14e17]:",
        '      - textbox "What needs doing?" [ref=f14e18]',
        '      - button "Add task" [active] [ref=f14e19] [cursor=pointer]',
        "    - list [ref=f14e23]:",
        "      - listitem [ref=f14e24]:",
        "        - generic [ref=f14e25]: Buy milk pwmcp-default",
        '        - button "Delete Buy milk pwmcp-default" [ref=f14e26] [cursor=pointer]: Delete',
        "    - generic [ref=f14e20]:",
        '      - button "Load slow widget" [ref=f14e21] [cursor=pointer]',
        '      - button "Trigger error" [ref=f14e22] [cursor=pointer]',
      ],
    },
  },
  {
    tool: "cdt",
    cmd: 'click {"pageId":1,"uid":"15_10","includeSnapshot":true}',
    out: [
      "Successfully clicked on the element",
      "## Latest page snapshot",
      'uid=14_0 RootWebArea "TaskBox" url="http://127.0.0.1:52707/fixture/#/tasks"',
      "  uid=15_0 navigation",
      '    uid=15_1 link "Tasks" url="http://127.0.0.1:52707/fixture/#/tasks"',
      '    uid=15_3 link "Settings" url="http://127.0.0.1:52707/fixture/#/settings"',
      '    uid=15_5 link "Game" url="http://127.0.0.1:52707/fixture/#/game"',
      '    uid=15_7 button "Sign out"',
      "  uid=14_1 main",
      '    uid=15_8 heading "Tasks" level="1"',
      '    uid=15_9 textbox "What needs doing?"',
      '    uid=15_10 button "Add task" focusable focused',
      '    uid=16_0 "Buy milk cdt-default"',
      '    uid=16_1 button "Delete Buy milk cdt-default"',
      '    uid=15_11 button "Load slow widget"',
      '    uid=15_12 button "Trigger error"',
    ],
  },
];

/** More bx replies, captured 2026-11-10 on the same fixture. */
export const BX_MORE: { cmd: string; out: string[]; exit?: number }[] = [
  {
    cmd: 'bx click "Trigger error"',
    out: [
      '✓ clicked "Trigger error"',
      "⚠ console: TaskBox: simulated failure",
      "⚠ console: Failed to load resource: the server responded with a status of 404 (Not Found)",
      'focus button "Trigger error"',
    ],
  },
  {
    cmd: 'bx expect text "Order placed" --timeout 500',
    out: ['✗ expect text "Order placed" — text not visible within 500ms — --timeout <ms> to adjust'],
    exit: 1,
  },
  {
    cmd: "bx do \"click Settings; click 'Dark mode'; expect text 'Dark mode on'\"",
    out: [
      "▸ click Settings",
      '✓ clicked "Settings"',
      "→ http://127.0.0.1:54166/fixture/#/settings — TaskBox",
      "dom +12 −17",
      "▸ click 'Dark mode'",
      '✓ clicked "Dark mode"',
      'focus checkbox "Dark mode"',
      "▸ expect text 'Dark mode on'",
      '✓ expect text "Dark mode on"',
    ],
  },
];

export const FLOW_SOURCE = `import { flow } from "bx/flow";

export default flow("add-task", async (b) => {
  await b.open("http://127.0.0.1:54166/fixture/");
  await b.fill("Email", "demo@taskbox.test");
  await b.fill("Password", "hunter2");
  await b.click("Sign in");
  await b.fill("What needs doing?", "Buy oat milk");
  await b.click("Add task");
  await b.expectText("Buy oat milk");
});`;

export const FLOW_RUN = {
  cmd: "bx run flows/add-task.flow.ts",
  out: [
    "  • open http://127.0.0.1:54166/fixture/ (273ms)",
    '  • fill "Email" = "demo@taskbox.test" (118ms)',
    '  • fill "Password" = "hunter2" (80ms)',
    '  • click "Sign in" (141ms)',
    '  • fill "What needs doing?" = "Buy oat milk" (79ms)',
    '  • click "Add task" (62ms)',
    '  • expectText "Buy oat milk" (3ms)',
    "PASS add-task (760ms, 7 steps)",
  ],
};
