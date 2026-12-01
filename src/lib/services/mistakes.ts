import { db, newId, nowIso, parseJson } from "@/lib/db";
import type { QuestionData } from "@/lib/learning/grading";

/**
 * Mistake Book: every wrong answer in one place, each with where it came
 * from, what tripped you up (the trap), the right answer (shown only when you
 * ask), the exact slide/page, and a redo. One correct redo marks it fixed;
 * getting it wrong again later reopens it.
 */
export type MistakeSource = "quiz" | "card" | "arcade";

export interface MistakeRow {
  id: string;
  course_id: string;
  topic_id: string | null;
  source: MistakeSource;
  ref_id: string;
  prompt: string;
  your_answer: string | null;
  correct_answer: string;
  options: string | null; // JSON string[] for a multiple-choice redo
  explanation: string | null;
  document_id: string | null;
  section_idx: number | null;
  status: "open" | "fixed";
  times_wrong: number;
  redo_count: number;
  created_at: string;
  updated_at: string;
}

const clean = (s: string) => s.replace(/\*\*/g, "").replace(/\s*\[S\d+(?:\s*,\s*S?\d+)*\]/g, "").trim();

function chunkSource(chunkId: string | null) {
  if (!chunkId) return { document_id: null, section_idx: null };
  const r = db().prepare("SELECT c.document_id, s.idx FROM chunks c JOIN sections s ON s.id = c.section_id WHERE c.id = ?").get(chunkId) as { document_id: string; idx: number } | undefined;
  return { document_id: r?.document_id ?? null, section_idx: r?.idx ?? null };
}

/** Add (or reopen) a mistake. The same question/card is one entry that counts how often it was missed. */
export function recordMistake(m: { courseId: string; topicId: string | null; source: MistakeSource; refId: string; prompt: string; yourAnswer: string | null; correct: string; options?: string[] | null; explanation?: string | null; chunkId?: string | null }) {
  const now = nowIso();
  const src = chunkSource(m.chunkId ?? null);
  const existing = db().prepare("SELECT id FROM mistakes WHERE source = ? AND ref_id = ?").get(m.source, m.refId) as { id: string } | undefined;
  if (existing) {
    db().prepare("UPDATE mistakes SET status = 'open', times_wrong = times_wrong + 1, your_answer = ?, updated_at = ? WHERE id = ?").run(m.yourAnswer, now, existing.id);
    return existing.id;
  }
  const id = newId();
  db()
    .prepare(
      `INSERT INTO mistakes (id, course_id, topic_id, source, ref_id, prompt, your_answer, correct_answer, options, explanation, document_id, section_idx, status, times_wrong, redo_count, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?, 'open', 1, 0, ?, ?)`,
    )
    .run(id, m.courseId, m.topicId, m.source, m.refId, clean(m.prompt).slice(0, 2000), m.yourAnswer ? clean(m.yourAnswer).slice(0, 2000) : null, clean(m.correct).slice(0, 4000), m.options ? JSON.stringify(m.options.map(clean)) : null, m.explanation ? clean(m.explanation).slice(0, 4000) : null, src.document_id, src.section_idx, now, now);
  return id;
}

/** After a quiz is graded: every objective question scored below full marks. */
export function recordQuizMistakes(attemptId: string) {
  const rows = db()
    .prepare(
      `SELECT q.id, q.course_id, q.topic_id, q.chunk_id, q.type, q.prompt, q.data, q.explanation, q.max_score, r.answer, r.score
         FROM questions q JOIN attempts a ON a.quiz_id = q.quiz_id AND a.id = ? LEFT JOIN responses r ON r.question_id = q.id AND r.attempt_id = a.id`,
    )
    .all(attemptId) as { id: string; course_id: string; topic_id: string | null; chunk_id: string | null; type: string; prompt: string; data: string; explanation: string | null; max_score: number; answer: string | null; score: number | null }[];
  for (const r of rows) {
    if ((r.score ?? 0) >= r.max_score) continue;
    const data = parseJson<QuestionData>(r.data, {});
    const ans = parseJson<unknown>(r.answer, null);
    let correct = "";
    let yours: string | null = null;
    let options: string[] | null = null;
    if (data.options && typeof data.correctIndex === "number") {
      options = data.options;
      correct = data.options[data.correctIndex] ?? "";
      yours = typeof ans === "number" ? (data.options[ans] ?? null) : null;
    } else if (typeof data.correctBoolean === "boolean") {
      options = ["True", "False"];
      correct = data.correctBoolean ? "True" : "False";
      yours = typeof ans === "boolean" ? (ans ? "True" : "False") : null;
    } else if (data.pairs) {
      correct = data.pairs.map((p) => `${p.left} → ${p.right}`).join("\n");
    } else {
      correct = data.modelAnswer ?? "";
      yours = typeof ans === "string" ? ans : null;
    }
    if (!correct) continue;
    recordMistake({ courseId: r.course_id, topicId: r.topic_id, source: "quiz", refId: r.id, prompt: r.prompt, yourAnswer: yours, correct, options, explanation: r.explanation, chunkId: r.chunk_id });
  }
}

