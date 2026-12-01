import { body, handle } from "@/lib/api";
import { deleteGrade, gradeInput, updateGrade } from "@/lib/services/grades";

export const PATCH = handle(async (req: Request, ctx: RouteContext<"/api/grades/[id]">) => {
  const { id } = await ctx.params;
  updateGrade(id, await body(req, gradeInput.partial()));
  return Response.json({ ok: true });
});
export const DELETE = handle(async (_req: Request, ctx: RouteContext<"/api/grades/[id]">) => {
  const { id } = await ctx.params;
  deleteGrade(id);
  return Response.json({ ok: true });
});
