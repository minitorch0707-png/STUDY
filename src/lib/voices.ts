"use client";

/**
 * Voices for the two podcast/recap hosts, chosen in Settings → Listen voices.
 * Defaults are Kokoro's two best-rated voices (Heart and Bella).
 */
export const VOICE_OPTIONS = [
  { id: "af_heart", label: "Heart (US) · best" },
  { id: "af_bella", label: "Bella (US) · very natural" },
  { id: "af_nicole", label: "Nicole (US) · calm" },
  { id: "bf_emma", label: "Emma (UK)" },
  { id: "am_fenrir", label: "Fenrir (US)" },
  { id: "am_michael", label: "Michael (US)" },
  { id: "bm_george", label: "George (UK)" },
] as const;
const KEY = "ll-host-voices";
export const DEFAULT_HOSTS = { A: "af_heart", B: "af_bella" };

export function hostVoices(): { A: string; B: string } {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || "null");
    if (v?.A && v?.B) return v;
  } catch {}
  return DEFAULT_HOSTS;
}
export function setHostVoices(v: { A: string; B: string }) {
  try {
    localStorage.setItem(KEY, JSON.stringify(v));
  } catch {}
}
