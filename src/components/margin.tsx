"use client";

import { useEffect, useState } from "react";
import cn from "clsx";

/**
 * Margin: a folded graph-paper bookmark with dot eyes and a cobalt corner.
 * Its state always mirrors a real app event, and every state is also given as
 * text, so Margin is decoration on top of an accessible status line.
 *
 *  ready        still, with an occasional blink
 *  thinking     reading the sources, before the first word arrives
 *  writing      leans forward with a pencil while the tutor writes
 *  saved        happy eyes and a check, only after the app confirmed a save
 *  interrupted  still, next to a short status message and a retry button
 *  confused / sleepy / streak  for missing sources, idle time and streak milestones
 */
export type MarginState = "ready" | "thinking" | "writing" | "saved" | "interrupted" | "confused" | "sleepy" | "streak";

const PREF = "ll-margin";
const EVENT = "ll-margin-pref";

/** Whether the student has hidden Margin (Settings or the hide button). */
export function useMarginVisible() {
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    const read = () => {
      try {
        setVisible(localStorage.getItem(PREF) !== "off");
      } catch {}
    };
    read();
    window.addEventListener(EVENT, read);
    window.addEventListener("storage", read);
    return () => {
      window.removeEventListener(EVENT, read);
      window.removeEventListener("storage", read);
    };
  }, []);
  const set = (v: boolean) => {
    try {
      localStorage.setItem(PREF, v ? "on" : "off");
    } catch {}
    setVisible(v);
    window.dispatchEvent(new Event(EVENT));
  };
  return [visible, set] as const;
}

const INK = "var(--margin-ink)";
const ACC = "var(--primary)";
const line = { stroke: INK, strokeWidth: 3, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
const accLine = { ...line, stroke: ACC };
const dots = (y2 = 46) => (
  <>
    <circle cx="40" cy="46" r="2.5" fill={INK} />
    <circle cx="57" cy={y2} r="2.5" fill={INK} />
  </>
);

/** Face and badge for each pose (from the design kit in design/assets/margin). */
const POSES: Record<MarginState, { eyes: React.ReactNode; mouth: string; badge?: React.ReactNode }> = {
  ready: { eyes: dots(), mouth: "M44 54q5 5 10 0" },
  thinking: {
    eyes: dots(),
    mouth: "M45 55h8",
    badge: (
      <>
        <circle className="margin__dot1" cx="81" cy="15" r="2" fill={ACC} />
        <circle className="margin__dot2" cx="87" cy="9" r="3" fill={ACC} />
      </>
    ),
  },
  writing: { eyes: <path d="M37 46h5m12 0h5" {...line} />, mouth: "M45 54q4 3 8 0", badge: <path className="margin__pencil" d="m71 63 14-15 4 4-14 15-6 2z" {...accLine} /> },
  saved: { eyes: <path d="m36 46 4 3 5-5m8 2 4 3 5-5" {...line} />, mouth: "M43 54q6 9 12 0", badge: <path d="m77 37 4 4 8-9" {...line} stroke="var(--success)" strokeWidth={3.5} /> },
  interrupted: { eyes: dots(), mouth: "M44 57q5-6 10 0", badge: <path d="M83 20v8m0 5v1" {...line} stroke="var(--warning)" /> },
  confused: { eyes: dots(43), mouth: "M44 56q4-4 9-1", badge: <path d="M78 30q0-6 5-6t5 5q0 3-4 5v3m0 5v1" {...accLine} /> },
  sleepy: { eyes: <path d="M36 46q4 3 8 0m9 0q4 3 8 0" {...line} />, mouth: "M46 56q3-3 6 0q-3 3-6 0", badge: <path d="M77 18h9l-9 8h9" {...accLine} /> },
  streak: { eyes: dots(), mouth: "M43 53q6 11 12 0", badge: <path d="M77 31q-3-10 5-17 0 6 3 8 5-3 3-9 10 12 1 19-6 4-12-1z" {...line} stroke="#E8590C" fill="#FFB347" /> },
};

export function Margin({ state, size = 40, className }: { state: MarginState; size?: number; className?: string }) {
  const pose = POSES[state];
  return (
    <svg viewBox="0 0 96 96" width={size} height={size} className={cn("margin shrink-0 overflow-visible", `margin--${state}`, className)} data-state={state} aria-hidden fill="none">
      <g className="margin__body">
        <path d="M23 12h38l14 15v56l-26-10-26 10Z" fill="var(--margin-paper)" stroke={INK} strokeWidth="3" strokeLinejoin="round" />
        <path d="M27 31h44m-44 9h44m-44 17h44M34 18v56m11-56v53m11-53v54m10-42v46" stroke="var(--margin-grid)" strokeWidth="0.8" strokeLinecap="round" />
        <path className="margin__corner" d="M61 12v15h14Z" fill={ACC} stroke={INK} strokeWidth="2" strokeLinejoin="round" />
        <g className="margin__eyes">{pose.eyes}</g>
        <path d={pose.mouth} {...line} />
        <g className="margin__shades">
          <path d="M31 41h34" stroke="#0b1022" strokeWidth="2.4" strokeLinecap="round" />
          <rect x="32" y="41" width="15" height="9" rx="4" fill="#0b1022" />
          <rect x="50" y="41" width="15" height="9" rx="4" fill="#0b1022" />
          <path d="M35 43.5l4-0.5M53 43.5l4-0.5" stroke="#7c93ff" strokeWidth="1.6" strokeLinecap="round" />
        </g>
      </g>
      {pose.badge && (
        <g key={state} className="margin__badge">
          {pose.badge}
        </g>
      )}
    </svg>
  );
}

const TEXT: Record<MarginState, string> = {
  ready: "Ready",
  thinking: "Reading your slides…",
  writing: "Writing…",
  saved: "Saved",
  interrupted: "Interrupted",
  confused: "Needs a source",
  sleepy: "Resting",
  streak: "On a roll",
};

/**
 * Margin with its status line. The text is the real status (announced to
 * screen readers); Margin can be hidden without losing any information.
 */
export function MarginStatus({ state, message, action, className }: { state: MarginState; message?: string; action?: React.ReactNode; className?: string }) {
  const [visible, setVisible] = useMarginVisible();
  return (
    <div className={cn("group flex items-center gap-3", className)}>
      {visible && <Margin state={state} size={30} />}
      <div className="min-w-0 text-[13px]" role="status" aria-live="polite">
        <span className={cn("font-semibold", state === "interrupted" || state === "confused" ? "text-warning" : state === "saved" || state === "streak" ? "text-success" : "text-text")}>{TEXT[state]}</span>
        {message && <span className="text-muted"> · {message}</span>}
      </div>
      {action}
      {visible && (
        <button onClick={() => setVisible(false)} className="ml-auto rounded-md px-1.5 py-0.5 text-[11px] text-muted opacity-0 transition-opacity hover:text-text focus:opacity-100 group-hover:opacity-100">
          Hide Margin
        </button>
      )}
    </div>
  );
}

/** Hold "saved" for a moment after a confirmed save, then return to ready. */
export function useSavedFlash(ms = 2600) {
  const [at, setAt] = useState(0);
  useEffect(() => {
    if (!at) return;
    const t = setTimeout(() => setAt(0), ms);
    return () => clearTimeout(t);
  }, [at, ms]);
  return [Boolean(at), () => setAt(Date.now())] as const;
}
