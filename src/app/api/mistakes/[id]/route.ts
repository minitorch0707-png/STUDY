import { z } from "zod";
import { body, handle } from "@/lib/api";
import { deleteMistake, redoMistake } from "@/lib/services/mistakes";

/** Record a redo (right or wrong). */
export const POST = handle(async (req: Request, ctx: RouteContext<"/api/mistakes/[id]">) => {
  const { id } = await ctx.params;
  const b = await body(req, z.object({ right: z.boolean() }));
  return Response.json(redoMistake(id, b.right));
});
export const DELETE = handle(async (_req: Request, ctx: RouteContext<"/api/mistakes/[id]">) => {
  const { id } = await ctx.params;
  deleteMistake(id);
  return Response.json({ ok: true });
});
