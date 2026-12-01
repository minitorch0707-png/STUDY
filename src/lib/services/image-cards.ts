import "server-only";
import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { DATA_DIR, db, newId, nowIso } from "@/lib/db";
import { addCard } from "./flashcards";

/**
 * Image flashcards ("hide the label", like Anki's Image Occlusion): the student
 * uploads a diagram and draws boxes over its labels. Each box becomes a card
 * that hides that label and asks what's underneath. Stored on this computer.
 */
const dir = () => path.join(DATA_DIR, "card-images");
const TYPES: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "gif" };

export const boxesSchema = z
  .array(z.object({ x: z.number().min(0).max(1), y: z.number().min(0).max(1), w: z.number().min(0.005).max(1), h: z.number().min(0.005).max(1), label: z.string().max(200).default("") }))
  .min(1)
  .max(40);
export type Occlusion = { image: string; boxes: { x: number; y: number; w: number; h: number }[]; target: number };

export function createImageCards(deckId: string, file: { data: Buffer; mime: string }, boxes: z.infer<typeof boxesSchema>, size: { width?: number; height?: number } = {}) {
  if (!db().prepare("SELECT 1 FROM decks WHERE id = ?").get(deckId)) throw new Error("Deck not found");
  const ext = TYPES[file.mime];
  if (!ext) throw new Error("Use a PNG, JPG, WebP or GIF picture.");
  if (file.data.length > 15 * 1024 * 1024) throw new Error("That picture is over 15 MB.");
  const id = newId();
  fs.mkdirSync(dir(), { recursive: true });
  fs.writeFileSync(path.join(dir(), `${id}.${ext}`), file.data);
  db()
    .prepare("INSERT INTO card_images (id, deck_id, file, mime, width, height, created_at) VALUES (?,?,?,?,?,?,?)")
    .run(id, deckId, `${id}.${ext}`, file.mime, size.width ?? null, size.height ?? null, nowIso());
  const geometry = boxes.map(({ x, y, w, h }) => ({ x, y, w, h }));
  const ids: string[] = [];
  const setOcc = db().prepare("UPDATE cards SET occlusion = ? WHERE id = ?");
  db().transaction(() => {
    boxes.forEach((b, i) => {
      const cardId = addCard(deckId, `What's under box ${i + 1}?`, b.label.trim() || `Box ${i + 1}`);
      setOcc.run(JSON.stringify({ image: id, boxes: geometry, target: i } satisfies Occlusion), cardId);
      ids.push(cardId);
    });
  })();
  return { imageId: id, cardIds: ids };
}

export function cardImage(id: string) {
  const r = db().prepare("SELECT file, mime FROM card_images WHERE id = ?").get(id) as { file: string; mime: string } | undefined;
  if (!r) return null;
  const p = path.join(dir(), path.basename(r.file));
  return fs.existsSync(p) ? { path: p, mime: r.mime, file: r.file } : null;
}

export function parseOcclusion(json: string | null | undefined): Occlusion | null {
  if (!json) return null;
  try {
    const o = JSON.parse(json) as Occlusion;
    return o && typeof o.image === "string" && Array.isArray(o.boxes) ? o : null;
  } catch {
    return null;
  }
}
