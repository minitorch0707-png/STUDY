import { handle, notFound } from "@/lib/api";
import { deleteRecording, getRecording } from "@/lib/services/recordings";

export const GET = handle(async (_req: Request, ctx: RouteContext<"/api/recordings/[id]">) => {
  const { id } = await ctx.params;
  return Response.json(getRecording(id) ?? notFound("Recording not found"));
});
export const DELETE = handle(async (_req: Request, ctx: RouteContext<"/api/recordings/[id]">) => {
  const { id } = await ctx.params;
  deleteRecording(id);
  return Response.json({ ok: true });
});
