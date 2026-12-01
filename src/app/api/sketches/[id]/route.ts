import { z } from "zod";
import { body, handle, HttpError, notFound } from "@/lib/api";
import { deleteSketch, getSketch, updateSketch } from "@/lib/services/sketches";

export const GET = handle(async (_req: Request, ctx: RouteContext<"/api/sketches/[id]">) => {
  const { id } = await ctx.params;
  return Response.json(getSketch(id) ?? notFound("Sketch not found"));
});
export const PATCH = handle(async (req: Request, ctx: RouteContext<"/api/sketches/[id]">) => {
  const { id } = await ctx.params;
  const b = await body(req, z.object({ title: z.string().max(120).optional(), scene: z.string().optional(), thumbnail: z.string().max(2_000_000).nullable().optional(), courseId: z.string().nullable().optional() }));
  try {
    return Response.json(updateSketch(id, b) ?? notFound("Sketch not found"));
  } catch (e) {
    throw new HttpError(400, (e as Error).message);
  }
});
export const DELETE = handle(async (_req: Request, ctx: RouteContext<"/api/sketches/[id]">) => {
  const { id } = await ctx.params;
  deleteSketch(id);
  return Response.json({ ok: true });
});
