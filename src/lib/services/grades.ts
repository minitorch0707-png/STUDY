import { z } from "zod";
import { db, newId, nowIso, parseJson } from "@/lib/db";
import { generateJson, getStatus } from "@/lib/ai";

/**
 * Grades: the student's marks per assessment, and what they add up to.
 * All maths here is plain arithmetic (never the AI):
 *   - current average  = Σ(weight × mark%) / Σ(weight of marked items)
 *   - secured so far   = Σ(weight × mark%)  (points of the final grade already earned)
 *   - needed           = (target − secured) / remaining weight
 * Returned work: the AI may read a marked paper and suggest the mark and the
 * marker's comments, but every suggestion must quote the paper and the student
 * confirms it before it counts.
 */
export interface GradeItem {
  id: string;
  course_id: string;
  title: string;
  kind: string;
  weight: number | null;
  score: number | null;
  out_of: number | null;
  due_date: string | null;
  event_id: string | null;
  feedback: { strengths: string[]; improve: string[]; quotes: string[] } | null;
  document_id: string | null;
  created_at: string;
}

const pct = (i: GradeItem) => (i.score != null && i.out_of ? i.score / i.out_of : null);

/** The deterministic summary for one course. */
export function courseGradeSummary(items: GradeItem[], target = 70) {
  const marked = items.filter((i) => pct(i) != null && i.weight != null);
  const markedWeight = marked.reduce((a, i) => a + (i.weight ?? 0), 0);
  const secured = marked.reduce((a, i) => a + (i.weight ?? 0) * pct(i)!, 0);
  const totalWeight = items.reduce((a, i) => a + (i.weight ?? 0), 0);
  const remaining = Math.max(0, 100 - markedWeight);
  const average = markedWeight ? (secured / markedWeight) * 100 : null;
  const needed = remaining > 0 ? ((target - secured) / remaining) * 100 : null;
  const round1 = (n: number) => Math.round(n * 10) / 10;
  return {
    average: average == null ? null : round1(average),
    secured: round1(secured),
    markedWeight: round1(markedWeight),
    remaining: round1(remaining),
    totalWeight: round1(totalWeight),
    target,
    needed: needed == null ? null : round1(needed),
    // Honest flags rather than silent assumptions.
    weightsIncomplete: Math.abs(totalWeight - 100) > 0.5,
    unweighted: items.filter((i) => i.weight == null).length,
  };
}

export function listGrades(courseId?: string) {
  const rows = db()
    .prepare(`SELECT * FROM grade_items ${courseId ? "WHERE course_id = ?" : ""} ORDER BY COALESCE(due_date, '9999'), created_at`)
    .all(...(courseId ? [courseId] : [])) as (Omit<GradeItem, "feedback"> & { feedback: string | null })[];
  const items = rows.map((r) => ({ ...r, feedback: parseJson<GradeItem["feedback"]>(r.feedback, null) }));
  const courses = db().prepare(`SELECT id, title, code, color, grade_target FROM courses ${courseId ? "WHERE id = ?" : ""} ORDER BY title`).all(...(courseId ? [courseId] : [])) as {
    id: string;
    title: string;
    code: string | null;
    color: string;
    grade_target: number | null;
  }[];
  return courses.map((c) => {
    const its = items.filter((i) => i.course_id === c.id);
    return { course: c, items: its, summary: courseGradeSummary(its, c.grade_target ?? 70) };
  });
}

/** Create grade items from confirmed, weighted calendar dates (once each). */
export function importFromSyllabus(courseId: string) {
  const events = db()
    .prepare("SELECT id, title, kind, date, weight FROM calendar_events WHERE course_id = ? AND confirmed = 1 AND weight IS NOT NULL AND id NOT IN (SELECT event_id FROM grade_items WHERE event_id IS NOT NULL)")
    .all(courseId) as { id: string; title: string; kind: string; date: string; weight: number }[];
  const now = nowIso();
  const ins = db().prepare("INSERT INTO grade_items (id, course_id, title, kind, weight, due_date, event_id, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?)");
  db().transaction(() => events.forEach((e) => ins.run(newId(), courseId, e.title, e.kind, e.weight, e.date, e.id, now, now)))();
  return events.length;
}

export const gradeInput = z.object({
  title: z.string().min(1).max(120),
  kind: z.enum(["exam", "assignment", "quiz", "participation", "other"]).default("assignment"),
  weight: z.number().min(0).max(100).nullable().optional(),
  score: z.number().min(0).max(100000).nullable().optional(),
  out_of: z.number().positive().max(100000).nullable().optional(),
  due_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
});

