import "server-only";
import { awardXp } from "./xp";
import { recordCardMistake } from "./mistakes";
import { z } from "zod";
import { db, newId, nowIso } from "@/lib/db";
import { generateJson, getLLM, requireChatModel } from "@/lib/ai";
import { TUTOR_SYSTEM, flashcardPrompt } from "@/lib/ai/prompts";
import { formatSources, retrieve } from "@/lib/rag/retrieve";
import { fingerprint, similarity } from "@/lib/learning/grading";
import { checkCard } from "@/lib/learning/card-quality";
import { isMastered, previewIntervals, schedule, type Rating, type SrsCard } from "@/lib/learning/srs";
import { logGeneration, runInBackground } from "./generations";
import { getTopic, recordEvent, topicSectionIds } from "./topics";

export interface CardRow {
  id: string;
  deck_id: string;
  front: string;
  back: string;
  chunk_id: string | null;
  state: SrsCard["state"];
  step: number;
  ease: number;
  interval_days: number;
  reps: number;
  lapses: number;
  due_at: string;
}

const toSrs = (c: CardRow): SrsCard => ({ state: c.state, step: c.step, ease: c.ease, intervalDays: c.interval_days, reps: c.reps, lapses: c.lapses, dueAt: new Date(c.due_at) });

export function listDecks(courseId?: string) {
  const now = nowIso();
  return db()
    .prepare(
      `SELECT d.*, c.title course_title, c.color course_color, t.title topic_title,
        (SELECT doc.id FROM topic_sections ts JOIN sections s ON s.id = ts.section_id JOIN documents doc ON doc.id = s.document_id WHERE ts.topic_id = d.topic_id ORDER BY s.idx LIMIT 1) lecture_id,
        (SELECT doc.display_name FROM topic_sections ts JOIN sections s ON s.id = ts.section_id JOIN documents doc ON doc.id = s.document_id WHERE ts.topic_id = d.topic_id ORDER BY s.idx LIMIT 1) lecture_name,
        (SELECT doc.position FROM topic_sections ts JOIN sections s ON s.id = ts.section_id JOIN documents doc ON doc.id = s.document_id WHERE ts.topic_id = d.topic_id ORDER BY s.idx LIMIT 1) lecture_position,
        COUNT(k.id) card_count,
        SUM(CASE WHEN k.due_at <= ? THEN 1 ELSE 0 END) due_count,
        SUM(CASE WHEN k.state = 'new' THEN 1 ELSE 0 END) new_count,
        SUM(CASE WHEN k.state = 'review' AND k.interval_days >= 21 THEN 1 ELSE 0 END) mastered_count
       FROM decks d JOIN courses c ON c.id = d.course_id LEFT JOIN topics t ON t.id = d.topic_id LEFT JOIN cards k ON k.deck_id = d.id
       ${courseId ? "WHERE d.course_id = ?" : ""}
       GROUP BY d.id ORDER BY c.title, d.created_at DESC`,
    )
    .all(now, ...(courseId ? [courseId] : [])) as {
    id: string;
    course_id: string;
    topic_id: string | null;
    title: string;
    status: string;
    status_detail: string | null;
    course_title: string;
    course_color: string;
    topic_title: string | null;
    lecture_id: string | null;
    lecture_name: string | null;
    lecture_position: number | null;
    card_count: number;
    due_count: number;
    new_count: number;
    mastered_count: number;
  }[];
}

export function createDeck(courseId: string, title: string, topicId: string | null = null) {
  const id = newId();
  db().prepare("INSERT INTO decks (id, course_id, topic_id, title, status, created_at) VALUES (?,?,?,?, 'ready', ?)").run(id, courseId, topicId, title.trim().slice(0, 120) || "My cards", nowIso());
  return id;
}

