import { handle, rateLimit } from "@/lib/api";
import { regenerateCard } from "@/lib/services/flashcards";

/** Rewrite one card from its own slide or page (keeps its review history). */
export const POST = handle(async (_req: Request, ctx: RouteContext<"/api/cards/[id]/regenerate">) => {
  const { id } = await ctx.params;
  rateLimit("card-regenerate", 30);
  return Response.json(await regenerateCard(id));
});
