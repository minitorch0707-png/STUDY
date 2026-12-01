import "server-only";
import Database from "better-sqlite3";
import AnkiExport from "anki-apkg-export";
import { db } from "@/lib/db";
import fs from "node:fs";
import { deckCards } from "./flashcards";
import { cardImage, parseOcclusion, type Occlusion } from "./image-cards";

/**
 * Export a deck as an Anki package (.apkg) so students can keep studying in
 * Anki, AnkiDroid or AnkiMobile. Uses anki-apkg-export (MIT) for the Anki file
 * format, running on the app's own SQLite engine (better-sqlite3) instead of
 * its bundled WebAssembly one, which doesn't load inside the app's server.
 * Everything happens on this computer.
 */

/** The small part of the sql.js API the exporter uses, backed by better-sqlite3. */
class SqlJsCompatibleDatabase {
  private db = new Database(":memory:");
  run(sql: string, params?: unknown[]) {
    if (!params) this.db.exec(sql);
    else this.db.prepare(sql).run(...(params as never[]));
    return this;
  }
  prepare(sql: string) {
    const st = this.db.prepare(sql);
    return { getAsObject: (params?: unknown[]) => (st.get(...((params ?? []) as never[])) as Record<string, unknown>) ?? {}, free: () => {} };
  }
  export(): Uint8Array {
    return new Uint8Array(this.db.serialize());
  }
  close() {
    this.db.close();
  }
}
const sql = { Database: SqlJsCompatibleDatabase } as unknown as NonNullable<Parameters<typeof AnkiExport.create>[1]>["sql"];

/** Cards are stored as Markdown-ish text; Anki shows HTML, so escape and keep line breaks. */
export const cardToAnkiHtml = (s: string) =>
  s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\*\*(.+?)\*\*/g, "<b>$1</b>")
    .replace(/\s*\[S\d+(?:\s*,\s*S?\d+)*\]/g, "")
    .replace(/\n/g, "<br>")
    .trim();

function occlusionHtml(file: string, occ: Occlusion, reveal: boolean) {
  const pct = (n: number) => `${(n * 100).toFixed(2)}%`;
  const boxes = occ.boxes
    .map((b, i) => {
      if (reveal && i === occ.target) return `<div style="position:absolute;left:${pct(b.x)};top:${pct(b.y)};width:${pct(b.w)};height:${pct(b.h)};border:3px solid #207354;border-radius:4px"></div>`;
      const target = i === occ.target;
      return `<div style="position:absolute;left:${pct(b.x)};top:${pct(b.y)};width:${pct(b.w)};height:${pct(b.h)};background:${target ? "#E8590C" : "#2446D8"};border-radius:4px;opacity:${target ? 1 : 0.85}"></div>`;
    })
    .join("");
  return `<div style="position:relative;display:inline-block;max-width:100%"><img src="${file}" style="display:block;max-width:100%">${boxes}</div>`;
}

export async function exportDeckToAnki(deckId: string): Promise<{ filename: string; data: Uint8Array } | null> {
  const deck = db()
    .prepare("SELECT d.title, c.title course FROM decks d JOIN courses c ON c.id = d.course_id WHERE d.id = ?")
    .get(deckId) as { title: string; course: string } | undefined;
  if (!deck) return null;
  const apkg = await AnkiExport.create(`${deck.course}::${deck.title}`, { sql });
  try {
    const tag = deck.course.replace(/\s+/g, "_").slice(0, 40);
    const media = new Set<string>();
    for (const c of deckCards(deckId) as (ReturnType<typeof deckCards>[number] & { occlusion?: string | null })[]) {
      const occ = parseOcclusion(c.occlusion);
      const img = occ ? cardImage(occ.image) : null;
      if (occ && img) {
        // Image cards: the picture with boxes drawn over the labels (plain HTML/CSS, works in every Anki app).
        if (!media.has(img.file)) {
          apkg.addMedia(img.file, fs.readFileSync(img.path));
          media.add(img.file);
        }
        apkg.addCard(occlusionHtml(img.file, occ, false), occlusionHtml(img.file, occ, true) + `<p>${cardToAnkiHtml(c.back)}</p>`, { noteId: c.id, tags: ["LectureLab", tag, "image"] });
      } else apkg.addCard(cardToAnkiHtml(c.front), cardToAnkiHtml(c.back), { noteId: c.id, tags: ["LectureLab", tag] });
    }
    const data = (await apkg.save()) as Uint8Array;
    return { filename: `${deck.title.replace(/[^\w\- ]+/g, "").trim() || "deck"}.apkg`, data };
  } finally {
    apkg.close();
  }
}
