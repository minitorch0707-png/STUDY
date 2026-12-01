import { handle } from "@/lib/api";
import { db } from "@/lib/db";

/**
 * Source Hunt rounds, prepared before play (no AI while the timer runs):
 * a claim from one of the student's flashcards, the slide/page it came from,
 * and two decoy excerpts from other slides. Every correct locator is checked
 * to exist before it is used.
 */
interface Row {
  card: string;
  front: string;
  back: string;
  section: string;
  idx: number;
  label: string | null;
  title: string | null;
  content: string;
  document: string;
  docName: string;
  course: string | null;
  courseTitle: string;
  courseId: string;
}

const excerpt = (s: string) => {
  const t = s.replace(/\s+/g, " ").trim();
  return t.length > 220 ? t.slice(0, 218).replace(/\s\S*$/, "") + "…" : t;
};
const where = (r: Row) => `${r.course || r.courseTitle} · ${r.label || `Part ${r.idx + 1}`}`;

export const GET = handle((req: Request) => {
  const deck = new URL(req.url).searchParams.get("deck");
  const rows = db()
    .prepare(
      `SELECT k.id card, k.front, k.back, s.id section, s.idx, s.label, s.title, s.content, d.id document, d.display_name docName,
              c.code course, c.title courseTitle, c.id courseId
         FROM cards k JOIN chunks ch ON ch.id = k.chunk_id JOIN sections s ON s.id = ch.section_id
         JOIN documents d ON d.id = s.document_id JOIN courses c ON c.id = d.course_id
        WHERE k.occlusion IS NULL AND length(trim(s.content)) >= 40 ${deck ? "AND k.deck_id = ?" : ""}
        ORDER BY RANDOM() LIMIT 40`,
    )
    .all(...(deck ? [deck] : [])) as Row[];
  const decoyStmt = db().prepare(
    `SELECT s.id section, s.idx, s.label, s.content, d.id document, c.code course, c.title courseTitle
       FROM sections s JOIN documents d ON d.id = s.document_id JOIN courses c ON c.id = d.course_id
      WHERE s.id != ? AND length(trim(s.content)) >= 40
      ORDER BY (c.id = ?) DESC, RANDOM() LIMIT 2`,
  );
  const seen = new Set<string>();
  const rounds = [];
  for (const r of rows) {
    if (seen.has(r.section) || rounds.length >= 8) continue;
    const decoys = decoyStmt.all(r.section, r.courseId) as Row[];
    if (decoys.length < 2) continue;
    seen.add(r.section);
    const options = [
      { id: r.section, where: where(r), text: excerpt(r.content), href: `/documents/${r.document}?s=${r.idx}`, right: true },
      ...decoys.map((d) => ({ id: d.section, where: where(d), text: excerpt(d.content), href: `/documents/${d.document}?s=${d.idx}`, right: false })),
    ];
    rounds.push({ cardId: r.card, claim: `${r.front.replace(/\*\*/g, "")} ${r.back.replace(/\*\*/g, "")}`.replace(/\s*\[S\d+(?:\s*,\s*S?\d+)*\]/g, "").trim(), deck: r.docName, options });
  }
  return Response.json({ rounds });
});
