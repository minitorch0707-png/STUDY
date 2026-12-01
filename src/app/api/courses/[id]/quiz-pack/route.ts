import { handle } from "@/lib/api";
import { quizPack } from "@/lib/services/export";

/** A shareable practice pack: questions and answers only. */
export const GET = handle(async (_req: Request, ctx: RouteContext<"/api/courses/[id]/quiz-pack">) => {
  const { id } = await ctx.params;
  const { pack, name } = quizPack(id);
  return new Response(JSON.stringify(pack, null, 2), { headers: { "Content-Type": "application/json", "Content-Disposition": `attachment; filename="${name}"` } });
});
