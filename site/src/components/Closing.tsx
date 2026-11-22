import type { ReactNode } from "react";
import { AUDIT_1, AUDIT_2, BENCH, FIXTURE, INSTALL, REPO, SKILL } from "../links";
import { CopyButton } from "./CopyButton";

const H2 = "display text-[clamp(2.05rem,4.3vw,3.5rem)]";
const WRAP = "mx-auto max-w-[1240px] px-5 sm:px-8";

const LIMITS: { h: string; p: ReactNode }[] = [
  {
    h: "It is not your daily browser",
    p: "bx drives a Chrome profile of its own, so you sign in once per profile. Attaching to the Chrome you already have open is planned, not built.",
  },
  {
    h: "A capped read is a cut read",
    p: (
      <>
        <code>bx text</code> stops at 8,000 characters and cannot continue. It returned 7% of a long Wikipedia
        article. To read whole documents, use a tool that returns them whole.
      </>
    ),
  },
  {
    h: "One viewport",
    p: "1280 by 800. No phone widths, touch or device emulation yet.",
  },
  {
    h: "Native dialogs are dismissed",
    p: (
      <>
        A <code>confirm()</code> is cancelled, and the click that raised it still prints a check mark.
      </>
    ),
  },
  {
    h: "Console and network are not scoped to the page",
    p: "They hold the newest 30 entries across navigations, so an error from the previous page can show up in this one's list.",
  },
  {
    h: "A 404 gets a check mark",
    p: (
      <>
        <code>bx open</code> reports that the page loaded, not that the server was happy about it.
      </>
    ),
  },
  {
    h: "No upload, hover or request mocking",
    p: "The verbs every rival has and bx does not.",
  },
  {
    h: "A flat list, not a tree",
    p: "The element list is interactive elements only. When the question is what contains what, an accessibility tree is the better read.",
  },
  {
    h: "Blind on an opaque canvas",
    p: "bx reads state the app exposes. On a canvas that exposes none, a vision model sees pixels and bx sees nothing.",
  },
];

export function Limits() {
  return (
    <section id="limits" className={`${WRAP} pb-20 lg:pb-28`}>
      <div className="grid gap-8 lg:grid-cols-2 lg:gap-20">
        <h2 className={`${H2} max-w-[12ch]`}>What bx gets wrong today</h2>
        <div className="prose-col max-w-[36rem]">
          <p>
            Twice now, a crew of research agents has been pointed at bx and told to find what is wrong with it. Both
            reports are in the repo,{" "}
            <a className="link" href={AUDIT_1}>
              the first
            </a>{" "}
            and{" "}
            <a className="link" href={AUDIT_2}>
              the second
            </a>
            , including the twelve places where its short answers are wrong or blind. These are the ones you would
            meet first.
          </p>
        </div>
      </div>
      <div className="mt-12 grid gap-x-12 gap-y-9 border-t-2 border-ink pt-10 sm:grid-cols-2 lg:mt-16 lg:grid-cols-3">
        {LIMITS.map((l) => (
          <div key={l.h} className="note">
            <h3 className="text-[1.15rem] font-bold leading-tight">
              <span className="bad">✗</span> {l.h}
            </h3>
            <p className="mt-2">{l.p}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

export function Install() {
  return (
    <section id="install" className="on-pine bg-pine text-white">
      <div className={`${WRAP} py-20 lg:py-28`}>
        <div className="grid gap-10 lg:grid-cols-2 lg:gap-20">
          <div>
            <h2 className={`${H2} max-w-[12ch]`}>Two lines, then ask in English</h2>
            <div className="mt-10 flex flex-col bg-white text-black sm:flex-row">
              <code className="flex-1 px-4 py-4 text-[0.95rem] leading-relaxed">
                <span className="text-dim">$ </span>bun add -g bx-browser
                <br />
                <span className="text-dim">$ </span>bx install-skill
              </code>
              <CopyButton
                text={INSTALL}
                className="bg-black px-6 py-3 text-[0.95rem] font-semibold text-white hover:bg-pine-deep"
              />
            </div>
          </div>
          <div className="prose-col note max-w-[36rem] lg:pt-2">
            <p>
              It needs Bun, Node 22.18 or newer, and Google Chrome. The second line copies{" "}
              <a className="link" href={SKILL}>
                one Markdown file
              </a>{" "}
              into <code>~/.claude/skills/bx</code>. After that, tell Claude Code to use bx to verify your changes
              and it picks the verbs itself.
            </p>
            <p>
              Any other agent that can run a shell command can drive it too: <code>bx help</code> prints every
              verb.
            </p>
            <p>
              bx is built and used every day on Windows and WSL. macOS and Linux run the same code and have seen far
              less of it, so{" "}
              <a className="link" href={`${REPO}/issues`}>
                open an issue
              </a>{" "}
              when something breaks.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}

export function Footer() {
  return (
    <footer className={`${WRAP} py-14`}>
      <div className="flex flex-col gap-8 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="wordmark text-[3.2rem] text-pine">bx</div>
          <p className="mt-4 max-w-[34rem] text-[0.98rem] text-dim">
            Every transcript on this page is captured output. The{" "}
            <a className="link text-ink" href={FIXTURE}>
              test app
            </a>
            , the{" "}
            <a className="link text-ink" href={BENCH}>
              bench data
            </a>{" "}
            and both audits are in the repo.
          </p>
        </div>
        <div className="flex gap-7 font-semibold">
          <a className="link" href={REPO}>
            GitHub
          </a>
          <a className="link" href={SKILL}>
            The skill
          </a>
          <a className="link" href={`${REPO}/blob/main/LICENSE`}>
            MIT
          </a>
        </div>
      </div>
    </footer>
  );
}
