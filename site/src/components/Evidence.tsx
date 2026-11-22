import type { CSSProperties } from "react";
import { FIRST_LOOK, ORDER, PUBLIC_TOTAL, TASK_CALLS, TOKENS_PER_PAGE, TOOLS, TURN } from "../data/bench";
import type { Tool } from "../data/bench";
import { BX_MORE, REPLIES } from "../data/replies";
import type { Reply } from "../data/replies";
import { tokens } from "../data/session";
import { BENCH } from "../links";
import { Cmd, Out, Slip } from "./Slip";

const n = (v: number) => v.toLocaleString("en-US");

const H2 = "display text-[clamp(2.05rem,4.3vw,3.5rem)]";
const WRAP = "mx-auto max-w-[1240px] px-5 sm:px-8";

export function Turn() {
  return (
    <section className={`${WRAP} py-20 lg:py-28`}>
      <div className="grid gap-8 lg:grid-cols-2 lg:gap-20">
        <h2 className={`${H2} max-w-[15ch]`}>A tool call is a model turn, and the turn is what you pay for</h2>
        <div className="prose-col max-w-[36rem]">
          <p>
            When a coding agent calls a tool, the model re-reads its whole conversation before it decides what to do
            next. Over {n(TURN.turns)} turns of real agent work that carried a bx call, the average turn re-read{" "}
            {n(TURN.contextTokens)} tokens, took {TURN.seconds} seconds and cost 6 to 7 cents at API list prices.
            bx's own reply was about {TURN.replyTokens} of those tokens.
          </p>
          <p>
            So the size of a reply matters less than two other things. A look at the page has to be small enough to
            live in the conversation for the rest of the session. And each question a click raises has to be
            answered by that call, not by a second one.
          </p>
        </div>
      </div>

      <div className="mt-14 lg:mt-20">
        <div className="mb-2 font-semibold">One turn: {n(TURN.contextTokens)} tokens of conversation, re-read</div>
        <div className="relative h-14 bg-[#aeb9b2] sm:h-20">
          <div className="absolute inset-y-0 right-0 w-[2px] bg-pine" />
        </div>
        <div className="mt-2 text-right font-semibold text-pine">
          bx's reply: {TURN.replyTokens} tokens. To scale, it is thinner than this green line
        </div>
      </div>
    </section>
  );
}

function Stacks() {
  return (
    <div>
      <div className="grid grid-cols-5 items-end gap-2 sm:gap-8">
        {ORDER.map((tool) => {
          const tok = PUBLIC_TOTAL[tool];
          const pages = tok / TOKENS_PER_PAGE;
          return (
            <div key={tool}>
              <div className={`mb-2 leading-tight ${tool === "bx" ? "text-pine" : ""}`}>
                <div className="text-[0.95rem] font-bold tabular-nums sm:text-[1.6rem] sm:[font-stretch:112%]">
                  {n(tok)}
                </div>
                <div className="text-[0.72rem] font-medium sm:text-[0.95rem]">
                  {pages < 10 ? pages.toFixed(1) : Math.round(pages)} pages
                </div>
              </div>
              <div
                className={`stack ${tool === "bx" ? "is-bx" : ""}`}
                style={{ "--pages": pages } as CSSProperties}
              />
            </div>
          );
        })}
      </div>
      <div className="mt-3 grid grid-cols-5 gap-2 border-t-2 border-ink pt-3 sm:gap-8">
        {ORDER.map((tool) => (
          <div
            key={tool}
            className={`text-[0.72rem] font-semibold leading-tight sm:text-base ${tool === "bx" ? "text-pine" : ""}`}
          >
            {TOOLS[tool].name}
          </div>
        ))}
      </div>
    </div>
  );
}

