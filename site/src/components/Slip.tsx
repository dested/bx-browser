import type { CSSProperties, ReactNode } from "react";

/** Colours the glyphs bx itself prints. Everything else stays black ink. */
function ink(text: string): ReactNode {
  const head = text.trimStart().charAt(0);
  const lead = text.slice(0, text.length - text.trimStart().length);
  const rest = text.trimStart().slice(1);
  if (head === "✓") return <>{lead}<span className="ok">✓</span>{rest}</>;
  if (head === "✗") return <>{lead}<span className="bad">✗</span>{rest}</>;
  if (head === "⚠") return <>{lead}<span className="warn">⚠︎</span>{rest}</>;
  if (head === "→" || head === "▸" || head === "•") return <>{lead}<span className="faint">{head}</span>{rest}</>;
  if (text.startsWith("PASS")) return <><span className="ok font-semibold">PASS</span>{text.slice(4)}</>;
  if (text.startsWith("FAIL")) return <><span className="bad font-semibold">FAIL</span>{text.slice(4)}</>;
  return text;
}

export function Cmd({ children, t, prompt = "$" }: { children: string; t?: number; prompt?: string }) {
  return (
    <div className="ln cmd" data-t={t} style={t === undefined ? undefined : ({ "--t": t } as CSSProperties)}>
      <span className="faint">{prompt} </span>
      {children}
    </div>
  );
}

export function Out({ lines, t }: { lines: string[]; t?: number }) {
  return (
    <div data-t={t} style={t === undefined ? undefined : ({ "--t": t } as CSSProperties)}>
      {lines.map((line, i) => (
        <div className="ln" key={i}>
          {ink(line)}
        </div>
      ))}
    </div>
  );
}

export function Slip({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div className={`slip-wrap ${className}`}>
      <div className="slip">{children}</div>
    </div>
  );
}
