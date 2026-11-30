import { z } from "zod";
import { body, handle, HttpError } from "@/lib/api";
import { saveRecordingToCourse } from "@/lib/services/recordings";

/** Add the finished transcript to the course (becomes topics, searchable notes, flashcards…). */
export const POST = handle(async (req: Request, ctx: RouteContext<"/api/recordings/[id]/save">) => {
  const { id } = await ctx.params;
  const b = await body(req, z.object({ title: z.string().max(120).optional() })).catch(() => ({ title: undefined }));
  try {
    return Response.json(saveRecordingToCourse(id, b.title));
  } catch (e) {
    throw new HttpError(400, (e as Error).message);
  }
});
