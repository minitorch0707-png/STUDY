import { z } from "zod";
import { db, newId, nowIso } from "@/lib/db";
import { generateJson, getStatus } from "@/lib/ai";

/**
 * AI-checked syllabus dates. The plain pattern matcher runs on every import;
 * this optional pass asks the local model to read the schedule and grading
 * parts of the syllabus and suggest rows the matcher missed or got wrong
 * (tables split across lines, ranges, "due in class Oct 3"…).
 *
 * Every suggestion must quote its evidence word for word from the syllabus;
 * anything that can't be found in the text is thrown away. Dates must be real
 * calendar days. Nothing is confirmed automatically, and dates the student has
 * already confirmed or entered are never changed.
 */

const rowSchema = z.object({
  title: z.string().min(2).max(120),
  kind: z.enum(["exam", "assignment", "reading", "other"]),
  raw_date: z.string().max(80),
  date: z.string().nullable(), // YYYY-MM-DD, or null when it can't be pinned down
  weight: z.number().nullable(),
  evidence: z.string().min(4).max(400),
  part: z.number().int(),
  unsure: z.string().nullable(), // why it needs a check (ambiguous date, missing year…)
});
const resultSchema = z.object({ rows: z.array(rowSchema).max(60) });
export type AiRow = z.infer<typeof rowSchema>;

const norm = (s: string) => s.toLowerCase().replace(/[|*_`"“”‘’']/g, " ").replace(/\s+/g, " ").trim();
const DATEISH = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b|\b\d{1,2}[/.-]\d{1,2}\b|\b20\d{2}\b|\bweek\s*\d+|\bdue\b|\bexam|midterm|final|quiz|%|\bweight/i;

export function validDate(s: string | null): string | null {
  if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const [y, m, d] = s.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d && y >= 2000 && y <= 2100 ? s : null;
}

/** Keep only rows whose evidence really is in the syllabus part they cite; tidy the rest. */
export function vetRows(rows: AiRow[], parts: { idx: number; text: string }[]) {
  const ok: (AiRow & { date: string; note: string | null; sectionIdx: number })[] = [];
  const unplaced: { title: string; raw_date: string; evidence: string; why: string }[] = [];
  let rejected = 0;
  for (const r of rows) {
    const part = parts.find((p) => p.idx === r.part) ?? parts.find((p) => norm(p.text).includes(norm(r.evidence)));
    if (!part || !norm(part.text).includes(norm(r.evidence))) {
      rejected++; // quote not in the syllabus: never trust it
      continue;
    }
    const weight = r.weight != null && r.weight > 0 && r.weight <= 100 ? Math.round(r.weight * 10) / 10 : null;
    const date = validDate(r.date);
    if (!date) {
      unplaced.push({ title: r.title, raw_date: r.raw_date, evidence: r.evidence, why: r.unsure || "No exact calendar date (for example \"Week 6\"). Add it yourself once you know the day." });
      continue;
    }
    const notes = [r.unsure, r.weight != null && weight == null ? `Weight "${r.weight}" doesn't look like a percentage.` : null].filter(Boolean);
    ok.push({ ...r, weight, date, note: notes.join(" ") || null, sectionIdx: part.idx });
  }
  return { ok, unplaced, rejected };
}

