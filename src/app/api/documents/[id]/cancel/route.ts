import { handle } from "@/lib/api";
import { cancelDocument } from "@/lib/services/documents";

/** Stop processing a file (it can be re-analysed later). */
export const POST = handle(async (_req: Request, ctx: RouteContext<"/api/documents/[id]/cancel">) => {
  const { id } = await ctx.params;
  return Response.json({ cancelled: cancelDocument(id) });
});
