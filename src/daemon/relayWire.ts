// The wire between the bx Chrome extension (extension/src/background.ts) and
// the `bx --chrome` daemon's relay (relay.ts): JSON text frames over one
// WebSocket per Chrome profile, ws://127.0.0.1:<BRIDGE_PORT>/extension.
//
// ⚠ Imported by the daemon (Node type stripping: node:* and zod only, no
// Bun.*, no enums) and bundled into the extension. Bump BRIDGE_PROTOCOL on any
// breaking change: an unpacked extension never updates itself, and the daemon
// tells Sal to reload it when the numbers differ.

import { z } from "zod";

export const BRIDGE_PROTOCOL = 1;
export { BRIDGE_PORT, CHROME_PROFILE } from "../constants.ts";
/** Fixed by the `key` in extension/manifest.json; the relay refuses any other Origin. */
export const EXTENSION_ID = "gfkmakpkaeipgjojafigkemjbchiejoc";

/** CDP's TargetInfo, as much of it as Playwright reads. */
export const TargetInfoSchema = z.object({
  targetId: z.string(),
  type: z.string(),
  title: z.string(),
  url: z.string(),
  attached: z.boolean(),
  canAccessOpener: z.boolean(),
  browserContextId: z.string().optional(),
  openerId: z.string().optional(),
});
export type TargetInfo = z.infer<typeof TargetInfoSchema>;

export const LentWindowSchema = z.object({
  windowId: z.number(),
  /** ms epoch; the newest lent window is where `bx tab new` opens. */
  lentAt: z.number(),
});
export type LentWindow = z.infer<typeof LentWindowSchema>;

// ---------------------------------------------------------------------------
// Extension → daemon
// ---------------------------------------------------------------------------

export const ExtMsgSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("hello"),
    protocol: z.number(),
    /** manifest version, for `bx --chrome status`. */
    version: z.string(),
    userAgent: z.string(),
    /** This Chrome profile's own id (0.2.0 on), for the command log and Sal Widgets. */
    browserId: z.string().optional(),
  }),
  /** Every lent window, sent on connect and after each lend or take-back. */
  z.object({ type: z.literal("windows"), windows: z.array(LentWindowSchema) }),
  /** Every lent tab is attached (after welcome or reattach). */
  z.object({ type: z.literal("ready") }),
  /** bx's debugger is on this tab now. */
  z.object({
    type: z.literal("attached"),
    tabId: z.number(),
    windowId: z.number(),
    targetInfo: TargetInfoSchema,
    openerTabId: z.number().optional(),
    /** The tab Chrome shows in its window right now. */
    active: z.boolean(),
    /** bx opened it (createTab), so bx may close it. */
    byBx: z.boolean(),
  }),
  /** bx's debugger is off this tab (closed, taken back, Chrome detached it). */
  z.object({ type: z.literal("detached"), tabId: z.number(), reason: z.string() }),
  /** A CDP event from the tab (no sessionId) or one of its child sessions. */
  z.object({
    type: z.literal("event"),
    tabId: z.number(),
    sessionId: z.string().optional(),
    method: z.string(),
    params: z.unknown().optional(),
  }),
  /** The answer to a daemon request with the same id. */
  z.object({
    type: z.literal("result"),
    id: z.number(),
    result: z.unknown().optional(),
    error: z.string().optional(),
  }),
]);
export type ExtMsg = z.infer<typeof ExtMsgSchema>;

// ---------------------------------------------------------------------------
// Daemon → extension
// ---------------------------------------------------------------------------

/** How a command went, for the button and Sal Widgets. `by` is the sender's project folder. */
export const CommandOutcomeSchema = z.object({
  summary: z.string(),
  ok: z.boolean(),
  error: z.string(),
  at: z.number(),
  by: z.string(),
});
export type CommandOutcome = z.infer<typeof CommandOutcomeSchema>;

export const DaemonMsgSchema = z.discriminatedUnion("type", [
  /** After hello: attach to every tab in the lent windows. */
  z.object({ type: z.literal("welcome"), protocol: z.number() }),
  /** Drop every debugger session and attach fresh (a new Playwright connection). */
  z.object({ type: z.literal("reattach") }),
  /** chrome.debugger.sendCommand on the tab, or on its child session. Answer: result. */
  z.object({
    type: z.literal("cdp"),
    id: z.number(),
    tabId: z.number(),
    sessionId: z.string().optional(),
    method: z.string(),
    params: z.unknown().optional(),
  }),
  /**
   * Open a background tab in this lent window (none given, or not lent any more: the newest lent one),
   * attach, then answer {tabId, targetId}.
   */
  z.object({ type: z.literal("createTab"), id: z.number(), url: z.string(), windowId: z.number().optional() }),
  /**
   * Close a tab bx opened; a tab Sal had (or any tab, with letGo) is let go of
   * instead and stays open. Answer: {closed}.
   */
  z.object({ type: z.literal("closeTab"), id: z.number(), tabId: z.number(), letGo: z.boolean().optional() }),
  // No answer wanted. Extensions before 0.2.0 ignore these, so they don't bump the protocol.
  /** `bx chrome install` left this version on disk: reload to run it, lent windows kept. */
  z.object({ type: z.literal("reload"), version: z.string() }),
  /** Lent tabs that answer bx, and those that don't. Tabs still being asked are in neither. */
  z.object({ type: z.literal("tabs"), ready: z.array(z.number()), stuck: z.array(z.number()) }),
  /** Command `id` started in this tab, or ended there with `last`. */
  z.object({
    type: z.literal("activity"),
    tabId: z.number(),
    id: z.number(),
    running: z.boolean(),
    last: CommandOutcomeSchema.optional(),
  }),
]);
export type DaemonMsg = z.infer<typeof DaemonMsgSchema>;

export const CreateTabResultSchema = z.object({ tabId: z.number(), targetId: z.string() });
export const CloseTabResultSchema = z.object({ closed: z.boolean() });
