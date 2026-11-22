import { useState } from "react";
import type { CSSProperties } from "react";
import { PINS, SESSION, SESSION_TOKENS } from "../data/session";
import { INSTALL, REPO } from "../links";
import { CopyButton } from "./CopyButton";
import { Cmd, Out, Slip } from "./Slip";

// The session prints once on load: a command, then its reply and the page it
// left behind. Pure CSS (animation-delay from --t), so it also runs without JS.
const START = 600;
const STEP = 950;
const LAG = 280;

// The screenshots are 1280×800 viewports. The frame shows a crop of that.
const CROP = { x: 240, w: 800, h: 330 };

const at = (ms: number) => ({ "--t": ms }) as CSSProperties;

function Browser() {
  const shots = [1, 2, 3, 4, 5, 6];
  return (
    <div className="bg-[#d9dfdb] p-2 shadow-[0_18px_30px_rgb(0_0_0/0.22)]">
      <div className="mb-2 truncate rounded-full bg-white px-3 py-1 font-mono text-[0.7rem] text-dim">
        127.0.0.1:54166/fixture/
      </div>
      <div className="relative overflow-hidden bg-white" style={{ aspectRatio: `${CROP.w} / ${CROP.h}` }}>
        {shots.map((n) => {
          const first = SESSION.findIndex((c) => c.shot === n);
          return (
            <img
              key={n}
              src={`/shots/step-${n}.png`}
              alt=""
              width={1024}
              height={640}
              className="shot absolute top-0 max-w-none"
              style={{
                width: `${(1280 / CROP.w) * 100}%`,
                left: `${(-CROP.x / CROP.w) * 100}%`,
                zIndex: n,
                ...at(START + first * STEP + LAG),
              }}
              data-t=""
            />
          );
        })}
        {PINS.map((p) => (
          <span
            key={p.ref}
            className="absolute bg-leaf px-1 font-mono text-[0.62rem] font-semibold leading-[1.5] text-white sm:text-[0.72rem]"
            style={{
              left: `${((p.x - CROP.x) / CROP.w) * 100}%`,
              top: `${(p.y / CROP.h) * 100}%`,
              transform: "translate(calc(-100% - 5px), 12%)",
              zIndex: 3,
              ...at(START + LAG),
            }}
            data-t=""
          >
            [{p.ref}]
          </span>
        ))}
      </div>
    </div>
  );
}

function Demo() {
  const [run, setRun] = useState(0);
  return (
    <div key={run} className="print">
      <Browser />
      <div className="relative z-10 -mt-8 ml-auto w-[min(100%,27.5rem)] lg:-mr-5">
        <Slip>
        {SESSION.map((call, i) => (
          <div key={i}>
            <Cmd t={START + i * STEP}>{call.cmd}</Cmd>
            <Out lines={call.out} t={START + i * STEP + LAG} />
          </div>
        ))}
        <div className="total" data-t="" style={at(START + SESSION.length * STEP)}>
          <span>{SESSION.length} calls</span>
          <span>{SESSION_TOKENS} tokens read</span>
        </div>
        </Slip>
        <button
          type="button"
          onClick={() => setRun((n) => n + 1)}
          className="mt-4 block text-[0.95rem] font-semibold underline decoration-2 underline-offset-4 hover:decoration-[3px]"
        >
          Replay
        </button>
      </div>
    </div>
  );
}

export function Hero() {
  return (
    <header className="on-pine bg-pine text-white">
      <div className="mx-auto max-w-[1240px] px-5 sm:px-8">
        <nav className="flex items-center justify-between py-6">
          <a href="/" className="wordmark text-[2.1rem]" aria-label="bx">
            bx
          </a>
          <div className="flex items-center gap-7 text-[0.98rem] font-semibold">
            <a className="hidden hover:underline sm:inline" href="#numbers">
              Numbers
            </a>
            <a className="hidden hover:underline sm:inline" href="#how">
              How it works
            </a>
            <a className="hidden hover:underline sm:inline" href="#limits">
              Limits
            </a>
            <a className="hover:underline" href={REPO}>
              GitHub
            </a>
          </div>
        </nav>

        <div className="grid items-start gap-14 pb-24 pt-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,33rem)] lg:gap-20 lg:pb-28 lg:pt-8">
          <div>
            <h1 className="display text-[clamp(2.6rem,5.6vw,4.6rem)]">
              The browser tool that answers in lines, not pages
            </h1>
            <p className="lede mt-7 max-w-[35rem]">
              bx is a command line over real Chrome, built for Claude Code and any agent that can run a shell
              command. Every read is capped where it is produced and every action replies with what it changed, so
              your agent stops re-reading the page to learn whether a click worked.
            </p>
            <div className="mt-8 flex max-w-[35rem] flex-col bg-white text-black sm:flex-row">
              <code className="flex-1 px-4 py-3.5 text-[0.9rem] leading-snug">
                <span className="text-dim">$ </span>
                {INSTALL}
              </code>
              <CopyButton
                text={INSTALL}
                className="bg-black px-6 py-3 text-[0.95rem] font-semibold text-white hover:bg-pine-deep"
              />
            </div>
          </div>
          <Demo />
        </div>
      </div>
    </header>
  );
}
