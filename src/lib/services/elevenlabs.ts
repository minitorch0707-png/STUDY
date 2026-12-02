import "server-only";
import { getSettings } from "@/lib/settings";

/**
 * ElevenLabs premium voices (optional, the student's own API key). Only the
 * sentence being spoken is sent; files, notes and chats never are. Settings
 * explains the cost (about $0.04 per 1,000 characters on the fast model).
 */
const BASE = "https://api.elevenlabs.io/v1";

export function elevenlabsOn() {
  const s = getSettings();
  return s.voiceProvider === "elevenlabs" && Boolean(s.elevenlabsKey);
}

export async function listElevenVoices(key = getSettings().elevenlabsKey) {
  const res = await fetch(`${BASE}/voices`, { headers: { "xi-api-key": key }, signal: AbortSignal.timeout(15_000) });
  if (res.status === 401) throw new Error("ElevenLabs didn't accept that key. Copy it again from elevenlabs.io → Profile → API keys.");
  if (!res.ok) throw new Error(`ElevenLabs couldn't list voices (${res.status}).`);
  const data = (await res.json()) as { voices: { voice_id: string; name: string; labels?: Record<string, string>; category?: string; preview_url?: string }[] };
  return data.voices.map((v) => ({ id: v.voice_id, name: v.name, gender: v.labels?.gender ?? "", accent: v.labels?.accent ?? "", style: v.labels?.description ?? v.labels?.use_case ?? "", preview: v.preview_url ?? null }));
}

/** Speak text with a premium voice. "A"/"B" pick the two podcast hosts. Returns MP3. */
export async function elevenSpeak(text: string, host: "A" | "B" = "A", speed = 1): Promise<Buffer> {
  const s = getSettings();
  const voice = (host === "B" ? s.elevenlabsVoiceB : s.elevenlabsVoiceA) || (await listElevenVoices())[host === "B" ? 1 : 0]?.id;
  if (!voice) throw new Error("Choose ElevenLabs voices in Settings → Listen.");
  const res = await fetch(`${BASE}/text-to-speech/${encodeURIComponent(voice)}?output_format=mp3_44100_128`, {
    method: "POST",
    headers: { "xi-api-key": s.elevenlabsKey, "Content-Type": "application/json", Accept: "audio/mpeg" },
    body: JSON.stringify({
      text: text.slice(0, 2500),
      model_id: s.elevenlabsQuality === "best" ? "eleven_multilingual_v2" : "eleven_flash_v2_5",
      voice_settings: { stability: 0.45, similarity_boost: 0.8, style: 0.25, use_speaker_boost: true, speed: Math.min(1.2, Math.max(0.7, speed)) },
    }),
    signal: AbortSignal.timeout(45_000),
  });
  if (res.status === 401) throw new Error("ElevenLabs didn't accept your key (Settings → Listen).");
  if (res.status === 402 || res.status === 429) throw new Error("Your ElevenLabs credits or rate limit ran out. Listen will use the free voice for now.");
  if (!res.ok) throw new Error(`ElevenLabs couldn't speak this (${res.status}).`);
  return Buffer.from(await res.arrayBuffer());
}
