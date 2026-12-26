// Did the page get the input? For minutes at a time Chrome can acknowledge a
// click or a key that never reaches the page (seen 2026-12-16 and 12-25), and bx
// would report a click that didn't happen. Chrome counts the events each document
// was sent, whatever the page's own listeners do with them, so that count tells.
//
// Node runtime (like the rest of src/daemon). countOf runs in the page: it must
// not reference anything outside its own body.

import type { Page } from "playwright-core";

export type CountedEvent = "pointerdown" | "keydown";

export interface EventCount {
  /** performance.timeOrigin: which document this is. */
  doc: number;
  n: number;
}

const TRIES = 3;
const RETRY_MS = 150;

/**
 * In-page: how many `type` events this document has been sent. Null when the
 * next one would go to a document inside it (a frame under the point, or with
 * the focus), whose events don't count here.
 */
export function countOf(o: { type: CountedEvent; at?: { x: number; y: number } }): EventCount | null {
  let target = o.at ? document.elementFromPoint(o.at.x, o.at.y) : document.activeElement;
  while (target?.shadowRoot) {
    const inner = o.at ? target.shadowRoot.elementFromPoint(o.at.x, o.at.y) : target.shadowRoot.activeElement;
    if (!inner || inner === target) break;
    target = inner;
  }
  if (target !== null && /^(iframe|frame|object|embed)$/.test(target.localName)) return null;
  return { doc: performance.timeOrigin, n: performance.eventCounts.get(o.type) ?? 0 };
}

/**
 * Runs `send`, which sends one input and returns the count from just before it
 * (null: can't tell). When the page was sent nothing, nothing happened, so it is
 * safe to send again; after TRIES it is an error.
 */
export async function untilSeen(page: Page, type: CountedEvent, send: () => Promise<EventCount | null>): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    const before = await send();
    if (before === null) return;
    const after = await page.evaluate(countOf, { type }).catch(() => null);
    // A new document, or one that can't answer, got here through this input.
    if (after === null || after.doc !== before.doc || after.n > before.n) return;
    if (attempt === TRIES) {
      const what = type === "keydown" ? "key" : "click";
      throw { code: "timeout", message: `Chrome took the ${what} ${TRIES} times but the page was never sent it; nothing happened, so try again` };
    }
    await new Promise((resolve) => setTimeout(resolve, RETRY_MS * attempt));
  }
}
