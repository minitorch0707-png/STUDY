import "server-only";
import { getSettings } from "@/lib/settings";
import { db } from "@/lib/db";
import { dot, fromBlob } from "@/lib/rag/vector";
import { topicMastery } from "./topics";

/**
 * Knowledge map (like Obsidian's graph view): everything in the student's
 * "vault" as nodes (courses, topics, files, notes, flashcard decks,
 * recordings) with links between them. Topics are also linked to the topics
 * that mean similar things, even across courses, using the embeddings the
 * tutor already made. Grows as the student adds material.
 */

export type NodeType = "course" | "topic" | "document" | "recording" | "note" | "deck";
export interface GraphNode {
  id: string;
  type: NodeType;
  label: string;
  courseId: string | null;
  href: string;
  size: number;
  status?: string; // topic mastery: not_started | insufficient | weak | developing | strong
  color?: string; // course colour key
  detail?: string;
  /** Files: when it was added (Brain's timeline). */
  createdAt?: string;
}
export interface GraphLink {
  source: string;
  target: string;
  kind: "contains" | "uses" | "about" | "related";
  strength?: number;
  crossCourse?: boolean;
}

type Row = Record<string, string | number | null>;

export function knowledgeGraph(courseId?: string | null) {
  const where = courseId ? "WHERE course_id = ?" : "";
  const args = courseId ? [courseId] : [];
  const q = (sql: string, ...a: unknown[]) => db().prepare(sql).all(...a) as Row[];
  const nodes: GraphNode[] = [];
  const links: GraphLink[] = [];
  const has = new Set<string>();
  const add = (n: GraphNode) => {
    if (!has.has(n.id)) {
      has.add(n.id);
      nodes.push(n);
    }
  };

  const courses = q(`SELECT id, title, code, color FROM courses ${courseId ? "WHERE id = ?" : ""}`, ...args);
  for (const c of courses) add({ id: `c:${c.id}`, type: "course", label: String(c.code || c.title), detail: String(c.title), courseId: String(c.id), href: `/courses/${c.id}`, size: 14, color: String(c.color) });

  const topics = q(`SELECT id, course_id, title, importance, summary FROM topics ${where}`, ...args);
  for (const t of topics) {
    const m = topicMastery(String(t.id));
    add({ id: `t:${t.id}`, type: "topic", label: String(t.title), detail: t.summary ? String(t.summary) : undefined, courseId: String(t.course_id), href: `/tutor/${t.id}`, size: 5 + Number(t.importance ?? 1) * 2, status: m.status });
    links.push({ source: `c:${t.course_id}`, target: `t:${t.id}`, kind: "contains" });
  }

  const recDocs = new Set(q("SELECT document_id FROM recordings WHERE document_id IS NOT NULL").map((r) => String(r.document_id)));
  const docs = q(`SELECT id, course_id, display_name, ext, created_at FROM documents ${where}`, ...args);
  for (const d of docs) {
    const rec = recDocs.has(String(d.id));
    add({ id: `d:${d.id}`, type: rec ? "recording" : "document", label: String(d.display_name), detail: rec ? "Lecture recording" : String(d.ext).toUpperCase(), courseId: String(d.course_id), href: `/documents/${d.id}`, size: 4, createdAt: String(d.created_at) });
  }
  // Files feed topics (via the slides/pages each topic is built from).
  const ts = q(
    `SELECT DISTINCT ts.topic_id, s.document_id FROM topic_sections ts JOIN sections s ON s.id = ts.section_id JOIN topics t ON t.id = ts.topic_id ${courseId ? "WHERE t.course_id = ?" : ""}`,
    ...args,
  );
  const docLinked = new Set<string>();
  for (const r of ts)
    if (has.has(`d:${r.document_id}`) && has.has(`t:${r.topic_id}`)) {
      links.push({ source: `d:${r.document_id}`, target: `t:${r.topic_id}`, kind: "uses" });
      docLinked.add(String(r.document_id));
    }
  for (const d of docs) if (!docLinked.has(String(d.id))) links.push({ source: `c:${d.course_id}`, target: `d:${d.id}`, kind: "contains" });

  const notes = q(`SELECT id, course_id, topic_id, title FROM notes ${where}`, ...args);
  for (const n of notes) {
    add({ id: `n:${n.id}`, type: "note", label: String(n.title), courseId: String(n.course_id), href: `/notes?id=${n.id}`, size: 4 });
    links.push({ source: n.topic_id && has.has(`t:${n.topic_id}`) ? `t:${n.topic_id}` : `c:${n.course_id}`, target: `n:${n.id}`, kind: "about" });
  }
  const decks = q(`SELECT id, course_id, topic_id, title FROM decks ${where}`, ...args);
  for (const k of decks) {
    add({ id: `k:${k.id}`, type: "deck", label: String(k.title), courseId: String(k.course_id), href: `/flashcards/${k.id}`, size: 4 });
    links.push({ source: k.topic_id && has.has(`t:${k.topic_id}`) ? `t:${k.topic_id}` : `c:${k.course_id}`, target: `k:${k.id}`, kind: "about" });
  }

  links.push(...relatedTopics(topics.map((t) => String(t.id)), new Map(topics.map((t) => [String(t.id), String(t.course_id)]))));
  return { nodes, links: links.filter((l) => has.has(l.source) && has.has(l.target)) };
}

