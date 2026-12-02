import { z } from "zod";
import { body, handle, HttpError } from "@/lib/api";
import { listElevenVoices } from "@/lib/services/elevenlabs";

/** The student's ElevenLabs voices (POST with a key to test it before saving). */
export const POST = handle(async (req: Request) => {
  const b = await body(req, z.object({ key: z.string().max(200).optional() }));
  try {
    return Response.json({ voices: await listElevenVoices(b.key || undefined) });
  } catch (e) {
    throw new HttpError(400, (e as Error).message);
  }
});
