import { z } from "zod";
import { body, handle } from "@/lib/api";
import { addGrade, gradeInput, importFromSyllabus, listGrades, setTarget } from "@/lib/services/grades";

export const GET = handle((req: Request) => Response.json({ courses: listGrades(new URL(req.url).searchParams.get("course") ?? undefined) }));

/** Add a grade item, import weighted dates from the syllabus, or set the target. */
export const POST = handle(async (req: Request) => {
  const b = await body(req, z.object({ courseId: z.string().max(64), action: z.enum(["add", "import", "target"]), item: gradeInput.optional(), target: z.number().min(0).max(100).optional() }));
  if (b.action === "import") return Response.json({ added: importFromSyllabus(b.courseId) });
  if (b.action === "target") {
    setTarget(b.courseId, b.target ?? 70);
    return Response.json({ ok: true });
  }
  return Response.json({ id: addGrade(b.courseId, gradeInput.parse(b.item)) }, { status: 201 });
});