/**
 * Link each topic to its closest topics by meaning (average embedding of the
 * material it's built from). At most 3 links per topic, only clear matches.
 */
function relatedTopics(topicIds: string[], courseOf: Map<string, string>): GraphLink[] {
  if (topicIds.length < 2) return [];
  const rows = db()
    .prepare(
      `SELECT ts.topic_id, c.embedding FROM topic_sections ts JOIN chunks c ON c.section_id = ts.section_id
       WHERE c.embedding IS NOT NULL AND c.embedding_model = ? AND ts.topic_id IN (${topicIds.map(() => "?").join(",")})`,
    )
    .all(getSettings().embeddingModel, ...topicIds) as { topic_id: string; embedding: Buffer }[];
  const sums = new Map<string, Float32Array>();
  for (const r of rows) {
    const v = fromBlob(r.embedding);
    const s = sums.get(r.topic_id) ?? new Float32Array(v.length);
    if (s.length !== v.length) continue;
    for (let i = 0; i < v.length; i++) s[i] += v[i];
    sums.set(r.topic_id, s);
  }
  const vecs = new Map<string, Float32Array>();
  for (const [id, s] of sums) {
    let n = 0;
    for (const x of s) n += x * x;
    n = Math.sqrt(n) || 1;
    vecs.set(id, s.map((x) => x / n));
  }
  const ids = [...vecs.keys()];
  const pairs: { a: string; b: string; sim: number }[] = [];
  for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) pairs.push({ a: ids[i], b: ids[j], sim: dot(vecs.get(ids[i])!, vecs.get(ids[j])!) });
  if (!pairs.length) return [];
  // "Clear match" = well above this vault's typical similarity.
  const sims = pairs.map((p) => p.sim).sort((x, y) => x - y);
  const cutoff = Math.max(0.5, sims[Math.floor(sims.length * 0.75)] ?? 0.5);
  const count = new Map<string, number>();
  const out: GraphLink[] = [];
  const crossCourse = (p: (typeof pairs)[number]) => courseOf.get(p.a) !== courseOf.get(p.b);
  for (const p of pairs.filter((p) => p.sim >= cutoff).sort((x, y) => Number(crossCourse(y)) - Number(crossCourse(x)) || y.sim - x.sim)) {
    if ((count.get(p.a) ?? 0) >= 3 || (count.get(p.b) ?? 0) >= 3) continue;
    count.set(p.a, (count.get(p.a) ?? 0) + 1);
    count.set(p.b, (count.get(p.b) ?? 0) + 1);
    out.push({ source: `t:${p.a}`, target: `t:${p.b}`, kind: "related", strength: Math.round(p.sim * 100) / 100, crossCourse: crossCourse(p) });
  }
  return out;
}
