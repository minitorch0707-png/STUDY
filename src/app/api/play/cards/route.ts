import { handle } from "@/lib/api";
import { db } from "@/lib/db";

/** Text flashcards for the arcade games (a deck, or a mix from every deck). */
export const GET = handle((req: Request) => {
  const deck = new URL(req.url).searchParams.get("deck");
  const rows = db()
    .prepare(
      `SELECT k.id, k.front, k.back, d.title deck FROM cards k JOIN decks d ON d.id = k.deck_id
       WHERE k.occlusion IS NULL AND length(k.back) <= 160 ${deck ? "AND k.deck_id = ?" : ""} ORDER BY RANDOM() LIMIT 60`,
    )
    .all(...(deck ? [deck] : []));
  const decks = db().prepare("SELECT d.id, d.title, (SELECT COUNT(*) FROM cards k WHERE k.deck_id = d.id AND k.occlusion IS NULL) n FROM decks d ORDER BY d.created_at DESC").all();
  return Response.json({ cards: rows, decks });
});
