// `bx check`: what a person would call broken at a glance, as text. A page wider
// than its screen, text cut off or sticking out of its box, pictures that didn't
// load.
//
// Node runtime (like the rest of src/daemon). pageProblems runs in the page: it
// must not reference anything outside its own body.

import type { CheckProblem } from "../protocol.ts";

/**
 * In-page: the problems of what is laid out right now, at most `max` of a kind.
 * `screen`: the width of the phone or tablet being shown, null on a desktop.
 *
 * It only reports what nobody does on purpose. Text that is wholly out of sight
 * (a closed accordion, a screen-reader label, the next slide), ends in an
 * ellipsis or a line clamp, fades out under a mask, sits in something that
 * scrolls, or is moving, is left alone.
 */
export function pageProblems(o: { screen: number | null; max: number }): { problems: CheckProblem[]; more: number } {
  const problems: CheckProblem[] = [];
  const counts = new Map<string, number>();
  let more = 0;
  const add = (kind: CheckProblem["kind"], where: string, text: string): void => {
    const n = (counts.get(kind) ?? 0) + 1;
    counts.set(kind, n);
    if (n > o.max) more++;
    else problems.push({ kind, where, text });
  };

  const root = document.documentElement;
  const body = document.body;
  const styles = new Map<Element, CSSStyleDeclaration>();
  const css = (e: Element): CSSStyleDeclaration => {
    const known = styles.get(e);
    if (known) return known;
    const fresh = getComputedStyle(e);
    styles.set(e, fresh);
    return fresh;
  };
  const up = (e: Element): Element | null => {
    if (e.assignedSlot) return e.assignedSlot;
    if (e.parentElement) return e.parentElement;
    const top = e.getRootNode();
    return top instanceof ShadowRoot ? top.host : null;
  };
  const label = (e: Element): string => {
    const testid = e.getAttribute("data-testid");
    if (testid) return `${e.localName}[data-testid=${testid}]`;
    if (e.id) return `${e.localName}#${e.id}`;
    return e.localName + Array.from(e.classList).slice(0, 2).map((c) => `.${c}`).join("");
  };
  const quote = (s: string): string => {
    const t = s.replace(/\s+/g, " ").trim();
    return JSON.stringify(t.length > 40 ? `${t.slice(0, 39)}…` : t);
  };
  const px = (n: number): number => Math.round(n);
  const moves = new Map<Element, boolean>();
  const moving = (e: Element | null): boolean => {
    if (!e) return false;
    const known = moves.get(e);
    if (known !== undefined) return known;
    const is = e.getAnimations().some((a) => a.playState === "running") || moving(up(e));
    moves.set(e, is);
    return is;
  };

  const elements: Element[] = [];
  const texts: Text[] = [];
  const visit = (from: Document | ShadowRoot): void => {
    const walk = document.createTreeWalker(from, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n && elements.length < 30_000; n = walk.nextNode()) {
      if (n instanceof Element) {
        elements.push(n);
        if (n.shadowRoot) visit(n.shadowRoot);
      } else if (n instanceof Text && n.data.trim() !== "") texts.push(n);
    }
  };
  visit(document);

  const across = root.clientWidth;
  const down = window.innerHeight;
  // The page scrolls by whichever of html and body sets it.
  const pageOverflow = css(root).overflowX !== "visible" ? css(root).overflowX : body ? css(body).overflowX : "visible";
  const scrollsAcross = pageOverflow !== "hidden" && pageOverflow !== "clip";

  // --- made for a phone at all?
  if (o.screen !== null && across > o.screen + 1) {
    add("zoom", "head", `not laid out for a phone (<meta name="viewport">): ${across} px wide, so it shows zoomed out`);
  }

  // --- wider than the screen
  const whole = document.scrollingElement?.scrollWidth ?? root.scrollWidth;
  if (scrollsAcross && whole > across + 1) {
    const right = (e: Element): number => e.getBoundingClientRect().right + window.scrollX;
    const heldIn = (e: Element): boolean => {
      for (let a: Element | null = e; a && a !== body && a !== root; a = up(a)) {
        if (css(a).position === "fixed") return true;
        if (a !== e && css(a).overflowX !== "visible") return true;
      }
      return false;
    };
    const culprits = elements
      .filter((e) => {
        if (e === root || e === body) return false;
        const r = e.getBoundingClientRect();
        if (r.width < 1 || r.height < 1 || r.right + window.scrollX <= across + 1) return false;
        const parent = up(e);
        // The outermost one that sticks out; what's in it only follows.
        return (parent === null || parent === root || parent === body || right(parent) <= across + 1) && !heldIn(e);
      })
      .sort((a, b) => right(b) - right(a))
      .slice(0, 3);
    const who = culprits.map((e) => `${label(e)} (${px(e.getBoundingClientRect().width)} px wide)`).join(", ");
    const first = culprits[0];
    add(
      "wide",
      first ? label(first) : "body",
      `the page is ${whole} px wide on a ${across} px screen${who ? `: ${who}` : ": a margin, or something drawn by CSS alone"}`,
    );
  }

  // --- text cut off, or sticking out of its box
  type Box = { left: number; right: number; top: number; bottom: number };
  const inner = (e: Element): Box => {
    const r = e.getBoundingClientRect();
    const s = css(e);
    return {
      left: r.left + parseFloat(s.borderLeftWidth),
      right: r.right - parseFloat(s.borderRightWidth),
      top: r.top + parseFloat(s.borderTopWidth),
      bottom: r.bottom - parseFloat(s.borderBottomWidth),
    };
  };
  const seeThrough = (color: string): boolean => color === "transparent" || /[,/]\s*0(\.0+)?\)$/.test(color);
  const isBox = (e: Element): boolean => {
    const s = css(e);
    if (s.display === "inline" || s.display === "contents") return false;
    if (!seeThrough(s.backgroundColor) || s.backgroundImage !== "none") return true;
    return [s.borderLeftWidth, s.borderRightWidth, s.borderTopWidth, s.borderBottomWidth].filter((w) => parseFloat(w) > 0).length > 2;
  };
  type Found = { kind: "cut" | "spill"; text: string; n: number };
  const byBox = new Map<Element, Found>();
  const note = (box: Element, kind: Found["kind"], text: string): void => {
    const known = byBox.get(box);
    if (known) known.n++;
    else byBox.set(box, { kind, text, n: 1 });
  };

  /** What a clipping box leaves of the lines: null when nothing is lost, "gone" when nothing shows. */
  const clipped = (lines: DOMRect[], box: Box, x: boolean, y: boolean): string | "gone" | null => {
    let hidden = 0;
    let sliced = 0;
    let lost = "";
    for (const r of lines) {
      if ((x && (r.right <= box.left + 1 || r.left >= box.right - 1)) || (y && (r.bottom <= box.top + 1 || r.top >= box.bottom - 1))) {
        hidden++;
        continue;
      }
      const wide = x ? Math.max(0, box.left - r.left) + Math.max(0, r.right - box.right) : 0;
      const tall = y ? Math.max(0, box.top - r.top) + Math.max(0, r.bottom - box.bottom) : 0;
      if (wide > 4) lost ||= `${px(r.width - wide)} of ${px(r.width)} px show`;
      // A line's box is taller than its letters: only a real slice counts.
      else if (tall > r.height * 0.4 && tall > 4) sliced++;
    }
    if (hidden === lines.length) return "gone";
    if (lost) return lost;
    if (sliced === 0 && (hidden === 0 || !y)) return null;
    const whole = lines.length - hidden - sliced;
    return whole === 0 ? "only a slice of its height shows" : `${whole} of ${lines.length} lines show`;
  };

  const range = document.createRange();
  for (const t of texts) {
    const p = t.parentElement;
    if (!p || p.closest("script,style,noscript,template,title,option,textarea,svg,[aria-hidden=true]")) continue;
    if (!p.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    range.selectNodeContents(t);
    const lines = Array.from(range.getClientRects()).filter((r) => r.width > 1 && r.height > 1).slice(0, 60);
    if (lines.length === 0) continue;

    // A component may show its text inside a slot of its own.
    const from: Element = t.assignedSlot ?? p;
    let x = true;
    let y = true;
    let detached = false; // absolute: only a positioned ancestor holds it
    let fixed = false;
    let done = false;
    for (let a: Element | null = from; a && !done && (x || y); a = up(a)) {
      const s = css(a);
      const holds = !detached || s.position !== "static" || s.transform !== "none";
      // Faded out, or clipped to nothing for screen readers.
      if (s.maskImage !== "none" || s.clipPath !== "none" || s.clip !== "auto") done = true;
      if (holds && !done) {
        detached = false;
        if (a !== root && a !== body && s.display !== "inline" && s.display !== "contents") {
          const hidesX = s.overflowX === "hidden" || s.overflowX === "clip";
          const hidesY = s.overflowY === "hidden" || s.overflowY === "clip";
          // Reachable by scrolling, or shortened on purpose: that direction is settled.
          const clamped = hidesY && s.webkitLineClamp !== "none";
          if (s.overflowX === "auto" || s.overflowX === "scroll" || (hidesX && s.textOverflow !== "clip") || clamped) x = false;
          if (s.overflowY === "auto" || s.overflowY === "scroll" || clamped) y = false;
          if ((x && hidesX) || (y && hidesY)) {
            const box = inner(a);
            const loss = box.right - box.left < 4 || box.bottom - box.top < 4 ? "gone" : clipped(lines, box, x && hidesX, y && hidesY);
            if (loss !== null) {
              if (loss !== "gone" && !moving(from)) note(a, "cut", `${quote(t.data)} is cut off by ${label(a)}: ${loss}`);
              done = true;
            }
          }
        }
      }
      if (s.position === "fixed") {
        fixed = true;
        break;
      }
      if (s.position === "absolute") detached = true;
    }
    if (done) continue;

    // The edge of the screen cuts too, where the page can't be scrolled to the rest.
    const edgeX = x && (fixed || !scrollsAcross);
    if (edgeX || (fixed && y)) {
      const loss = clipped(lines, { left: 0, right: across, top: 0, bottom: down }, edgeX, fixed && y);
      if (loss !== null) {
        if (loss !== "gone" && !moving(from)) note(p, "cut", `${quote(t.data)} runs off the screen: ${loss}`);
        continue;
      }
    }

    // Out of the nearest thing drawn as a box around it.
    for (let a: Element | null = from, i = 0; a && a !== root && a !== body && i < 6; a = up(a), i++) {
      const s = css(a);
      if (isBox(a)) {
        const box = a.getBoundingClientRect();
        if (box.width < 8 || box.height < 8) break;
        // Text that starts outside a box was put there; what someone scrolls to isn't lost.
        if (!lines.some((r) => r.left < box.right && r.right > box.left && r.top < box.bottom && r.bottom > box.top)) break;
        const wide = x ? Math.max(...lines.map((r) => Math.max(r.right - box.right, box.left - r.left))) : 0;
        const tall = y ? Math.max(...lines.map((r) => Math.max(r.bottom - box.bottom, box.top - r.top))) : 0;
        const lineHeight = lines[0]?.height ?? 0;
        if (wide > 4 && !moving(from)) note(a, "spill", `${quote(t.data)} sticks ${px(wide)} px out of ${label(a)}`);
        else if (tall > lineHeight * 0.5 && !moving(from)) note(a, "spill", `${quote(t.data)} sticks ${px(tall)} px out of ${label(a)}, above or below`);
        break;
      }
      if (s.position === "absolute" || s.position === "fixed" || s.overflowX !== "visible" || s.transform !== "none") break;
    }
  }
  for (const [box, f] of byBox) add(f.kind, label(box), f.n === 1 ? f.text : `${f.text} (and ${f.n - 1} more in it)`);

  // --- pictures that didn't load
  for (const e of elements) {
    if (e instanceof HTMLImageElement) {
      const src = e.currentSrc || e.src;
      if (src === "" || !e.complete || e.naturalWidth > 0 || !e.checkVisibility()) continue;
      const alt = e.alt === "" ? "" : ` alt=${quote(e.alt)}`;
      add("image", label(e), `<img${alt}> didn't load: ${src.length > 120 ? `${src.slice(0, 119)}…` : src}`);
    } else if (e instanceof HTMLVideoElement && e.error) {
      add("image", label(e), `<video> didn't load: ${e.currentSrc.slice(0, 120)}`);
    }
  }
  return { problems, more };
}
