// Did the page get the input? For minutes at a time Chrome can acknowledge a
// click or a key that never reaches the page (seen 2026-12-16 and 12-25), and bx
// would report a click that didn't happen. Chrome counts the events each document
// was sent, whatever the page's own listeners do with them, so those counts tell.
// Every frame is asked: which one a point or the focus belongs to can't always be
// seen from outside (another site's frame, a closed shadow root).
//
// Node runtime (like the rest of src/daemon).

import type { Frame, Page } from "playwright-core";

export type CountedEvent = "pointerdown" | "keydown";

interface EventCount {
  /** performance.timeOrigin: which document this is. */
  doc: number;
  n: number;
}

const TRIES = 3;
const RETRY_MS = 150;
/** How long after the page itself a frame may take to answer (one that hasn't loaded never does). */
const FRAME_MS = 100;

/** How many `type` events each document in the page has been sent; null for a frame that can't say. */
async function eventCounts(page: Page, type: CountedEvent): Promise<Map<Frame, EventCount | null>> {
  const read = (frame: Frame): Promise<EventCount | null> =>
    frame
      .evaluate((t) => {
        // An open select or date picker takes the keys itself, and the page is never told.
        if (t === "keydown" && document.activeElement?.matches(":is(select, input):open") === true) return null;
        return { doc: performance.timeOrigin, n: performance.eventCounts.get(t) ?? 0 };
      }, type)
      .catch(() => null);
  const top = page.mainFrame();
  const first = read(top);
  const late = first.then(() => new Promise<null>((resolve) => setTimeout(resolve, FRAME_MS, null)));
  const frames = page.frames().filter((f) => f !== top);
  const rest = await Promise.all(frames.map((f) => Promise.race([read(f), late])));
  return new Map([[top, await first], ...frames.map((f, i): [Frame, EventCount | null] => [f, rest[i] ?? null])]);
}

/** False only when every document is the one it was, could answer, and was sent nothing. */
function anySent(before: Map<Frame, EventCount | null>, after: Map<Frame, EventCount | null>): boolean {
  if (before.size !== after.size) return true;
  for (const [frame, was] of before) {
    const is = after.get(frame);
    if (!was || !is || is.doc !== was.doc || is.n > was.n) return true;
  }
  return false;
}

/**
 * Runs `send`, which sends the page one click or key. When no document in the
 * page was sent anything, nothing happened, so it is safe to send again; after
 * TRIES it is an error. A page that can't tell counts as one that got it.
 */
export async function untilSeen(page: Page, type: CountedEvent, send: () => Promise<void>): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    const before = await eventCounts(page, type);
    await send();
    if ([...before.values()].includes(null)) return;
    if (anySent(before, await eventCounts(page, type))) return;
    if (attempt === TRIES) {
      const what = type === "keydown" ? "key" : "click";
      throw { code: "timeout", message: `Chrome took the ${what} ${TRIES} times but the page was never sent it; nothing happened, so try again` };
    }
    await new Promise((resolve) => setTimeout(resolve, RETRY_MS * attempt));
  }
}
