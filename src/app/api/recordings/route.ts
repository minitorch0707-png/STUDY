import { z } from "zod";
import { body, handle, notFound } from "@/lib/api";
import { getCourse } from "@/lib/services/courses";
import { createRecording, listRecordings } from "@/lib/services/recordings";

export const GET = handle((req: Request) => {
  const course = new URL(req.url).searchParams.get("course") ?? undefined;
  return Response.json(listRecordings(course));
});
/** Start a recording (from the microphone or an imported audio/video file). */
export const POST = handle(async (req: Request) => {
  const b = await body(req, z.object({ courseId: z.string(), title: z.string().max(120), source: z.enum(["mic", "file"]), language: z.string().max(8).nullable().optional() }));
  if (!getCourse(b.courseId)) notFound("Course not found");
  return Response.json(createRecording(b), { status: 201 });
});
