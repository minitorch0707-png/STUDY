import { handle, HttpError, notFound } from "@/lib/api";
import { getRecap, recapTranscript, renderRecapWav } from "@/lib/services/recaps";
import { ttsStatus } from "@/lib/services/tts";

/** ?format=txt → transcript; ?format=wav → the whole recap as one audio file (made on this computer). */
export const GET = handle(async (req: Request, ctx: RouteContext<"/api/recaps/[topicId]/download">) => {
  const { topicId } = await ctx.params;
  const r = getRecap(topicId) ?? notFound("No recap for this topic yet");
  const safe = r.title.replace(/[^\w .-]+/g, "").trim().slice(0, 60) || "recap";
  if (new URL(req.url).searchParams.get("format") === "wav") {
    if (!ttsStatus().installed) throw new HttpError(400, "Download the voice pack first (Settings → Listen).");
    const wav = await renderRecapWav(r.lines);
    return new Response(new Uint8Array(wav), { headers: { "Content-Type": "audio/wav", "Content-Disposition": `attachment; filename="${safe} recap.wav"` } });
  }
  return new Response(recapTranscript(`Audio recap · ${r.title}`, r.lines), { headers: { "Content-Type": "text/plain; charset=utf-8", "Content-Disposition": `attachment; filename="${safe} recap.txt"` } });
});
