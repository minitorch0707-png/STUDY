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
  /** "natural" = the downloaded voice; "system" = this computer's built-in voice (always available, offline). */
  engine: "natural" | "system";
  note: string | null;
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

let state: ListenState = { title: null, lines: [], index: 0, phase: "idle", setupProgress: 0, speed: 1, voice: "af_heart", error: null, engine: "natural", note: null };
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

/** Natural voice status. If it isn't installed, start the one-time download in the background. */
async function naturalReady(): Promise<boolean> {
  try {
    const st = await fetch("/api/tts/model").then((r) => r.json());
    if ((st.installed || st.phase === "ready") && st.phase !== "error") return true;
    if (st.phase !== "downloading") void fetch("/api/tts/model", { method: "POST" }).catch(() => {});
    watchDownload();
    return false;
  } catch {
    return false;
  }
}
let watching = false;
function watchDownload() {
  if (watching) return;
  watching = true;
  const tick = async () => {
    try {
      const s = await fetch("/api/tts/model").then((r) => r.json());
      if (s.installed || s.phase === "ready" || s.phase === "error") {
        watching = false;
        set({ setupProgress: 1, note: s.phase === "error" ? "Using your computer's voice. The natural voice couldn't be set up (details in Settings → Diagnostics)." : state.engine === "system" && state.title ? "The natural voice is ready; it'll be used from the next recap." : null });
        return;
      }
      set({ setupProgress: s.progress ?? 0 });
    } catch {}
    setTimeout(tick, 1500);
  };
  void tick();
}

/** Wait for the one-time natural voice download (showing progress), then continue from line i. */
async function waitForNatural(i: number, my: number) {
  set({ engine: "natural", phase: "setup", setupProgress: 0, note: null });
  void fetch("/api/tts/model", { method: "POST" }).catch(() => {});
  for (;;) {
    if (my !== session) return;
    const s = await fetch("/api/tts/model").then((r) => r.json()).catch(() => ({}));
    if (s.installed || s.phase === "ready") break;
    if (s.phase === "error") return set({ phase: "error", error: s.error ?? "The voice couldn't be set up." });
    set({ setupProgress: s.progress ?? 0 });
    await new Promise((r) => setTimeout(r, 800));
  }
  await playFrom(i, my);
}

// ---- This computer's built-in voice (Web Speech API): offline, no download.
const sys = () => (typeof window !== "undefined" && "speechSynthesis" in window ? window.speechSynthesis : null);
function systemVoices() {
  const all = sys()?.getVoices() ?? [];
  const en = all.filter((v) => /^en/i.test(v.lang));
  return en.length ? en : all;
}
/** Browsers load their voice list a moment after start; wait up to a second for it. */
function voicesLoaded(): Promise<void> {
  const synth = sys();
  if (!synth || synth.getVoices().length) return Promise.resolve();
  return new Promise((ok) => {
    const done = () => ok();
    synth.addEventListener("voiceschanged", done, { once: true });
    setTimeout(done, 1000);
  });
}
/** Two different built-in voices for the two recap hosts. */
function systemVoiceFor(voice: string) {
  const list = systemVoices();
  if (!list.length) return null;
  // The second host (Bella, or any male voice) gets a different built-in voice from the first.
  const male = /am_|bm_|af_bella|af_nicole/.test(voice);
  // Best quality first: macOS "Premium"/"Enhanced" voices, then Microsoft "Natural"/Google voices.
  const quality = (v: SpeechSynthesisVoice) => (/premium/i.test(v.name) ? 4 : /enhanced|neural|natural/i.test(v.name) ? 3 : /siri|google/i.test(v.name) ? 2 : /compact|eloquence|novelty|bad news|bells|whisper|zarvox|trinoids|albert|jester|organ|bubbles|cellos|boing|wobble|superstar|junior|ralph|kathy|fred/i.test(v.name) ? -5 : 0);
  const isMale = (v: SpeechSynthesisVoice) => /daniel|alex|evan|nathan|tom|aaron|rishi|oliver|arthur|david|guy|mark|james|male|reed|eddy/i.test(v.name);
  const ranked = [...list].sort((a, b) => quality(b) - quality(a));
  return ranked.find((v) => isMale(v) === male) ?? ranked[male ? Math.min(1, ranked.length - 1) : 0];
}
function speakSystem(i: number, my: number) {
  const synth = sys();
  if (!synth) throw new Error("This computer has no built-in voice available.");
  const line = state.lines[i];
  const u = new SpeechSynthesisUtterance(line.text);
  const v = systemVoiceFor(line.voice || state.voice);
  if (v) u.voice = v;
  u.rate = state.speed;
  u.onend = () => {
    if (my === session) void playFrom(i + 1, my);
  };
  u.onerror = (e) => {
    if (my !== session || e.error === "interrupted" || e.error === "canceled") return;
    // No usable built-in voice: use the natural voice instead (download if needed).
    reportVoiceError(`Built-in voice failed: ${e.error}`);
    void waitForNatural(i, my);
  };
  synth.cancel();
  synth.speak(u);
  set({ phase: "playing" });
}

function reportVoiceError(message: string) {
  void fetch("/api/diagnostics/client", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ area: "tts", message: message.slice(0, 500) }) }).catch(() => {});
}

async function playFrom(i: number, my: number) {
  if (my !== session) return;
  if (i >= state.lines.length) {
    set({ phase: "idle", index: 0 });
    return;
  }
  set({ index: i, phase: state.phase === "playing" ? "playing" : "loading" });
  if (state.engine === "system") {
    try {
      speakSystem(i, my);
    } catch (e) {
      set({ phase: "error", error: (e as Error).message });
    }
    return;
  }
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
    if (my !== session) return;
    // The natural voice failed: keep going with the built-in voice instead of stopping.
    reportVoiceError((e as Error).message);
    if (sys()) {
      set({ engine: "system", note: "Switched to your computer's voice (the natural voice had a problem)." });
      clearClips();
      void playFrom(i, my);
    } else set({ phase: "error", error: (e as Error).message });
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
  set({ title, lines, index: 0, error: null, note: null, phase: "loading" });
  if (!lines.length) return set({ phase: "error", error: "There's nothing to read here yet." });
  // Start right away: the natural voice if it's installed, otherwise this
  // computer's own voice while the natural one downloads in the background.
  const [natural] = await Promise.all([naturalReady(), voicesLoaded()]);
  if (my !== session) return;
  const engine = natural || !sys() || systemVoices().length === 0 ? "natural" : "system";
  set({ engine, note: engine === "system" ? "Using your computer's voice while the natural voice downloads (one time)." : null });
  if (engine === "natural" && !natural) return waitForNatural(0, my); // no built-in voice either
  await playFrom(0, my);
}

export function pauseListening() {
  if (state.phase !== "playing") return;
  if (state.engine === "system") sys()?.pause();
  else audio?.pause();
  set({ phase: "paused" });
}
export function resumeListening() {
  if (state.phase !== "paused") return;
  if (state.engine === "system") sys()?.resume();
  else void audio?.play();
  set({ phase: "playing" });
}
export function skip(delta: number) {
  const i = Math.max(0, Math.min(state.lines.length - 1, state.index + delta));
  audio?.pause();
  sys()?.cancel();
  const my = ++session;
  void playFrom(i, my);
}
export function stopListening() {
  session++;
  audio?.pause();
  sys()?.cancel();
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
