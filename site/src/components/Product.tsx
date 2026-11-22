import type { ReactNode } from "react";
import { FLOW_RUN, FLOW_SOURCE } from "../data/replies";
import { Cmd, Out, Slip } from "./Slip";

const H2 = "display text-[clamp(2.05rem,4.3vw,3.5rem)]";
const WRAP = "mx-auto max-w-[1240px] px-5 sm:px-8";

/** Minimal highlighting for the one flow file on the page. */
function FlowCode() {
  const parts = FLOW_SOURCE.split(/("(?:[^"\\]|\\.)*"|\b(?:import|from|export|default|async|await)\b)/g);
  return (
    <pre className="code">
      {parts.map((p, i) =>
        p.startsWith('"') ? (
          <span key={i} className="s">
            {p}
          </span>
        ) : /^(import|from|export|default|async|await)$/.test(p) ? (
          <span key={i} className="k">
            {p}
          </span>
        ) : (
          p
        ),
      )}
    </pre>
  );
}

export function Replay() {
  return (
    <section className={`${WRAP} pb-20 lg:pb-28`}>
      <div className="grid gap-10 lg:grid-cols-2 lg:gap-20">
        <div>
          <h2 className={`${H2} max-w-[13ch]`}>A path that worked never needs a model again</h2>
          <div className="prose-col mt-8 max-w-[36rem]">
            <p>
              A flow is a TypeScript file whose steps are the same verbs. Write one by hand, or have{" "}
              <code>bx agent --save</code> draft it from the actions a run took and the assertions that passed. tsc
              checks it and git versions it.
            </p>
            <p>
              Replaying it costs no model tokens. It prints a line per step and exits 1 with the last console errors
              when a step fails, so the same file is a regression test for CI or a pre-push hook.
            </p>
          </div>
        </div>
        <div className="min-w-0">
          <FlowCode />
          <Slip className="relative z-10 -mt-3 ml-auto w-[min(100%,30rem)] lg:-mr-5">
            <Cmd>{FLOW_RUN.cmd}</Cmd>
            <Out lines={FLOW_RUN.out} />
          </Slip>
        </div>
      </div>
    </section>
  );
}

const NODES: { name: string; body: string; wire?: string }[] = [
  { name: "Your agent", body: "Runs a shell command.", wire: 'bx click "Save"' },
  {
    name: "bx",
    body: "Posts the command line to the daemon and prints the answer.",
    wire: "HTTP on 127.0.0.1",
  },
  {
    name: "Daemon",
    body: "One per profile. Holds the browser, the action log and the console and network buffers. Puts a deadline on every command.",
    wire: "CDP",
  },
  {
    name: "Chrome",
    body: "Your installed Chrome, sandboxed, on a profile of its own. The distiller runs inside the page and stops at the budget.",
  },
];

const NOTES: { h: string; p: ReactNode }[] = [
  {
    h: "A number names the element",
    p: (
      <>
        Refs in the element list are identities, not positions. <code>[3]</code> is the same button ten scans later
        and goes stale only when the element leaves the page.
      </>
    ),
  },
  {
    h: "Text targets are ranked",
    p: (
      <>
        <code>bx click "Save"</code> tries the exact accessible name, then exact text, then a prefix, then a
        substring, among visible elements only. A tie is an <code>ambiguous</code> error that lists the candidates.
        It never guesses.
      </>
    ),
  },
  {
    h: "Clicks are trusted input",
    p: (
      <>
        Actions go through Chrome's own input pipeline, so <code>isTrusted</code> is true and React handlers and
        client-side routers behave as they do for a person.
      </>
    ),
  },
  {
    h: "Settling is measured, not slept",
    p: (
      <>
        After an action bx waits for the DOM and that action's own requests to go quiet, capped at one second. A
        plain click returns in about 140 ms.
      </>
    ),
  },
  {
    h: "Nothing hangs",
    p: (
      <>
        A page stuck in a loop answers <code>deadline … during &lt;step&gt;</code> instead of blocking, and a crashed
        browser is relaunched on the next command.
      </>
    ),
  },
  {
    h: "Commands chain",
    p: (
      <>
        <code>--then els</code> appends a look to an action, <code>--until "Saved"</code> waits for the outcome,{" "}
        <code>bx do</code> runs a list. In four weeks of real use, agents put 2.8 bx commands in each shell call.
      </>
    ),
  },
  {
    h: "A skill, not a server",
    p: (
      <>
        Claude Code learns bx from one Markdown file that loads when a browser task comes up. Until then about 130
        tokens sit in context. The tool schemas of the two MCP servers measured here are 3,900 and 6,200 where a
        harness loads them up front.
      </>
    ),
  },
  {
    h: "Signed in once",
    p: (
      <>
        Profiles live under <code>~/.bx</code> and persist. Sign in by hand the first time and every later run
        starts signed in. <code>--headless</code> runs the same thing in CI.
      </>
    ),
  },
];