export async function aiCheckSyllabus(courseId: string) {
  const st = await getStatus();
  if (!st.reachable || !st.chatModel.installed) throw new Error("The local AI isn't running, so only the automatic date finder was used. Start it from Settings and try again.");
  const docs = db().prepare("SELECT id, display_name FROM documents WHERE course_id = ? AND kind = 'syllabus' AND status = 'ready' ORDER BY created_at DESC").all(courseId) as { id: string; display_name: string }[];
  if (!docs.length) throw new Error("Upload your syllabus first (or mark a file as Syllabus), then check its dates.");
  const doc = docs[0];
  const sections = db().prepare("SELECT idx, title, content FROM sections WHERE document_id = ? ORDER BY idx").all(doc.id) as { idx: number; title: string | null; content: string }[];
  // Only the parts that look like a schedule or grading table go to the model (keeps it quick).
  const parts = sections
    .map((s) => ({ idx: s.idx, text: [s.title, s.content].filter(Boolean).join("\n") }))
    .filter((p) => DATEISH.test(p.text))
    .map((p) => ({ ...p, text: p.text.slice(0, 3500) }))
    .slice(0, 12);
  if (!parts.length) return { added: 0, duplicates: 0, rejected: 0, unplaced: [], notes: ["No schedule or grading section was found in the syllabus."], document: doc.display_name };
  const course = db().prepare("SELECT title, semester FROM courses WHERE id = ?").get(courseId) as { title: string; semester: string | null };
  const today = new Date().toISOString().slice(0, 10);

  const prompt = `You are reading the syllabus for "${course.title}"${course.semester ? ` (${course.semester})` : ""}. Today is ${today}.
List every exam, test, quiz, assignment/deadline and assigned reading that has a date or a grade weight.
Rules:
- "evidence" must be copied WORD FOR WORD from the syllabus text (the row or sentence it comes from).
- "part" is the number of the PART the evidence is in.
- "raw_date" is the date exactly as written. "date" is YYYY-MM-DD only if you are sure of the day; otherwise null.
- If the year is missing, use the term year if the syllabus says it; if a date like 10/11 could mean two days, or a term spans two years, set "unsure" to say why.
- Never invent a day for "Week 6" style dates: date null.
- "weight" is the percentage of the final grade as a number (30 for 30%), or null.

${parts.map((p) => `PART ${p.idx}\n${p.text}`).join("\n\n---\n\n")}`;
  const res = await generateJson(resultSchema, { messages: [{ role: "user", content: prompt }], temperature: 0.1, usage: { task: "syllabus" } });
  const { ok, unplaced, rejected } = vetRows(res.rows, parts);

  // Add new suggestions only; never touch what's there (confirmed or edited by hand).
  // Same day plus a shared word, the same weight or the same kind = already listed
  // (models often word titles differently: "Midterm" vs "Midterm Exam").
  const existing = db().prepare("SELECT date, lower(title) t, weight, kind FROM calendar_events WHERE course_id = ?").all(courseId) as { date: string; t: string; weight: number | null; kind: string }[];
  const words = (t: string) => new Set(t.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2));
  const same = (r: { date: string; title: string; weight: number | null; kind: string }) =>
    existing.some((e) => e.date === r.date && ([...words(r.title)].some((w) => words(e.t).has(w)) || (r.weight != null && e.weight === r.weight) || e.kind === r.kind));
  const ins = db().prepare(
    `INSERT INTO calendar_events (id, course_id, title, kind, date, weight, source_document_id, source_text, source_section_idx, confirmed, origin, origin_key, review_note, created_at)
     VALUES (?,?,?,?,?,?,?,?,?,0,'ai',?,?,?)`,
  );
  let added = 0;
  let duplicates = 0;
  db().transaction(() => {
    for (const r of ok) {
      if (same(r)) {
        duplicates++;
        continue;
      }
      ins.run(newId(), courseId, r.title, r.kind, r.date, r.weight, doc.id, r.evidence, r.sectionIdx, `ai:${r.date}:${r.title.toLowerCase()}`, r.note, nowIso());
      existing.push({ date: r.date, t: r.title.toLowerCase(), weight: r.weight, kind: r.kind });
      added++;
    }
  })();

  // A complete grading table should add up to 100%.
  const notes: string[] = [];
  const weights = db().prepare("SELECT weight FROM calendar_events WHERE course_id = ? AND weight IS NOT NULL").all(courseId) as { weight: number }[];
  const total = weights.reduce((a, b) => a + b.weight, 0);
  if (weights.length >= 2 && Math.abs(total - 100) > 0.5) notes.push(`The grade weights found add up to ${Math.round(total * 10) / 10}%, not 100%. Some parts of the grade may be missing or counted twice.`);
  return { added, duplicates, rejected, unplaced, notes, document: doc.display_name };
}
