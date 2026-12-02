import { handle, HttpError, notFound } from "@/lib/api";
import { getPodcast } from "@/lib/services/podcasts";
import { renderRecapWav } from "@/lib/services/recaps";
import { ttsStatus } from "@/lib/services/tts";

/** The finished episode as one audio file (WAV), made on this computer. */
export const GET = handle(async (_req: Request, ctx: RouteContext<"/api/podcasts/[id]/audio">) => {
  const { id } = await ctx.params;
  const p = getPodcast(id) ?? notFound("Episode not found");
  const lines = p.chapters.filter((c) => c.status === "ready").flatMap((c) => c.lines);
  if (!lines.length) throw new HttpError(400, "No chapters are ready yet.");
  const safe = p.title.replace(/[^\w .-]+/g, "").slice(0, 60) || "episode";
  if (!ttsStatus().installed) throw new HttpError(400, "Set up a voice first (Settings → Listen voices).");
  const wav = await renderRecapWav(lines.map((l) => ({ host: l.host, text: l.text })));
  return new Response(new Uint8Array(wav), { headers: { "Content-Type": "audio/wav", "Content-Disposition": `attachment; filename="${safe}.wav"` } });
});
