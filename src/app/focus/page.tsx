"use client";

import { useEffect, useRef, useState } from "react";
import { Pause, Play, RotateCcw } from "lucide-react";
import { Button, Card, Input, PageHeader, cn } from "@/components/ui";
import { Margin } from "@/components/margin";
import { burst } from "@/components/celebrate";
import { useToast } from "@/components/overlay";
import { api } from "@/lib/client";
import { playSound } from "@/lib/sounds";

/**
 * Focus with Margin: name one task, start the timer, Margin studies with you.
 * A finished session earns XP; stopping early or skipping a break never takes
 * anything away. Optional chime at the end (respects the sound setting).
 */
const PRESETS = [
  { focus: 25, rest: 5, label: "25 / 5" },
  { focus: 45, rest: 10, label: "45 / 10" },
  { focus: 15, rest: 3, label: "15 / 3" },
];
const fmt = (s: number) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;

export default function FocusPage() {
  const toast = useToast();
  const [task, setTask] = useState("");
  const [preset, setPreset] = useState(0);
  const [phase, setPhase] = useState<"ready" | "focus" | "rest" | "done">("ready");
  const [running, setRunning] = useState(false);
  const [left, setLeft] = useState(PRESETS[0].focus * 60);
  const [sessions, setSessions] = useState(0);
  const endAt = useRef(0);
  const sessionId = useRef("");
  const total = (phase === "rest" ? PRESETS[preset].rest : PRESETS[preset].focus) * 60;

  async function finishFocus() {
    playSound("celebrate");
    burst({ x: 0.5, y: 0.35 }, 0.8);
    setSessions((n) => n + 1);
    try {
      const r = await api<{ xp: number }>("/api/focus", { method: "POST", json: { id: sessionId.current, minutes: PRESETS[preset].focus } });
      if (r.xp) toast(`+${r.xp} XP · nice focus session`);
    } catch {}
    setPhase("rest");
    setLeft(PRESETS[preset].rest * 60);
  }
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => {
      const s = Math.max(0, Math.round((endAt.current - Date.now()) / 1000));
      setLeft(s);
      if (s === 0) {
        setRunning(false);
        if (phase === "focus") void finishFocus();
        else {
          playSound("tap");
          setPhase("done");
        }
      }
    }, 250);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running, phase]);

  function start() {
    if (phase === "ready" || phase === "done") {
      sessionId.current = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `f-${Date.now()}`;
      setPhase("focus");
      endAt.current = Date.now() + PRESETS[preset].focus * 60 * 1000;
    } else endAt.current = Date.now() + left * 1000;
    setRunning(true);
  }
  function reset() {
    setRunning(false);
    setPhase("ready");
    setLeft(PRESETS[preset].focus * 60);
  }
  const pct = 1 - left / total;
  const R = 92;
  const C = 2 * Math.PI * R;

  return (
    <div className="animate-rise mx-auto max-w-2xl">
      <PageHeader eyebrow="Plan" title="Focus with Margin" subtitle="Pick one thing to work on. Margin keeps you company and keeps time." />
      <Card className="focus-card flex flex-col items-center p-8 text-center">
        {phase === "ready" ? (
          <Input value={task} onChange={(e) => setTask(e.target.value)} placeholder="What will you work on? e.g. Mens rea flashcards" className="max-w-md text-center" aria-label="Task" maxLength={80} />
        ) : (
          <div className="text-lg font-semibold">{task || "Focus session"}</div>
        )}
        <div className="relative mt-6 size-56">
          <svg viewBox="0 0 200 200" className="size-full -rotate-90" aria-hidden>
            <circle cx="100" cy="100" r={R} fill="none" stroke="var(--surface-3)" strokeWidth="8" />
            <circle cx="100" cy="100" r={R} fill="none" stroke={phase === "rest" ? "var(--success)" : "var(--primary)"} strokeWidth="8" strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C * (1 - pct)} style={{ transition: "stroke-dashoffset 0.3s linear" }} />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <Margin state={phase === "rest" ? "sleepy" : running ? "writing" : phase === "done" ? "streak" : "ready"} size={64} />
            <div className="font-display mt-1 text-4xl tabular-nums" role="timer" aria-live="off">
              {fmt(left)}
            </div>
            <div className="text-xs uppercase tracking-widest text-muted">{phase === "rest" ? "Break" : phase === "done" ? "Done" : "Focus"}</div>
          </div>
        </div>
        <div className="mt-6 flex gap-2">
          {running ? (
            <Button onClick={() => setRunning(false)} icon={<Pause className="size-4" />}>
              Pause
            </Button>
          ) : (
            <Button onClick={start} icon={<Play className="size-4" />}>
              {phase === "ready" ? "Start" : phase === "done" ? "Another round" : phase === "rest" && left === PRESETS[preset].rest * 60 ? "Start break" : "Resume"}
            </Button>
          )}
          {phase === "rest" && !running && (
            <Button variant="secondary" onClick={() => setPhase("done")}>
              Skip break
            </Button>
          )}
          <Button variant="ghost" onClick={reset} icon={<RotateCcw className="size-4" />}>
            Reset
          </Button>
        </div>
        {phase === "ready" && (
          <div className="mt-5 flex gap-1.5" role="radiogroup" aria-label="Timer length">
            {PRESETS.map((p, i) => (
              <button
                key={p.label}
                role="radio"
                aria-checked={preset === i}
                onClick={() => {
                  setPreset(i);
                  setLeft(p.focus * 60);
                }}
                className={cn("rounded-full border px-3 py-1 text-sm", preset === i ? "border-primary bg-primary-soft text-primary-text" : "border-border text-muted hover:bg-surface-2")}
              >
                {p.label} min
              </button>
            ))}
          </div>
        )}
        <p className="mt-5 text-xs text-muted">
          {sessions > 0 ? `${sessions} session${sessions === 1 ? "" : "s"} today. ` : ""}A finished session earns 1 XP per minute. Stopping early never costs you anything.
        </p>
      </Card>
    </div>
  );
}
