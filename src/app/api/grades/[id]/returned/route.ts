import { z } from "zod";
import { body, handle, HttpError } from "@/lib/api";
import { readReturnedWork } from "@/lib/services/grades";

/** Read a returned (marked) paper that's already in the course. */
export const POST = handle(async (req: Request, ctx: RouteContext<"/api/grades/[id]/returned">) => {
  const { id } = await ctx.params;
  const b = await body(req, z.object({ documentId: z.string().max(64) }));
  try {
    return Response.json(await readReturnedWork(id, b.documentId));
  } catch (e) {
    throw new HttpError(400, (e as Error).message);
  }
});