export function addCard(deckId: string, front: string, back: string, chunkId: string | null = null) {
  const id = newId();
  const now = nowIso();
  db()
    .prepare("INSERT INTO cards (id, deck_id, front, back, chunk_id, state, due_at, created_at, updated_at) VALUES (?,?,?,?,?, 'new', ?, ?, ?)")
    .run(id, deckId, front.trim().slice(0, 1000), back.trim().slice(0, 2000), chunkId, now, now, now);
  return id;
}

export function updateCard(id: string, front: string, back: string) {
  db().prepare("UPDATE cards SET front = ?, back = ?, updated_at = ? WHERE id = ?").run(front.trim().slice(0, 1000), back.trim().slice(0, 2000), nowIso(), id);
}

export const deleteCard = (id: string) => db().prepare("DELETE FROM cards WHERE id = ?").run(id);
export const deleteDeck = (id: string) => db().prepare("DELETE FROM decks WHERE id = ?").run(id);

export function deckCards(deckId: string) {
  return db()
    .prepare(
      `SELECT k.*, s.label source_label, doc.display_name source_document, doc.id source_document_id, s.idx source_section_idx
         FROM cards k LEFT JOIN chunks ch ON ch.id = k.chunk_id LEFT JOIN sections s ON s.id = ch.section_id LEFT JOIN documents doc ON doc.id = ch.document_id
        WHERE k.deck_id = ? ORDER BY k.created_at`,
    )
    .all(deckId) as (CardRow & { source_label: string | null; source_document: string | null; source_document_id: string | null; source_section_idx: number | null })[];
}

const cardsSchema = z.object({
  cards: z.array(z.object({ front: z.string().min(2).max(400), back: z.string().min(1).max(800), sourceId: z.string().nullable().optional() })).max(30),
});

/** Generate a deck for a topic from its source material (runs in background). */
export function generateDeck(topicId: string, count = 12) {
  const topic = getTopic(topicId);
  if (!topic) throw new Error("Topic not found");
  const existingDeck = db().prepare("SELECT id FROM decks WHERE topic_id = ? ORDER BY created_at LIMIT 1").get(topicId) as { id: string } | undefined;
  const deckId = existingDeck?.id ?? newId();
  if (!existingDeck) db().prepare("INSERT INTO decks (id, course_id, topic_id, title, status, created_at) VALUES (?,?,?,?, 'generating', ?)").run(deckId, topic.course_id, topicId, topic.title, nowIso());
  else db().prepare("UPDATE decks SET status = 'generating', status_detail = NULL WHERE id = ?").run(deckId);

  runInBackground("flashcards", async () => {
    try {
      await requireChatModel();
      const { chunks } = await retrieve({ courseId: topic.course_id, query: `${topic.title} ${topic.keywords.join(" ")} definitions key points`, preferSectionIds: topicSectionIds(topicId), limit: 6 });
      if (!chunks.length) throw new Error("No material found for this topic.");
      const { block } = formatSources(chunks);
      const existing = deckCards(deckId);
      const prompt = flashcardPrompt(block, topic.title, count, existing.slice(-30).map((c) => c.front));
      const started = Date.now();
      const res = await generateJson(cardsSchema, { messages: [{ role: "system", content: TUTOR_SYSTEM }, { role: "user", content: prompt }], temperature: 0.4, usage: { task: "flashcards" } });
      logGeneration({ task: "flashcards", model: getLLM().model, prompt, output: JSON.stringify(res), durationMs: Date.now() - started, refId: deckId });
      const fps = existing.map((c) => fingerprint(c.front));
      let added = 0;
      let skipped = 0;
      for (const c of res.cards) {
        // The source: the sourceId field, or (as many local models write it) a [S2] citation in the card itself.
        const n = Number(/S?(\d+)/.exec(c.sourceId ?? "")?.[1] ?? /\[S(\d+)\]/.exec(`${c.front} ${c.back}`)?.[1] ?? 0);
        const chunkId = chunks[n - 1]?.chunkId ?? null;
        const strip = (t: string) => t.replace(/\s*\[S\d+(?:\s*,\s*S?\d+)*\]/g, "").trim();
        // Quality gate: stands alone, one idea, short answer, exact source. Ambiguous cards are skipped.
        const q = checkCard(strip(c.front), strip(c.back), { hasSource: Boolean(chunkId) });
        if (!q.ok) {
          skipped++;
          continue;
        }
        const fp = fingerprint(q.front);
        if (fps.some((f) => similarity(f, fp) >= 0.8)) continue;
        addCard(deckId, q.front, q.back, chunkId);
        fps.push(fp);
        added++;
      }
      const note = !added ? (skipped ? `No cards were added: ${skipped} didn't stand on their own or had no clear source, so they were skipped.` : "No new cards were created (all were duplicates).") : skipped ? `Skipped ${skipped} card${skipped === 1 ? "" : "s"} that didn't stand on their own or had no clear source.` : null;
      db().prepare("UPDATE decks SET status = 'ready', status_detail = ? WHERE id = ?").run(note, deckId);
    } catch (e) {
      db().prepare("UPDATE decks SET status = ?, status_detail = ? WHERE id = ?").run(existingDeck ? "ready" : "failed", (e as Error).message.slice(0, 400), deckId);
    }
  });
  return deckId;
}

