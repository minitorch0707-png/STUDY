import { handle } from "@/lib/api";
import { db } from "@/lib/db";

/** The exact slides/pages behind a map topic (for the map's Sources list and Compare sources). */
export const GET = handle((req: Request) => {
  const topic = new URL(req.url).searchParams.get("topic") ?? "";
  const rows = db()
    .prepare(
      `SELECT s.idx, s.label, s.title, substr(s.content, 1, 400) content, d.id documentId, d.display_name document, c.code, c.title course
         FROM topic_sections ts JOIN sections s ON s.id = ts.section_id JOIN documents d ON d.id = s.document_id JOIN courses c ON c.id = d.course_id
        WHERE ts.topic_id = ? ORDER BY d.created_at, s.idx LIMIT 8`,
    )
    .all(topic) as { idx: number; label: string | null; title: string | null; content: string; documentId: string; document: string; code: string | null; course: string }[];
  return Response.json({
    sources: rows.map((r) => ({
      where: `${r.code || r.course} · ${r.label || `Part ${r.idx + 1}`}`,
      document: r.document,
      title: r.title,
      excerpt: r.content.replace(/\s+/g, " ").trim().slice(0, 180),
      href: `/documents/${r.documentId}?s=${r.idx}`,
    })),
  });
});
