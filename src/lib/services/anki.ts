import "server-only";
import Database from "better-sqlite3";
import AnkiExport from "anki-apkg-export";
import { db } from "@/lib/db";
import { deckCards } from "./flashcards";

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

export async function exportDeckToAnki(deckId: string): Promise<{ filename: string; data: Uint8Array } | null> {
  const deck = db()
    .prepare("SELECT d.title, c.title course FROM decks d JOIN courses c ON c.id = d.course_id WHERE d.id = ?")
    .get(deckId) as { title: string; course: string } | undefined;
  if (!deck) return null;
  const apkg = await AnkiExport.create(`${deck.course}::${deck.title}`, { sql });
  try {
    const tag = deck.course.replace(/\s+/g, "_").slice(0, 40);
    for (const c of deckCards(deckId)) apkg.addCard(cardToAnkiHtml(c.front), cardToAnkiHtml(c.back), { noteId: c.id, tags: ["LectureLab", tag] });
    const data = (await apkg.save()) as Uint8Array;
    return { filename: `${deck.title.replace(/[^\w\- ]+/g, "").trim() || "deck"}.apkg`, data };
  } finally {
    apkg.close();
  }
}
