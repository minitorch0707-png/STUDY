import { z } from "zod";
import { body, handle } from "@/lib/api";
import { db, newId, nowIso } from "@/lib/db";
import { awardXp, xpSummary } from "@/lib/services/xp";

/** Save an arcade result, award XP once per game (by its id), return the best score. */
export const POST = handle(async (req: Request) => {
  const b = await body(req, z.object({ id: z.string().min(8).max(64), game: z.enum(["blitz", "match", "gravity", "source", "boss", "confidence", "timeline", "truths"]), deckId: z.string().nullable().optional(), score: z.number().int().min(0).max(1_000_000), detail: z.string().max(200).optional() }));
  const exists = db().prepare("SELECT 1 FROM game_scores WHERE id = ?").get(b.id);
  if (!exists) db().prepare("INSERT INTO game_scores (id, game, deck_id, score, detail, created_at) VALUES (?,?,?,?,?,?)").run(b.id, b.game, b.deckId ?? null, b.score, b.detail ?? null, nowIso());
  const xp = b.game === "match" ? Math.min(60, Math.max(5, Math.round(b.score / 100))) : Math.min(60, Math.round(b.score / 100));
  const awarded = awardXp("game", b.id, xp);
  // Match: lower time is better, stored as points (higher is better) by the client.
  const best = (db().prepare("SELECT MAX(score) s FROM game_scores WHERE game = ? AND COALESCE(deck_id, '') = COALESCE(?, '')").get(b.game, b.deckId ?? null) as { s: number }).s;
  return Response.json({ best, newBest: best === b.score, xp: awarded ? xp : 0, summary: xpSummary(), id: newId() });
});