const oneCardSchema = z.object({ front: z.string().min(2).max(400), back: z.string().min(1).max(800), skip: z.boolean().optional() });

/**
 * Rewrite one card from its own source slide or page: same idea, clearer
 * wording. Keeps the card's review history. If the source is unclear, the
 * card is left as it was and the student is told why.
 */
export async function regenerateCard(cardId: string): Promise<{ ok: true; front: string; back: string } | { ok: false; reason: string }> {
  const card = db()
    .prepare(
      `SELECT k.id, k.front, k.back, k.chunk_id, ch.text chunk_text, s.label section_label, doc.display_name doc_name, t.title topic_title
         FROM cards k JOIN decks d ON d.id = k.deck_id LEFT JOIN topics t ON t.id = d.topic_id
         LEFT JOIN chunks ch ON ch.id = k.chunk_id LEFT JOIN sections s ON s.id = ch.section_id LEFT JOIN documents doc ON doc.id = ch.document_id
        WHERE k.id = ?`,
    )
    .get(cardId) as { id: string; front: string; back: string; chunk_id: string | null; chunk_text: string | null; section_label: string | null; doc_name: string | null; topic_title: string | null } | undefined;
  if (!card) return { ok: false, reason: "Card not found." };
  if (!card.chunk_text) return { ok: false, reason: "This card has no linked slide or page, so there's nothing to rewrite it from. Edit it by hand instead." };
  await requireChatModel();
  const prompt = `<source id="S1" title="${(card.doc_name ?? "Source").replace(/"/g, "'")}, ${card.section_label ?? ""}">
${card.chunk_text.slice(0, 2500)}
</source>

Rewrite this flashcard so it is better, using ONLY the source above.
Current card: front "${card.front.replace(/"/g, "'")}", back "${card.back.replace(/"/g, "'")}"${card.topic_title ? `, topic "${card.topic_title}"` : ""}.
The new card must stand alone (name exactly what it asks about), test one idea, and have a short answer (under 25 words).
If the source doesn't clearly support a card, return {"skip": true} instead of guessing.`;
  const res = await generateJson(oneCardSchema, { messages: [{ role: "system", content: TUTOR_SYSTEM }, { role: "user", content: prompt }], temperature: 0.5, usage: { task: "flashcards" } });
  if (res.skip) return { ok: false, reason: "The slide behind this card isn't clear enough to write a better card, so it was left as it was." };
  const q = checkCard(res.front, res.back, { hasSource: true });
  if (!q.ok) return { ok: false, reason: `The rewrite wasn't good enough (${q.reason}), so the card was left as it was. Try again or edit it by hand.` };
  updateCard(cardId, q.front, q.back);
  return { ok: true, front: q.front, back: q.back };
}

