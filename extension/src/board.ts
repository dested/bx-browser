// The line to Sal Widgets' bx panel (boardWire.ts). Up whenever the panel is:
// the panel lists every window, lent or not, so this doesn't wait for a lend.

import { BOARD_PORT, BoardMsgSchema, type BoardMsg, type BoardState } from "./boardWire.ts";

// Any extension API call or socket traffic resets the worker's 30 s idle timer.
const ALIVE_MS = 20_000;
const RETRY_ALARM = "board";
/** Chrome's shortest alarm. */
const RETRY_MINUTES = 0.5;

export class Board {
  private ws: WebSocket | null = null;
  private port = BOARD_PORT;
  private alive: ReturnType<typeof setInterval> | null = null;
  private said = "";
  private readonly onMessage: (msg: BoardMsg) => void;
  private readonly onOpen: () => void;

  constructor(on: { message: (msg: BoardMsg) => void; open: () => void }) {
    this.onMessage = on.message;
    this.onOpen = on.open;
    // An alarm, not a timer: the worker sleeps while nothing is lent and the panel is away.
    chrome.alarms.onAlarm.addListener((alarm) => {
      if (alarm.name === RETRY_ALARM) this.connect();
    });
    void chrome.alarms.create(RETRY_ALARM, { periodInMinutes: RETRY_MINUTES });
  }

  get open(): boolean {
    return this.ws?.readyState === WebSocket.OPEN;
  }

  connect(): void {
    if (this.ws) return;
    const socket = new WebSocket(`ws://127.0.0.1:${this.port}/chrome`);
    this.ws = socket;
    socket.onopen = () => {
      this.said = "";
      this.alive = setInterval(() => {
        if (this.open) socket.send('{"type":"alive"}');
      }, ALIVE_MS);
      this.onOpen();
    };
    socket.onmessage = (event) => {
      if (typeof event.data !== "string") return;
      const msg = parse(event.data);
      if (msg) this.onMessage(msg);
    };
    socket.onclose = () => {
      if (this.ws !== socket) return;
      this.ws = null;
      if (this.alive) clearInterval(this.alive);
      this.alive = null;
    };
  }

  /** Sends the state if it says anything new. `force` answers a switch even when nothing changed. */
  send(state: BoardState, force = false): void {
    if (!this.ws || !this.open) return;
    const text = JSON.stringify(state);
    if (text === this.said && !force) return;
    this.said = text;
    this.ws.send(text);
  }

  /** Tests: another port, from now on. */
  setPort(port: number): void {
    this.port = port;
    const open = this.ws;
    this.ws = null;
    if (this.alive) clearInterval(this.alive);
    this.alive = null;
    open?.close();
    this.connect();
  }
}

function parse(raw: string): BoardMsg | null {
  try {
    const msg = BoardMsgSchema.safeParse(JSON.parse(raw));
    return msg.success ? msg.data : null;
  } catch {
    return null;
  }
}
