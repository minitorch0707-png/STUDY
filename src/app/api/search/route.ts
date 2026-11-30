import { handle } from "@/lib/api";
import { db } from "@/lib/db";

/** Everything the ⌘K quick-search can jump to (titles only; filtering happens in the browser). */
export const GET = handle(() => {
  const q = <T,>(sql: string) => db().prepare(sql).all() as T[];
  type Row = { id: string; title: string; sub: string | null };
  return Response.json({
    courses: q<Row>("SELECT id, title, code sub FROM courses ORDER BY updated_at DESC"),
    topics: q<Row>("SELECT t.id, t.title, c.title sub FROM topics t JOIN courses c ON c.id = t.course_id ORDER BY c.title, t.ord"),
    notes: q<Row>("SELECT n.id, n.title, c.title sub FROM notes n JOIN courses c ON c.id = n.course_id ORDER BY n.updated_at DESC"),
    decks: q<Row>("SELECT d.id, d.title, c.title sub FROM decks d JOIN courses c ON c.id = d.course_id ORDER BY d.created_at DESC"),
    documents: q<Row>("SELECT d.id, d.display_name title, c.title sub FROM documents d JOIN courses c ON c.id = d.course_id ORDER BY d.created_at DESC LIMIT 300"),
    exams: q<Row>("SELECT q.id, q.title, c.title sub FROM quizzes q JOIN courses c ON c.id = q.course_id ORDER BY q.created_at DESC LIMIT 100"),
  });
});