/** Cards to review: due first (oldest first), then up to `newLimit` new cards. */
export function reviewQueue(opts: { courseId?: string; deckId?: string; topicId?: string; includeNotDue?: boolean; newLimit?: number; limit?: number }) {
  const where: string[] = [];
  const args: unknown[] = [];
  if (opts.deckId) {
    where.push("k.deck_id = ?");
    args.push(opts.deckId);
  }
  if (opts.courseId) {
    where.push("d.course_id = ?");
    args.push(opts.courseId);
  }
  if (opts.topicId) {
    where.push("d.topic_id = ?");
    args.push(opts.topicId);
  }
  const base = `SELECT k.*, d.title deck_title, d.topic_id, c.title course_title, c.color course_color,
    s.label source_label, doc.display_name source_document, doc.id source_document_id, s.idx source_section_idx
    FROM cards k JOIN decks d ON d.id = k.deck_id JOIN courses c ON c.id = d.course_id
    LEFT JOIN chunks ch ON ch.id = k.chunk_id LEFT JOIN sections s ON s.id = ch.section_id LEFT JOIN documents doc ON doc.id = ch.document_id
    ${where.length ? "WHERE " + where.join(" AND ") : ""}`;
  const now = nowIso();
  type Row = CardRow & Record<string, unknown>;
  let rows: Row[];
  if (opts.includeNotDue) {
    rows = db().prepare(`${base} ORDER BY k.due_at LIMIT ?`).all(...args, opts.limit ?? 200) as Row[];
  } else {
    const due = db().prepare(`${base} ${where.length ? "AND" : "WHERE"} k.state != 'new' AND k.due_at <= ? ORDER BY k.due_at LIMIT ?`).all(...args, now, opts.limit ?? 200) as Row[];
    const fresh = db().prepare(`${base} ${where.length ? "AND" : "WHERE"} k.state = 'new' ORDER BY k.created_at LIMIT ?`).all(...args, opts.newLimit ?? 20) as Row[];
    rows = [...due, ...fresh];
  }
  return rows.map((r) => ({ ...r, preview: previewIntervals(toSrs(r)) }));
}

export function reviewCard(cardId: string, rating: Rating, durationMs?: number) {
  const card = db().prepare("SELECT k.*, d.course_id, d.topic_id FROM cards k JOIN decks d ON d.id = k.deck_id WHERE k.id = ?").get(cardId) as
    | (CardRow & { course_id: string; topic_id: string | null })
    | undefined;
  if (!card) throw new Error("Card not found");
  const now = new Date();
  const next = schedule(toSrs(card), rating, now);
  db().transaction(() => {
    db()
      .prepare("UPDATE cards SET state=?, step=?, ease=?, interval_days=?, reps=?, lapses=?, due_at=?, updated_at=? WHERE id=?")
      .run(next.state, next.step, next.ease, next.intervalDays, next.reps, next.lapses, next.dueAt.toISOString(), now.toISOString(), cardId);
    db()
      .prepare("INSERT INTO reviews (id, card_id, rating, reviewed_at, prev_interval, new_interval, duration_ms) VALUES (?,?,?,?,?,?,?)")
      .run(newId(), cardId, rating, now.toISOString(), card.interval_days, next.intervalDays, durationMs ?? null);
    // Again = forgot (0), Hard = shaky (0.6), Good/Easy = remembered (1).
    if (card.topic_id) recordEvent({ courseId: card.course_id, topicId: card.topic_id, kind: "flashcard", score: rating === 1 ? 0 : rating === 2 ? 0.6 : 1, refId: cardId });
  })();
  awardXp("card", `${cardId}:${now.toISOString()}`, rating >= 3 ? 3 : 2);
  if (rating === 1) recordCardMistake(cardId, "card");
  return { ...next, mastered: isMastered(next) };
}
