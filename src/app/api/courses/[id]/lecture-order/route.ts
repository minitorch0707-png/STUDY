import { z } from "zod";
import { body, handle, notFound } from "@/lib/api";
import { db } from "@/lib/db";
import { getCourse } from "@/lib/services/courses";

/** Save a manual lecture order for a course (used by flashcards and podcasts). An empty list resets to file-name order. */
export const POST = handle(async (req: Request, ctx: RouteContext<"/api/courses/[id]/lecture-order">) => {
  const { id } = await ctx.params;
  if (!getCourse(id)) notFound("Course not found");
  const { documentIds } = await body(req, z.object({ documentIds: z.array(z.string().max(64)).max(500) }));
  const tx = db().transaction(() => {
    db().prepare("UPDATE documents SET position = NULL WHERE course_id = ?").run(id);
    const set = db().prepare("UPDATE documents SET position = ? WHERE id = ? AND course_id = ?");
    documentIds.forEach((doc, i) => set.run(i, doc, id));
  });
  tx();
  return Response.json({ ok: true });
});