export function Ceiling() {
  return (
    <section id="numbers" className={`${WRAP} pb-20 lg:pb-28`}>
      <div className="grid gap-8 lg:grid-cols-2 lg:gap-20">
        <h2 className={`${H2} max-w-[12ch]`}>Every read has a ceiling</h2>
        <div className="prose-col max-w-[36rem]">
          <p>
            bx distills the page inside Chrome and stops at a budget: 100 elements for the element list, 8,000
            characters for page text, the newest 30 entries for console and network. The sign-in screen above came
            back as 27 tokens: a title line and three elements. Anthropic's docs put one screenshot at 1,000 to
            1,800.
          </p>
          <p>
            Tools that return the accessibility tree return all of it, so what a look costs grows with the page. On
            a Wikipedia article that is the difference between 773 tokens and 197,964.
          </p>
        </div>
      </div>

      <h3 className="mb-8 mt-14 text-[1.35rem] font-bold leading-tight lg:mt-20">
        A first look at five public pages, in tokens and in printed pages of 60 lines by 80 characters
      </h3>
      <Stacks />

      <div className="mt-14 overflow-x-auto">
        <table className="figures min-w-[44rem] text-[0.95rem]">
          <thead>
            <tr>
              <th>Tokens the model reads for a first look</th>
              {ORDER.map((tool) => (
                <th key={tool} className={tool === "bx" ? "is-bx" : ""}>
                  {TOOLS[tool].name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {FIRST_LOOK.map((row) => (
              <tr key={row.page}>
                <td>{row.page}</td>
                {ORDER.map((tool) => (
                  <td key={tool} className={tool === "bx" ? "is-bx" : ""}>
                    {n(row.tokens[tool])}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p className="mt-8 max-w-[46rem] text-[0.98rem] text-dim">
        Measured on 9 November 2026. Each tool was driven the way its own docs teach, at its defaults, by a script
        with no model in the loop. Tokens are characters divided by four. Playwright writes its snapshot to a file
        and replies with a link, so its figure is the file the agent then reads. One run per public page. With every
        tool on its leanest documented flags the gap narrows, and on two small tasks agent-browser reads less than
        bx.{" "}
        <a className="link text-ink" href={BENCH}>
          The method, the versions and every table are in the repo
        </a>
        .
      </p>
    </section>
  );
}

function ReplySlip({ reply }: { reply: Reply }) {
  const tool = TOOLS[reply.tool];
  const total = tokens(reply.out) + (reply.then ? tokens(reply.then.out) : 0);
  const mine = reply.tool === "bx";
  return (
    <div>
      <div className={`mb-3 font-bold leading-tight ${mine ? "text-pine" : ""}`}>
        {tool.name} <span className="font-medium text-dim">{tool.version}</span>
      </div>
      <Slip>
        <div className={mine ? "" : "text-[0.74rem]"}>
          <Cmd prompt={reply.cmd.startsWith("browser_") || reply.cmd.startsWith("click {") ? "›" : "$"}>
            {reply.cmd}
          </Cmd>
          <Out lines={reply.out} />
          {reply.then ? (
            <>
              <div className="perf" />
              <Cmd prompt={reply.then.cmd.startsWith("Read ") ? "›" : "$"}>{reply.then.cmd}</Cmd>
              <Out lines={reply.then.out} />
            </>
          ) : null}
        </div>
        <div className="total">
          <span>{reply.then ? "2 calls" : "1 call"}</span>
          <span>{total} tokens</span>
        </div>
      </Slip>
    </div>
  );
}

function Calls() {
  const chip = "inline-block px-2 py-[0.2rem] font-mono text-[0.72rem] leading-snug";
  const row = (tool: Tool, label: string, calls: { verb: string; look?: boolean }[], tok: number) => {
    const mine = tool === "bx";
    return (
      <div key={label} className="grid gap-x-6 gap-y-2 border-b border-rule py-3 sm:grid-cols-[13rem_1fr_auto] sm:items-center">
        <div className={`font-semibold ${mine ? "text-pine" : ""}`}>{label}</div>
        <div className="flex flex-wrap gap-1.5">
          {calls.map((c, i) => (
            <span
              key={i}
              className={`${chip} ${
                c.look
                  ? "border-2 border-dashed border-ink py-[0.075rem]"
                  : mine
                    ? "bg-pine text-white"
                    : "bg-ink text-white"
              }`}
            >
              {c.verb}
            </span>
          ))}
        </div>
        <div className="text-[0.95rem] tabular-nums">
          {calls.length} {calls.length === 1 ? "call" : "calls"}, {n(tok)} tokens
        </div>
      </div>
    );
  };
  return (
    <div>
      <div className="border-t-2 border-ink">
        {TASK_CALLS.slice(0, 1).map((t) => row(t.tool, TOOLS[t.tool].name, t.calls, t.tokens))}
        {row("bx", "bx, batched", [{ verb: "do" }], 177)}
        {TASK_CALLS.slice(1).map((t) => row(t.tool, TOOLS[t.tool].name, t.calls, t.tokens))}
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2 text-[0.95rem]">
        <span className="flex items-center gap-2">
          <span className={`${chip} bg-ink text-white`}>click</span> acts on the page
        </span>
        <span className="flex items-center gap-2">
          <span className={`${chip} border-2 border-dashed border-ink py-[0.075rem]`}>snapshot</span> reads the page
          again
        </span>
      </div>
    </div>
  );
}

export function Delta() {
  return (
    <section className={`${WRAP} pb-20 lg:pb-28`}>
      <div className="grid gap-8 lg:grid-cols-2 lg:gap-20">
        <h2 className={`${H2} max-w-[14ch]`}>Every action replies with what it changed</h2>
        <div className="prose-col max-w-[36rem]">
          <p>
            A click raises one question: what happened. bx answers it in the same reply. It says where the page went,
            how many nodes the DOM gained and lost, what the console logged, which element holds focus, and whether
            a dialog or a tab opened. The agent doesn't spend its next call looking.
          </p>
        </div>
      </div>

      <h3 className="mb-8 mt-14 text-[1.35rem] font-bold leading-tight lg:mt-20">
        The same click on Add task, as four tools reply
      </h3>
      <div className="grid items-start gap-x-6 gap-y-10 md:grid-cols-2 xl:grid-cols-[0.95fr_1fr_1.2fr_1.2fr]">
        {REPLIES.map((r) => (
          <ReplySlip key={r.tool} reply={r} />
        ))}
      </div>

      <h3 className="mb-6 mt-16 max-w-[34ch] text-[1.35rem] font-bold leading-tight lg:mt-24">
        Sign in, add a task, check it is listed: the calls each tool made
      </h3>
      <Calls />

      <h3 className="mb-8 mt-16 max-w-[34ch] text-[1.35rem] font-bold leading-tight lg:mt-24">
        The reply also carries the error, the verdict and the whole batch
      </h3>
      <div className="grid items-start gap-6 lg:grid-cols-3">
        {BX_MORE.map((m) => (
          <Slip key={m.cmd}>
            <Cmd>{m.cmd}</Cmd>
            <Out lines={m.out} />
            {m.exit ? (
              <div className="total">
                <span className="bad">exit {m.exit}</span>
              </div>
            ) : null}
          </Slip>
        ))}
      </div>
    </section>
  );
}
