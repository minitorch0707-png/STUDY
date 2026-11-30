"use client";

/**
 * Optional UI sounds, synthesised with the Web Audio API (no audio files, so
 * nothing to download or license). Off by default; turned on in Settings.
 */
export type SoundName = "tap" | "correct" | "saved" | "celebrate";
const PREF = "ll-sounds";

export function soundsEnabled() {
  try {
    return localStorage.getItem(PREF) === "on";
  } catch {
    return false;
  }
}
export function setSoundsEnabled(on: boolean) {
  try {
    localStorage.setItem(PREF, on ? "on" : "off");
  } catch {}
}

let ctx: AudioContext | null = null;
function tone(freq: number, start: number, dur: number, type: OscillatorType = "sine", gain = 0.12) {
  if (!ctx) return;
  const t0 = ctx.currentTime + start;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(gain, t0 + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g).connect(ctx.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.05);
}

/** Play a short sound if the student turned sounds on. Never throws. */
export function playSound(name: SoundName, force = false) {
  if (!force && !soundsEnabled()) return;
  try {
    ctx ??= new AudioContext();
    if (ctx.state === "suspended") void ctx.resume();
    if (name === "tap") tone(660, 0, 0.06, "triangle", 0.05);
    if (name === "correct") {
      tone(784, 0, 0.12, "sine");
      tone(1175, 0.08, 0.18, "sine");
    }
    if (name === "saved") {
      tone(880, 0, 0.14, "sine", 0.08);
      tone(1320, 0.07, 0.22, "sine", 0.06);
    }
    if (name === "celebrate") [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.07, 0.25, "triangle", 0.09));
  } catch {
    /* audio unavailable */
  }
}