export function How() {
  return (
    <section id="how" className="on-pine bg-pine text-white">
      <div className={`${WRAP} py-20 lg:py-28`}>
        <h2 className={`${H2} max-w-[18ch]`}>One daemon, your own Chrome, and a distiller inside the page</h2>

        <ol className="mt-14 grid lg:mt-20 lg:grid-cols-4">
          {NODES.map((node) => (
            <li key={node.name}>
              <div className="flex items-center">
                <div className="wordmark shrink-0 border-[3px] border-white px-4 py-3 text-[1.35rem]">{node.name}</div>
                {node.wire ? (
                  <div className="relative hidden h-[3px] flex-1 bg-white lg:block">
                    <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 whitespace-nowrap bg-white px-2 py-0.5 font-mono text-[0.72rem] font-medium text-pine-deep">
                      {node.wire}
                    </span>
                  </div>
                ) : null}
              </div>
              <p className="mt-4 max-w-[19rem] text-[1rem] leading-snug lg:pr-8">{node.body}</p>
              {node.wire ? (
                <div className="ml-6 flex items-center gap-4 py-3 lg:hidden">
                  <div className="h-12 w-[3px] bg-white" />
                  <span className="bg-white px-2 py-0.5 font-mono text-[0.72rem] font-medium text-pine-deep">
                    {node.wire}
                  </span>
                </div>
              ) : null}
            </li>
          ))}
        </ol>

        <div className="mt-16 grid gap-x-12 gap-y-10 sm:grid-cols-2 lg:mt-24 lg:grid-cols-4">
          {NOTES.map((note) => (
            <div key={note.h} className="note">
              <h3 className="text-[1.15rem] font-bold leading-tight">{note.h}</h3>
              <p className="mt-2 text-[1rem] leading-normal">{note.p}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

const MORE: { h: string; p: ReactNode }[] = [
  {
    h: "Record a walkthrough without restarting anything",
    p: (
      <>
        <code>bx record start --follow</code> streams the tab's frames out of Chrome in about 150 ms.{" "}
        <code>bx record stop</code> leaves a folder with the video, a timestamped transcript of what was clicked,
        and a report of keyframes and contact sheets written for a model to read.
      </>
    ),
  },
  {
    h: "Keep the last minute, in case",
    p: (
      <>
        <code>bx record start --ring 60</code> holds the newest 60 seconds in memory and writes nothing. When
        something odd happens, <code>bx record save --last 30</code> packages it while capture goes on.
      </>
    ),
  },
  {
    h: "Win a real-time game",
    p: (
      <>
        A read, decide, press loop takes seconds per move and a game runs at 60 frames a second.{" "}
        <code>bx drive</code> installs a controller the agent wrote inside the page and polls a win condition, with
        no model in the loop while it plays. An agent beat a canvas game this way for 16 cents. <code>mouse</code>,{" "}
        <code>drag</code>, <code>key</code> and <code>wheel</code> cover everything else a canvas needs.
      </>
    ),
  },
  {
    h: "Read the console and the network",
    p: (
      <>
        <code>bx console</code> prints errors and warnings, <code>bx net --failed</code> the requests that failed,
        and <code>bx net body</code> a response.
      </>
    ),
  },
  {
    h: "Look, when the question is visual",
    p: (
      <>
        <code>bx snap</code> writes a screenshot and prints its path. Pixels are one command away. They are just not
        the default.
      </>
    ),
  },
  {
    h: "Hand an errand to a cheaper model",
    p: (
      <>
        <code>bx agent</code> runs a separate Claude session that drives the same verbs on Haiku, moves up to Sonnet
        when Haiku fails, and returns a short verdict with its evidence. <code>--budget</code> caps what it can
        spend. It is the newest and least proven part of bx.
      </>
    ),
  },
];

export function More() {
  return (
    <section className={`${WRAP} py-20 lg:py-28`}>
      <h2 className={`${H2} max-w-[16ch]`}>It also records, rewinds and plays</h2>
      <div className="mt-12 grid gap-x-12 gap-y-10 sm:grid-cols-2 lg:mt-16 lg:grid-cols-3">
        {MORE.map((m) => (
          <div key={m.h} className="note">
            <h3 className="text-[1.2rem] font-bold leading-tight">{m.h}</h3>
            <p className="mt-2 max-w-[34rem]">{m.p}</p>
          </div>
        ))}
      </div>
    </section>
  );
}
