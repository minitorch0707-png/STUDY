import { handle, HttpError, notFound } from "@/lib/api";
import { getPodcast } from "@/lib/services/podcasts";
import { elevenlabsOn, elevenSpeak } from "@/lib/services/elevenlabs";
import { renderRecapWav } from "@/lib/services/recaps";
import { ttsStatus } from "@/lib/services/tts";

/** The finished episode as one audio file: MP3 with premium voices, WAV with the free voice. */
export const GET = handle(async (_req: Request, ctx: RouteContext<"/api/podcasts/[id]/audio">) => {
  const { id } = await ctx.params;
  const p = getPodcast(id) ?? notFound("Episode not found");
  const lines = p.chapters.filter((c) => c.status === "ready").flatMap((c) => c.lines);
  if (!lines.length) throw new HttpError(400, "No chapters are ready yet.");
  const safe = p.title.replace(/[^\w .-]+/g, "").slice(0, 60) || "episode";
  if (elevenlabsOn()) {
    const parts: Buffer[] = [];
    for (const l of lines) parts.push(await elevenSpeak(l.text, l.host));
    return new Response(new Uint8Array(Buffer.concat(parts)), { headers: { "Content-Type": "audio/mpeg", "Content-Disposition": `attachment; filename="${safe}.mp3"` } });
  }
  if (!ttsStatus().installed) throw new HttpError(400, "Set up a voice first (Settings → Listen voices).");
  const wav = await renderRecapWav(lines.map((l) => ({ host: l.host, text: l.text })));
  return new Response(new Uint8Array(wav), { headers: { "Content-Type": "audio/wav", "Content-Disposition": `attachment; filename="${safe}.wav"` } });
});
