"use client";

import { speakableSentences } from "@/lib/speech-text";

/**
 * Listen mode player (browser side). Lives at module level, so audio keeps
 * playing while the student moves between screens. Each sentence is spoken by
 * the app on this computer; the next two are prepared while one plays.
 */

export interface Line {
  text: string;
  voice: string;
}
export interface ListenState {
  title: string | null;
  lines: Line[];
  index: number;
  phase: "idle" | "setup" | "loading" | "playing" | "paused" | "error";
  setupProgress: number;
  speed: number;
  voice: string;
  error: string | null;
}

const VOICE_KEY = "ll-voice";
const SPEED_KEY = "ll-speed";
const pref = (k: string, d: string) => {
  try {
    return localStorage.getItem(k) ?? d;
  } catch {
    return d;
  }
};

let state: ListenState = { title: null, lines: [], index: 0, phase: "idle", setupProgress: 0, speed: 1, voice: "af_heart", error: null };
const listeners = new Set<(s: ListenState) => void>();
const set = (p: Partial<ListenState>) => {
  state = { ...state, ...p };
  listeners.forEach((l) => l(state));
};
export function subscribeListen(fn: (s: ListenState) => void) {
  if (typeof window !== "undefined" && state.phase === "idle" && !state.title) state = { ...state, voice: pref(VOICE_KEY, "af_heart"), speed: Number(pref(SPEED_KEY, "1")) || 1 };
  listeners.add(fn);
  fn(state);
  return () => void listeners.delete(fn);
}

let audio: HTMLAudioElement | null = null;
let session = 0; // bumps on every new play/stop so stale fetches are ignored
const clips = new Map<number, Promise<string>>(); // index -> object URL

function clip(i: number): Promise<string> {
  const line = state.lines[i];
  if (!clips.has(i)) {
    const voice = line.voice || state.voice;
    clips.set(
      i,
      fetch("/api/tts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: line.text, voice }) }).then(async (r) => {
        if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? "The voice couldn't speak this.");
        return URL.createObjectURL(await r.blob());
      }),
    );
  }
  return clips.get(i)!;
}
function clearClips() {
  for (const p of clips.values()) p.then((u) => URL.revokeObjectURL(u)).catch(() => {});
  clips.clear();
}

/** Make sure the voice model is installed (one-time download), showing progress. */
async function ensureModel(my: number) {
  const st = await fetch("/api/tts/model").then((r) => r.json());
  if (st.installed) return true;
  set({ phase: "setup", setupProgress: 0 });
  await fetch("/api/tts/model", { method: "POST" });
  for (;;) {
    if (my !== session) return false;
    const s = await fetch("/api/tts/model").then((r) => r.json());
    if (s.installed) return true;
    if (s.phase === "error") throw new Error(s.error ?? "The voice couldn't be set up.");
    set({ setupProgress: s.progress ?? 0 });
    await new Promise((r) => setTimeout(r, 800));
  }
}

async function playFrom(i: number, my: number) {
  if (my !== session) return;
  if (i >= state.lines.length) {
    set({ phase: "idle", index: 0 });
    return;
  }
  set({ index: i, phase: "loading" });
  try {
    const current = clip(i);
    // Prepare the next sentences right away, so there's no gap between them.
    for (let k = 1; k <= 3 && i + k < state.lines.length; k++) void clip(i + k).catch(() => {});
    const url = await current;
    if (my !== session) return;
    audio ??= new Audio();
    audio.src = url;
    audio.playbackRate = state.speed;
    audio.onended = () => playFrom(i + 1, my);
    await audio.play();
    set({ phase: "playing" });
  } catch (e) {
    if (my === session) set({ phase: "error", error: (e as Error).message });
  }
}

/** Read Markdown aloud (lesson, note or answer). */
export function listenTo(title: string, markdown: string) {
  play(title, speakableSentences(markdown).map((text) => ({ text, voice: "" })));
}

/** Play prepared lines (e.g. a two-voice recap). Lines without a voice use the chosen one. */
export async function play(title: string, lines: Line[]) {
  stopListening();
  const my = ++session;
  set({ title, lines, index: 0, error: null, phase: "loading" });
  if (!lines.length) return set({ phase: "error", error: "There's nothing to read here yet." });
  try {
    if (!(await ensureModel(my))) return;
    await playFrom(0, my);
  } catch (e) {
    if (my === session) set({ phase: "error", error: (e as Error).message });
  }
}

export function pauseListening() {
  if (state.phase !== "playing" || !audio) return;
  audio.pause();
  set({ phase: "paused" });
}
export function resumeListening() {
  if (state.phase !== "paused" || !audio) return;
  void audio.play();
  set({ phase: "playing" });
}
export function skip(delta: number) {
  const i = Math.max(0, Math.min(state.lines.length - 1, state.index + delta));
  audio?.pause();
  const my = ++session;
  void playFrom(i, my);
}
export function stopListening() {
  session++;
  audio?.pause();
  if (audio) audio.onended = null;
  clearClips();
  set({ phase: "idle", title: null, lines: [], index: 0, error: null });
}
export function setSpeed(speed: number) {
  try {
    localStorage.setItem(SPEED_KEY, String(speed));
  } catch {}
  if (audio) audio.playbackRate = speed;
  set({ speed });
}
export function setVoice(voice: string) {
  try {
    localStorage.setItem(VOICE_KEY, voice);
  } catch {}
  set({ voice });
  // Re-speak from the current sentence in the new voice (keeps per-line host voices).
  if (state.title && (state.phase === "playing" || state.phase === "paused")) {
    const i = state.index;
    for (const [k, p] of clips) if (k >= i && !state.lines[k]?.voice) {
      p.then((u) => URL.revokeObjectURL(u)).catch(() => {});
      clips.delete(k);
    }
    skip(0);
  }
}