/** A flashcard marked "Again", or missed in an arcade game. */
export function recordCardMistake(cardId: string, source: "card" | "arcade", yourAnswer?: string | null) {
  const c = db().prepare("SELECT k.id, k.front, k.back, k.chunk_id, d.course_id, d.topic_id FROM cards k JOIN decks d ON d.id = k.deck_id WHERE k.id = ? AND k.occlusion IS NULL").get(cardId) as
    | { id: string; front: string; back: string; chunk_id: string | null; course_id: string; topic_id: string | null }
    | undefined;
  if (!c) return null;
  // One entry per card, whichever way it was missed.
  const other = db().prepare("SELECT id FROM mistakes WHERE ref_id = ? AND source IN ('card','arcade')").get(cardId) as { id: string } | undefined;
  if (other) {
    db().prepare("UPDATE mistakes SET status = 'open', times_wrong = times_wrong + 1, updated_at = ? WHERE id = ?").run(nowIso(), other.id);
    return other.id;
  }
  return recordMistake({ courseId: c.course_id, topicId: c.topic_id, source, refId: c.id, prompt: c.front, yourAnswer: yourAnswer ?? null, correct: c.back, chunkId: c.chunk_id });
}

export function listMistakes(opts: { status?: "open" | "fixed"; courseId?: string } = {}) {
  const where = ["1=1"];
  const args: string[] = [];
  if (opts.status) {
    where.push("m.status = ?");
    args.push(opts.status);
  }
  if (opts.courseId) {
    where.push("m.course_id = ?");
    args.push(opts.courseId);
  }
  const rows = db()
    .prepare(
      `SELECT m.*, c.title course_title, c.code course_code, c.color course_color, t.title topic_title, d.display_name document_name
         FROM mistakes m JOIN courses c ON c.id = m.course_id LEFT JOIN topics t ON t.id = m.topic_id LEFT JOIN documents d ON d.id = m.document_id
        WHERE ${where.join(" AND ")} ORDER BY m.status = 'fixed', m.times_wrong DESC, m.updated_at DESC LIMIT 300`,
    )
    .all(...args) as (MistakeRow & { course_title: string; course_code: string | null; course_color: string; topic_title: string | null; document_name: string | null })[];
  const counts = db().prepare("SELECT status, COUNT(*) n FROM mistakes GROUP BY status").all() as { status: string; n: number }[];
  return {
    mistakes: rows.map((r) => ({ ...r, options: parseJson<string[] | null>(r.options, null) })),
    open: counts.find((c) => c.status === "open")?.n ?? 0,
    fixed: counts.find((c) => c.status === "fixed")?.n ?? 0,
  };
}

/** A redo: right → fixed (the card also gets a "Good" review); wrong → stays open. */
export function redoMistake(id: string, right: boolean) {
  const m = db().prepare("SELECT * FROM mistakes WHERE id = ?").get(id) as MistakeRow | undefined;
  if (!m) throw new Error("Mistake not found");
  db()
    .prepare("UPDATE mistakes SET status = ?, redo_count = redo_count + 1, times_wrong = times_wrong + ?, updated_at = ? WHERE id = ?")
    .run(right ? "fixed" : "open", right ? 0 : 1, nowIso(), id);
  return { status: right ? "fixed" : "open" };
}

export function deleteMistake(id: string) {
  db().prepare("DELETE FROM mistakes WHERE id = ?").run(id);
}
