import { z } from "zod";
import { body, handle, HttpError, rateLimit } from "@/lib/api";
import { requireChatModel } from "@/lib/ai";
import { courseLectures, createLecturePodcasts, createPodcast, listPodcasts } from "@/lib/services/podcasts";

export const GET = handle((req: Request) => {
  const course = new URL(req.url).searchParams.get("lectures");
  if (course) return Response.json({ lectures: courseLectures(course).map((l) => ({ id: l.id, name: l.name, chapters: l.topics.length })) });
  return Response.json({ podcasts: listPodcasts() });
});

/**
 * Lecture-first (default): one episode per lecture in course order, in the chosen style.
 * Topic mode (older): one episode from up to 4 chosen topics.
 */
export const POST = handle(async (req: Request) => {
  rateLimit("podcast", 10);
  const b = await body(
    req,
    z.object({
      courseId: z.string().max(64),
      mode: z.enum(["lectures", "topics"]).default("lectures"),
      style: z.enum(["recap", "walkthrough", "exam"]).default("walkthrough"),
      lectureIds: z.array(z.string().max(64)).max(200).default([]),
      topicIds: z.array(z.string().max(64)).max(4).default([]),
      focus: z.enum(["explain", "exam"]).default("explain"),
    }),
  );
  await requireChatModel();
  try {
    if (b.mode === "topics") return Response.json({ id: createPodcast(b.courseId, b.topicIds, b.focus) }, { status: 201 });
    return Response.json(createLecturePodcasts(b.courseId, b.style, b.lectureIds), { status: 201 });
  } catch (e) {
    throw new HttpError(400, (e as Error).message);
  }
});
