import { handle, notFound } from "@/lib/api";
import { deletePodcast, getPodcast, podcastTranscript, retryPodcast } from "@/lib/services/podcasts";

export const GET = handle(async (req: Request, ctx: RouteContext<"/api/podcasts/[id]">) => {
  const { id } = await ctx.params;
  const p = getPodcast(id) ?? notFound("Episode not found");
  if (new URL(req.url).searchParams.get("format") === "txt") {
    return new Response(podcastTranscript(p), { headers: { "Content-Type": "text/plain; charset=utf-8", "Content-Disposition": `attachment; filename="${p.title.replace(/[^\w .-]+/g, "").slice(0, 60)}.txt"` } });
  }
  return Response.json(p);
});
/** Retry chapters that failed. */
export const POST = handle(async (_req: Request, ctx: RouteContext<"/api/podcasts/[id]">) => {
  const { id } = await ctx.params;
  retryPodcast(id);
  return Response.json({ ok: true });
});
export const DELETE = handle(async (_req: Request, ctx: RouteContext<"/api/podcasts/[id]">) => {
  const { id } = await ctx.params;
  deletePodcast(id);
  return Response.json({ ok: true });
});
