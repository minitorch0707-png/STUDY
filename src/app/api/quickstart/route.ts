import { z } from "zod";
import { body, handle, HttpError, rateLimit } from "@/lib/api";
import { db } from "@/lib/db";
import { createCourse } from "@/lib/services/courses";
import { addUpload } from "@/lib/services/documents";
import { SAMPLE_LECTURE } from "@/lib/samples/sample-lecture";

/**
 * Quick start: turn a first lecture into a 5-question quiz.
 *  POST { mode: "sample" }  → adds the bundled sample lecture as its own course
 *  GET ?course=<id>          → how far the course's files are (ready / processing / failed)
 */
export const POST = handle(async (req: Request) => {
  rateLimit("quickstart", 10);
  const { mode } = await body(req, z.object({ mode: z.literal("sample") }));
  if (mode !== "sample") throw new HttpError(400, "Unknown quick start");
  const existing = db().prepare("SELECT id FROM courses WHERE code = ? AND title = ?").get(SAMPLE_LECTURE.course.code, SAMPLE_LECTURE.course.title) as { id: string } | undefined;
  if (existing) return Response.json({ courseId: existing.id, reused: true });
  const course = createCourse({ title: SAMPLE_LECTURE.course.title, code: SAMPLE_LECTURE.course.code, color: "sky" });
  const r = addUpload(course.id, SAMPLE_LECTURE.filename, Buffer.from(SAMPLE_LECTURE.base64, "base64"));
  if (!r.ok) throw new HttpError(500, r.error);
  return Response.json({ courseId: course.id, reused: false }, { status: 201 });
});

export const GET = handle((req: Request) => {
  const courseId = new URL(req.url).searchParams.get("course") ?? "";
  const docs = db().prepare("SELECT status, progress, status_detail FROM documents WHERE course_id = ?").all(courseId) as { status: string; progress: number | null; status_detail: string | null }[];
  const topics = (db().prepare("SELECT COUNT(*) n FROM topics WHERE course_id = ?").get(courseId) as { n: number }).n;
  const ready = docs.filter((d) => d.status === "ready").length;
  const failed = docs.filter((d) => d.status === "failed");
  return Response.json({
    files: docs.length,
    ready,
    failed: failed.length,
    failedDetail: failed[0]?.status_detail ?? null,
    progress: docs.length ? docs.reduce((a, d) => a + (d.status === "ready" ? 1 : Math.min(0.95, d.progress ?? 0)), 0) / docs.length : 0,
    detail: docs.find((d) => d.status !== "ready" && d.status !== "failed")?.status_detail ?? null,
    topics,
    done: docs.length > 0 && ready + failed.length === docs.length && topics > 0,
  });
});
