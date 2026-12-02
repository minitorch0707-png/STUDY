import { z } from "zod";
import { body, handle, HttpError } from "@/lib/api";
import { speak, VOICES } from "@/lib/services/tts";
import { elevenlabsOn, elevenSpeak } from "@/lib/services/elevenlabs";
import { logEvent } from "@/lib/logs";

/**
 * Speak a sentence or two. With premium voices on, ElevenLabs speaks it (MP3);
 * otherwise the free voice on this computer does (WAV). If the premium voice
 * fails (no credits, offline), the free voice takes over.
 */
export const POST = handle(async (req: Request) => {
  const b = await body(
    req,
    z.object({ text: z.string().min(1).max(600), voice: z.enum(VOICES.map((v) => v.id) as [string, ...string[]]).default("af_heart"), speed: z.number().min(0.7).max(1.5).default(1), host: z.enum(["A", "B"]).optional() }),
  );
  if (elevenlabsOn()) {
    try {
      const mp3 = await elevenSpeak(b.text, b.host ?? (/am_|bm_/.test(b.voice) ? "B" : "A"), b.speed);
      return new Response(new Uint8Array(mp3), { headers: { "Content-Type": "audio/mpeg", "Cache-Control": "private, max-age=3600", "X-Voice": "elevenlabs" } });
    } catch (e) {
      logEvent("warn", "tts", `ElevenLabs: ${(e as Error).message}`);
    }
  }
  try {
    const wav = await speak(b.text, b.voice as (typeof VOICES)[number]["id"], b.speed);
    return new Response(new Uint8Array(wav), { headers: { "Content-Type": "audio/wav", "Cache-Control": "private, max-age=3600" } });
  } catch (e) {
    logEvent("error", "tts", `Local voice: ${(e as Error).message}`);
    throw new HttpError(503, (e as Error).message);
  }
});
