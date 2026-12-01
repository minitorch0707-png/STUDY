import { handle } from "@/lib/api";
import { db } from "@/lib/db";

/** Timeline Shuffle: five topics from one course, with their teaching order. */
export const GET = handle(() => {
  const courses = db().prepare("SELECT c.id, COALESCE(c.code, c.title) name FROM courses c WHERE (SELECT COUNT(*) FROM topics t WHERE t.course_id = c.id) >= 4 ORDER BY RANDOM()").all() as { id: string; name: string }[];
  const c = courses[0];
  if (!c) return Response.json({ round: null });
  const all = db().prepare("SELECT id, title, ord FROM topics WHERE course_id = ? ORDER BY ord, created_at").all(c.id) as { id: string; title: string; ord: number }[];
  // Pick 5 (or 4) spread across the course, keeping their true positions.
  const n = Math.min(5, all.length);
  const picks = new Set<number>();
  while (picks.size < n) picks.add(Math.floor(Math.random() * all.length));
  const items = [...picks].sort((a, b) => a - b).map((k) => ({ ...all[k], ord: k }));
  return Response.json({ round: { course: c.name, items } });
});
