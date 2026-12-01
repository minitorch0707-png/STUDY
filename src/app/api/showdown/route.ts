import { z } from "zod";
import { renderSVG } from "uqr";
import { body, handle, HttpError } from "@/lib/api";
import { db } from "@/lib/db";
import { currentRoom, startRoom, stopRoom } from "@/lib/showdown/room";

/** Host controls for Study Showdown (on this computer only, like the rest of the app). */
export const GET = handle(() => {
  const room = currentRoom();
  if (!room) return Response.json({ room: null });
  const view = room.hostView();
  return Response.json({ room: { ...view, qr: view.links[0] ? renderSVG(view.links[0], { border: 1 }) : null } });
});

export const POST = handle(async (req: Request) => {
  const b = await body(req, z.object({ action: z.enum(["start", "begin", "next", "reveal", "end", "kick"]), deckId: z.string().max(64).nullable().optional(), count: z.number().int().min(3).max(30).optional(), playerId: z.string().max(64).optional() }));
  if (b.action === "start") {
    const cards = db()
      .prepare(`SELECT k.front, k.back FROM cards k JOIN decks d ON d.id = k.deck_id WHERE k.occlusion IS NULL AND length(k.back) <= 200 ${b.deckId ? "AND d.id = ?" : ""} ORDER BY RANDOM() LIMIT 200`)
      .all(...(b.deckId ? [b.deckId] : [])) as { front: string; back: string }[];
    const title = b.deckId ? ((db().prepare("SELECT title FROM decks WHERE id = ?").get(b.deckId) as { title: string } | undefined)?.title ?? "Study Showdown") : "Study Showdown";
    try {
      await startRoom(title, cards.map((c) => ({ front: c.front.replace(/\*\*/g, ""), back: c.back.replace(/\*\*/g, "").replace(/\s*\[S\d+(?:\s*,\s*S?\d+)*\]/g, "") })), b.count ?? 10);
    } catch (e) {
      throw new HttpError(400, (e as Error).message);
    }
    return GET();
  }
  const room = currentRoom();
  if (!room) throw new HttpError(409, "No room is open.");
  if (b.action === "begin") room.start();
  if (b.action === "next") room.next();
  if (b.action === "reveal") room.reveal();
  if (b.action === "kick" && b.playerId) room.kick(b.playerId);
  if (b.action === "end") {
    stopRoom();
    return Response.json({ room: null });
  }
  return GET();
});
