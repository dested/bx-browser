// The wire between the bx extension and Sal Widgets' bx panel: JSON text
// frames over one WebSocket per Chrome profile, ws://127.0.0.1:7312/chrome.
// The panel (C:\code\sal-widgets) serves it and pins our Origin. The contract,
// field by field, is in plans/2026-12-16-bx-widget.md: add fields, never rename
// or retype one, and bump `v` if a break can't be avoided.

import { z } from "zod";

/** Next to the relay's 7311. */
export const BOARD_PORT = 7312;

/**
 * off · waiting (on, no bx running) · ready (bx can drive the tab in front) ·
 * working (a command is running here, or just did) · blocked (on, but bx can't
 * drive the tab in front).
 */
export type WindowState = "off" | "waiting" | "ready" | "working" | "blocked";

export interface BoardWindow {
  windowId: number;
  /** The tab in front. */
  title: string;
  host: string;
  tabs: number;
  focusedAt: number;
  on: boolean;
  onSince: number;
  state: WindowState;
  why: string;
  stuck: Array<{ title: string; host: string }>;
  last: { summary: string; ok: boolean; error: string; at: number; by: string } | null;
}

export interface BoardState {
  type: "state";
  v: 1;
  browser: { id: string; email: string; extension: string };
  bx: "idle" | "connected" | "outdated";
  bxDetail: string;
  windows: BoardWindow[];
}

export const BoardMsgSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("set"), windowId: z.number(), on: z.boolean() }),
  z.object({ type: z.literal("focus"), windowId: z.number() }),
]);
export type BoardMsg = z.infer<typeof BoardMsgSchema>;
