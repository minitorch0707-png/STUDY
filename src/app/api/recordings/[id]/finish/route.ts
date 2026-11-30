import { handle, notFound } from "@/lib/api";
import { finishRecording } from "@/lib/services/recordings";

export const POST = handle(async (_req: Request, ctx: RouteContext<"/api/recordings/[id]/finish">) => {
  const { id } = await ctx.params;
  return Response.json(finishRecording(id) ?? notFound("Recording not found"));
});
