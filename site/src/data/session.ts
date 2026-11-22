// The hero session. Captured 2026-11-10 against the TaskBox fixture that ships
// in the repo (fixtures/app), bx 0.1.0 at c887c9f, headless Chrome. Every line
// is what bx printed; the screenshots are `bx snap` after each call.

export type Call = {
  cmd: string;
  out: string[];
  /** Screenshot showing the page after this call (public/shots/step-N.png). */
  shot: number;
};

export const SESSION: Call[] = [
  {
    cmd: "bx open http://127.0.0.1:54166/fixture/",
    out: [
      "✓ TaskBox — http://127.0.0.1:54166/fixture/",
      "",
      '[1] textbox "Email"',
      '[2] textbox "Password"',
      '[3] button "Sign in"',
    ],
    shot: 1,
  },
  {
    cmd: "bx fill Email demo@taskbox.test",
    out: ['✓ filled "Email" with "demo@taskbox.test"', 'focus textbox "Email"'],
    shot: 2,
  },
  {
    cmd: "bx fill Password hunter2",
    out: ['✓ filled "Password" with "hunter2"', 'focus textbox "Password"'],
    shot: 3,
  },
  {
    cmd: 'bx click "Sign in"',
    out: [
      '✓ clicked "Sign in"',
      "→ http://127.0.0.1:54166/fixture/#/tasks — TaskBox",
      "dom +14 −7",
    ],
    shot: 4,
  },
  {
    cmd: 'bx fill "What needs doing?" "Buy oat milk"',
    out: [
      '✓ filled "What needs doing?" with "Buy oat milk"',
      'focus textbox "What needs doing?"',
    ],
    shot: 5,
  },
  {
    cmd: 'bx click "Add task"',
    out: ['✓ clicked "Add task"', "dom +3 −0", 'focus button "Add task"'],
    shot: 6,
  },
  {
    cmd: 'bx expect text "Buy oat milk"',
    out: ['✓ expect text "Buy oat milk"'],
    shot: 6,
  },
];

/** Where bx's three refs sit on the first screenshot, in the 1280×800 viewport. */
export const PINS: { ref: number; x: number; y: number }[] = [
  { ref: 1, x: 320, y: 115 },
  { ref: 2, x: 320, y: 186 },
  { ref: 3, x: 320, y: 231 },
];

/** The bench's estimate: characters the agent reads back, divided by four. */
export function tokens(lines: string[]): number {
  return Math.round((lines.join("\n").length + 1) / 4);
}

export const SESSION_TOKENS = Math.round(
  SESSION.reduce((n, c) => n + c.out.join("\n").length + 1, 0) / 4,
);
