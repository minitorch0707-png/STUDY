import { handle, notFound } from "@/lib/api";
import { db } from "@/lib/db";

/** Everything "Study this lecture" needs, each part with its own ready state. */
export const GET = handle(async (_req: Request, ctx: RouteContext<"/api/documents/[id]/study">) => {
  const { id } = await ctx.params;
  const doc = (db().prepare("SELECT id, course_id, display_name, ext, status, status_detail, (SELECT COUNT(*) FROM sections s WHERE s.document_id = documents.id) section_count FROM documents WHERE id = ?").get(id) ?? notFound("File not found")) as {
    id: string;
    course_id: string;
    display_name: string;
    ext: string;
    status: string;
    status_detail: string | null;
    section_count: number;
  };
  const topics = db()
    .prepare(
      `SELECT t.id, t.title, t.summary, t.importance,
              EXISTS (SELECT 1 FROM lessons l WHERE l.topic_id = t.id AND l.status = 'complete') has_lesson,
              EXISTS (SELECT 1 FROM recaps r WHERE r.topic_id = t.id) has_recap
         FROM topics t WHERE t.document_id = ? OR t.id IN (SELECT ts.topic_id FROM topic_sections ts JOIN sections s ON s.id = ts.section_id WHERE s.document_id = ?)
        ORDER BY t.ord`,
    )
    .all(id, id) as { id: string; title: string; summary: string | null; importance: number; has_lesson: number; has_recap: number }[];
  const cards = (db().prepare("SELECT COUNT(*) n FROM cards k JOIN chunks c ON c.id = k.chunk_id WHERE c.document_id = ?").get(id) as { n: number }).n;
  // The first few parts of the text, for "Listen to the start".
  const text = (db().prepare("SELECT label, title, content FROM sections WHERE document_id = ? AND has_text = 1 ORDER BY idx LIMIT 4").all(id) as { label: string; title: string | null; content: string }[])
    .map((s) => `## ${s.title || s.label}\n\n${s.content.slice(0, 1500)}`)
    .join("\n\n");
  return Response.json({ doc, topics: topics.map((t) => ({ ...t, has_lesson: !!t.has_lesson, has_recap: !!t.has_recap })), cards, text });
});