export function addGrade(courseId: string, g: z.infer<typeof gradeInput>) {
  const id = newId();
  const now = nowIso();
  db()
    .prepare("INSERT INTO grade_items (id, course_id, title, kind, weight, score, out_of, due_date, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)")
    .run(id, courseId, g.title, g.kind, g.weight ?? null, g.score ?? null, g.out_of ?? (g.score != null ? 100 : null), g.due_date ?? null, now, now);
  return id;
}

export function updateGrade(id: string, g: Partial<z.infer<typeof gradeInput>> & { feedback?: GradeItem["feedback"]; document_id?: string | null }) {
  const cur = db().prepare("SELECT * FROM grade_items WHERE id = ?").get(id) as Record<string, unknown> | undefined;
  if (!cur) throw new Error("Grade not found");
  const next = { ...cur, ...g, feedback: g.feedback !== undefined ? JSON.stringify(g.feedback) : cur.feedback };
  if (g.score != null && next.out_of == null) next.out_of = 100;
  db()
    .prepare("UPDATE grade_items SET title=?, kind=?, weight=?, score=?, out_of=?, due_date=?, feedback=?, document_id=?, updated_at=? WHERE id=?")
    .run(next.title, next.kind, next.weight ?? null, next.score ?? null, next.out_of ?? null, next.due_date ?? null, next.feedback ?? null, next.document_id ?? null, nowIso(), id);
}

export function deleteGrade(id: string) {
  db().prepare("DELETE FROM grade_items WHERE id = ?").run(id);
}

export function setTarget(courseId: string, target: number) {
  db().prepare("UPDATE courses SET grade_target = ? WHERE id = ?").run(target, courseId);
}

// ---------------------------------------------------------------- returned work

/** Marks written on the paper, found without AI: "78/100", "Mark: 34 / 40", "Grade: 82%". */
export function findMarks(text: string) {
  const out: { score: number; out_of: number; quote: string }[] = [];
  const re = /\b(\d{1,3}(?:\.\d+)?)\s*(?:\/|out of)\s*(\d{1,3})\b/gi;
  for (const m of text.matchAll(re)) {
    const score = Number(m[1]);
    const of = Number(m[2]);
    if (of > 0 && score <= of) out.push({ score, out_of: of, quote: m[0] });
  }
  for (const m of text.matchAll(/\b(?:grade|mark|score|result)\s*[:=-]?\s*(\d{1,3}(?:\.\d+)?)\s*%/gi)) {
    const v = Number(m[1]);
    if (v <= 100) out.push({ score: v, out_of: 100, quote: m[0] });
  }
  return out;
}

const feedbackSchema = z.object({
  strengths: z.array(z.string().max(240)).max(5),
  improve: z.array(z.string().max(240)).max(5),
  quotes: z.array(z.string().max(300)).max(8),
});

/** Read a returned (marked) paper: marks by pattern, comments by the local AI with quotes. */
export async function readReturnedWork(gradeId: string, documentId: string) {
  const text = (db().prepare("SELECT group_concat(COALESCE(title,'') || char(10) || content, char(10)) t FROM sections WHERE document_id = ? ORDER BY idx").get(documentId) as { t: string | null }).t ?? "";
  if (!text.trim()) throw new Error("No readable text in that file yet. If it's a scan or photo, it's still being read.");
  const marks = findMarks(text);
  let feedback: GradeItem["feedback"] = null;
  const st = await getStatus();
  if (st.reachable && st.chatModel.installed) {
    const res = await generateJson(feedbackSchema, {
      messages: [
        {
          role: "user",
          content: `This is a student's marked, returned assignment. List what the marker praised (strengths) and what they said to improve, in plain words for the student. Also copy, word for word, the marker comments you used (quotes). Only use what is written; don't invent feedback.\n\n${text.slice(0, 8000)}`,
        },
      ],
      temperature: 0.1,
      usage: { task: "feedback" },
    });
    const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();
    const hay = norm(text);
    // Keep only quotes that really appear in the paper.
    const quotes = res.quotes.filter((q) => q.trim().length > 3 && hay.includes(norm(q)));
    feedback = quotes.length ? { strengths: res.strengths, improve: res.improve, quotes } : { strengths: [], improve: [], quotes: [] };
  }
  updateGrade(gradeId, { document_id: documentId, ...(feedback ? { feedback } : {}) });
  return { marks, feedback };
}
