import "server-only";
import { db } from "@/lib/db";

/** A title with letters split by stray spaces, e.g. "P HILOSOP HY OF THE". */
export function looksGarbled(title: string) {
  const t = title.trim();
  // "P HILOSOP", "C OURTS" (a lone capital split off a word; "A"/"I" are real words)
  // or fully spaced-out letters ("Y O U T H").
  return /\b(?![AI]\b)[A-Z] [A-Z]{2,}/.test(t) || /(?:\b\w ){3,}\w\b/.test(t);
}
const key = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/**
 * Repair garbled topic titles by matching letters only (spaces ignored)
 * against the course's re-read headings and lines, which have correct spacing.
 */
export function repairGarbledTitles() {
  const topics = (db().prepare("SELECT id, course_id, title FROM topics").all() as { id: string; course_id: string; title: string }[]).filter((t) => looksGarbled(t.title));
  if (!topics.length) return 0;
  const lineCache = new Map<string, { text: string; k: string }[]>();
  const linesFor = (courseId: string) => {
    if (!lineCache.has(courseId)) {
      const rows = db().prepare("SELECT s.title, s.content FROM sections s JOIN documents d ON d.id = s.document_id WHERE d.course_id = ?").all(courseId) as { title: string | null; content: string }[];
      const lines = rows.flatMap((r) => [r.title ?? "", ...r.content.split("\n")]).map((t) => t.trim()).filter((t) => t.length >= 3 && t.length <= 160 && !looksGarbled(t));
      lineCache.set(courseId, lines.map((text) => ({ text, k: key(text) })));
    }
    return lineCache.get(courseId)!;
  };
  let fixed = 0;
  const upd = db().prepare("UPDATE topics SET title = ? WHERE id = ?");
  for (const t of topics) {
    const k = key(t.title);
    if (k.length < 4) continue;
    const hit = linesFor(t.course_id).find((l) => l.k === k) ?? linesFor(t.course_id).find((l) => l.k.startsWith(k));
    if (!hit) continue;
    let text = hit.text; // the readable version
    // ALL-CAPS headings read better in title case.
    if (text === text.toUpperCase() && /[A-Z]{4}/.test(text)) text = text.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()).replace(/\b(Of|And|The|In|On|To|For|A|An|Or|At|By)\b/g, (w, _m, i) => (i === 0 ? w : w.toLowerCase()));
    upd.run(text.slice(0, 200), t.id);
    fixed++;
  }
  return fixed;
}
