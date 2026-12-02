import { z } from "zod";
import { body, handle, HttpError, rateLimit } from "@/lib/api";
import { requireChatModel } from "@/lib/ai";
import { createPodcast, listPodcasts } from "@/lib/services/podcasts";

export const GET = handle(() => Response.json({ podcasts: listPodcasts() }));

/** Start a new episode (written in the background, chapter by chapter). */
export const POST = handle(async (req: Request) => {
  rateLimit("podcast", 10);
  const b = await body(req, z.object({ courseId: z.string().max(64), topicIds: z.array(z.string().max(64)).max(4).default([]), focus: z.enum(["explain", "exam"]).default("explain") }));
  await requireChatModel();
  try {
    return Response.json({ id: createPodcast(b.courseId, b.topicIds, b.focus) }, { status: 201 });
  } catch (e) {
    throw new HttpError(400, (e as Error).message);
  }
});
