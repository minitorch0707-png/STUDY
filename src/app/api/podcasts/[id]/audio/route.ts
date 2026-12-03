import { handle, HttpError, notFound } from "@/lib/api";
import { getPodcast, renderEpisodeAudio } from "@/lib/services/podcasts";
import { ttsStatus } from "@/lib/services/tts";

/** The finished episode as one audio file (WAV), made once on this computer and kept. */
export const GET = handle(async (_req: Request, ctx: RouteContext<"/api/podcasts/[id]/audio">) => {
  const { id } = await ctx.params;
  const p = getPodcast(id) ?? notFound("Episode not found");
  if (!p.chapters.some((c) => c.status === "ready")) throw new HttpError(400, "No chapters are ready yet.");
  if (!ttsStatus().installed) throw new HttpError(400, "Set up a voice first (Settings → Listen voices).");
  const wav = await renderEpisodeAudio(id);
  if (!wav) throw new HttpError(400, "No chapters are ready yet.");
  const safe = p.title.replace(/[^\w .-]+/g, "").slice(0, 60) || "episode";
  return new Response(new Uint8Array(wav), { headers: { "Content-Type": "audio/wav", "Content-Disposition": `attachment; filename="${safe}.wav"` } });
});
