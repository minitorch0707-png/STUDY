import { z } from "zod";
import { body, handle, HttpError } from "@/lib/api";
import { speak, VOICES } from "@/lib/services/tts";

/** Speak a sentence or two on this computer. Returns WAV audio. */
export const POST = handle(async (req: Request) => {
  const b = await body(req, z.object({ text: z.string().min(1).max(600), voice: z.enum(VOICES.map((v) => v.id) as [string, ...string[]]).default("af_heart"), speed: z.number().min(0.7).max(1.5).default(1) }));
  try {
    const wav = await speak(b.text, b.voice as (typeof VOICES)[number]["id"], b.speed);
    return new Response(new Uint8Array(wav), { headers: { "Content-Type": "audio/wav", "Cache-Control": "private, max-age=3600" } });
  } catch (e) {
    throw new HttpError(503, (e as Error).message);
  }
});
