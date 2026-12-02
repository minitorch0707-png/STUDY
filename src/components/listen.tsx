"use client";

import { hostVoices } from "@/lib/voices";
import { useEffect, useState } from "react";
import { Headphones, Pause, Play, Podcast, SkipBack, SkipForward, X } from "lucide-react";
import { Button, ProgressBar, cn } from "./ui";
import { Margin } from "./margin";
import { useToast } from "./overlay";
import { api } from "@/lib/client";
import { listenTo, pauseListening, play, resumeListening, setSpeed, setVoice, skip, stopListening, subscribeListen, type ListenState } from "@/lib/listen";

/**
 * Listen mode UI: "Listen" buttons on lessons and notes, a two-voice "Audio
 * recap" for topics, and a player bar that stays on screen across pages.
 * Voices: Kokoro-82M (Apache-2.0), running on this computer.
 */
const VOICES = [
  { id: "af_heart", label: "Heart (US)" },
  { id: "af_bella", label: "Bella (US)" },
  { id: "af_nicole", label: "Nicole (US)" },
  { id: "am_fenrir", label: "Fenrir (US)" },
  { id: "am_michael", label: "Michael (US)" },
  { id: "bf_emma", label: "Emma (UK)" },
  { id: "bm_george", label: "George (UK)" },
];
const SPEEDS = [0.85, 1, 1.25, 1.5];

function useListen() {
  const [s, setS] = useState<ListenState | null>(null);
  useEffect(() => subscribeListen(setS), []);
  return s;
}

export function ListenButton({ title, markdown, size = "sm" }: { title: string; markdown: string; size?: "sm" | "md" }) {
  return (
    <Button variant="ghost" size={size} onClick={() => listenTo(title, markdown)} icon={<Headphones className="size-3.5" />} disabled={!markdown.trim()}>
      Listen
    </Button>
  );
}

/** Two hosts talk the topic through (script written by the local AI from the lesson). */
export function RecapButton({ topicId, title, disabled }: { topicId: string; title: string; disabled?: boolean }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  return (
    <Button
      variant="ghost"
      size="sm"
      loading={busy}
      disabled={disabled}
      icon={<Podcast className="size-3.5" />}
      onClick={async () => {
        setBusy(true);
        try {
          const r = await api<{ lines: { host: "A" | "B"; text: string }[] }>(`/api/topics/${topicId}/recap`, { method: "POST" });
          void play(`Audio recap · ${title}`, r.lines.map((l) => ({ text: l.text, voice: hostVoices()[l.host] })));
        } catch (e) {
          toast((e as Error).message, "error");
        } finally {
          setBusy(false);
        }
      }}
    >
      Audio recap
    </Button>
  );
}

export function ListenPlayer() {
  const s = useListen();
  if (!s || !s.title) return null;
  const line = s.lines[s.index];
  const speaking = s.phase === "playing";
  return (
    <div className="fixed inset-x-3 bottom-3 z-40 mx-auto max-w-2xl animate-rise rounded-2xl border border-border bg-surface p-3 shadow-pop sm:inset-x-6 print:hidden" role="region" aria-label="Listen player">
      <div className="flex items-center gap-3">
        <Margin state={s.phase === "loading" || s.phase === "setup" ? "thinking" : speaking ? "writing" : s.phase === "error" ? "interrupted" : "ready"} size={36} />
        <div className="min-w-0 flex-1">
          <div className="truncate text-[13px] font-semibold">{s.title}</div>
          <div className="truncate text-xs text-muted" aria-live="polite">
            {s.phase === "setup"
              ? `Setting up the voice (one-time, 89 MB)… ${Math.round(s.setupProgress * 100)}%`
              : s.phase === "error"
                ? s.error
                : s.phase === "loading"
                  ? "Getting ready…"
                  : line?.text}
          </div>
          {s.note && s.phase !== "error" && (
            <div className="truncate text-[11px] text-primary-text">
              {s.note}
              {s.engine === "system" && s.setupProgress > 0 && s.setupProgress < 1 ? ` (${Math.round(s.setupProgress * 100)}%)` : ""}
            </div>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-0.5">
          <button onClick={() => skip(-1)} className="rounded-lg p-2 text-muted hover:bg-surface-2 hover:text-text" aria-label="Previous sentence">
            <SkipBack className="size-4" />
          </button>
          {speaking ? (
            <button onClick={pauseListening} className="grid size-10 place-items-center rounded-full bg-primary text-on-primary" aria-label="Pause">
              <Pause className="size-4" />
            </button>
          ) : (
            <button onClick={resumeListening} disabled={s.phase !== "paused"} className="grid size-10 place-items-center rounded-full bg-primary text-on-primary disabled:opacity-50" aria-label="Play">
              <Play className="size-4" />
            </button>
          )}
          <button onClick={() => skip(1)} className="rounded-lg p-2 text-muted hover:bg-surface-2 hover:text-text" aria-label="Next sentence">
            <SkipForward className="size-4" />
          </button>
          <button onClick={stopListening} className="rounded-lg p-2 text-muted hover:bg-surface-2 hover:text-text" aria-label="Close player">
            <X className="size-4" />
          </button>
        </div>
      </div>
      <div className="mt-2 flex items-center gap-2">
        <ProgressBar value={s.phase === "setup" ? s.setupProgress : s.lines.length ? (s.index + (speaking ? 0.5 : 0)) / s.lines.length : 0} className="flex-1" label="Listening progress" />
        <button
          onClick={() => setSpeed(SPEEDS[(SPEEDS.indexOf(s.speed) + 1) % SPEEDS.length] ?? 1)}
          className={cn("rounded-md px-1.5 py-0.5 text-[11px] font-semibold tabular-nums", "bg-surface-2 text-text-2 hover:bg-surface-3")}
          aria-label={`Speed ${s.speed}×, change`}
        >
          {s.speed}×
        </button>
        <select value={s.voice} onChange={(e) => setVoice(e.target.value)} className="rounded-md bg-surface-2 px-1.5 py-0.5 text-[11px] text-text-2" aria-label="Voice">
          {VOICES.map((v) => (
            <option key={v.id} value={v.id}>
              {v.label}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}
