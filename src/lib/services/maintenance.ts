import "server-only";
import fs from "node:fs";
import { db, UPLOAD_DIR } from "@/lib/db";
import { invalidateRetrievalCache } from "@/lib/rag/retrieve";
import { runInBackground } from "./generations";
import { processDocument } from "./documents";
export { looksGarbled, repairGarbledTitles } from "./title-repair";

/**
 * Library maintenance: fix broken titles, re-read every file from scratch, or
 * start over. Settings → Your library.
 */

/**
 * Re-read every file from the original upload, as if new: fresh text, fresh
 * topics. Notes, flashcards, grades, dates and chats are kept; lessons and
 * progress tied to rebuilt topics start over.
 */
export function rereadAllFiles() {
  const docs = db().prepare("SELECT id, course_id FROM documents ORDER BY created_at").all() as { id: string; course_id: string }[];
  db().transaction(() => {
    for (const d of docs) {
      // Topics that only came from this file are rebuilt from the new text.
      db()
        .prepare(
          `DELETE FROM topics WHERE document_id = ? AND id NOT IN (
             SELECT ts.topic_id FROM topic_sections ts JOIN sections s ON s.id = ts.section_id WHERE s.document_id != ?)`,
        )
        .run(d.id, d.id);
      db().prepare("UPDATE documents SET status = 'queued', status_detail = 'Waiting to be re-read…', progress = 0 WHERE id = ?").run(d.id);
    }
  })();
  for (const d of docs) runInBackground("reread", () => processDocument(d.id));
  for (const c of new Set(docs.map((d) => d.course_id))) invalidateRetrievalCache(c);
  return docs.length;
}

/** Delete all courses and files (settings and downloaded AI/voice models stay). */
export function startFresh() {
  db().transaction(() => {
    for (const t of ["chats", "recaps", "mistakes", "grade_items", "xp_events", "game_scores", "sketches"]) {
      try {
        db().prepare(`DELETE FROM ${t}`).run();
      } catch {
        /* table may not exist in older databases */
      }
    }
    db().prepare("DELETE FROM courses").run(); // cascades to files, topics, notes, cards, quizzes, dates…
  })();
  fs.rmSync(UPLOAD_DIR, { recursive: true, force: true });
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
  invalidateRetrievalCache();
}
