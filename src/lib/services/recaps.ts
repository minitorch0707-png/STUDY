import crypto from "node:crypto";
import { db, newId, nowIso, parseJson } from "@/lib/db";
import { speak, type VoiceId } from "./tts";

/**
 * Recap Library: saved two-voice audio recaps, one per topic. A recap is
 * written once from the topic's lesson and kept, so replaying is instant and
 * works offline. If the lesson changes later, the recap is marked out of date
 * (with a Rebuild button) rather than silently changed.
 */
export interface RecapLine {
  host: "A" | "B";
  text: string;
}
export const HOST_VOICE: Record<"A" | "B", VoiceId> = { A: "af_heart", B: "am_michael" };

export const lessonHash = (content: string) => crypto.createHash("sha256").update(content).digest("hex").slice(0, 16);

export function getRecap(topicId: string) {
  const r = db().prepare("SELECT * FROM recaps WHERE topic_id = ?").get(topicId) as { id: string; lines: string; lesson_hash: string; title: string; created_at: string } | undefined;
  return r ? { ...r, lines: parseJson<RecapLine[]>(r.lines, []) } : null;
}

export function saveRecap(topicId: string, courseId: string, title: string, lines: RecapLine[], hash: string) {
  lines = lines.map((l) => ({ ...l, text: l.text.replace(/\s*\[S\d+(?:\s*,\s*S?\d+)*\]/g, "").trim() }));
  const now = nowIso();
  db()
    .prepare(
      `INSERT INTO recaps (id, topic_id, course_id, title, lines, lesson_hash, created_at) VALUES (?,?,?,?,?,?,?)
       ON CONFLICT(topic_id) DO UPDATE SET title = excluded.title, lines = excluded.lines, lesson_hash = excluded.lesson_hash, created_at = excluded.created_at`,
    )
    .run(newId(), topicId, courseId, title, JSON.stringify(lines), hash, now);
}

/** Everything in the library, grouped by course in teaching order, with an "out of date" flag. */
export function recapLibrary() {
  const rows = db()
    .prepare(
      `SELECT r.id, r.topic_id, r.title, r.lines, r.lesson_hash, r.created_at, t.ord, c.id course_id, c.title course_title, c.code course_code, c.color course_color,
              (SELECT content FROM lessons l WHERE l.topic_id = r.topic_id ORDER BY l.created_at DESC LIMIT 1) lesson
         FROM recaps r JOIN topics t ON t.id = r.topic_id JOIN courses c ON c.id = r.course_id
        ORDER BY c.title, t.ord`,
    )
    .all() as { id: string; topic_id: string; title: string; lines: string; lesson_hash: string; created_at: string; ord: number; course_id: string; course_title: string; course_code: string | null; course_color: string; lesson: string | null }[];
  // Topics with a finished lesson but no recap yet: one click to make.
  const ready = db()
    .prepare(
      `SELECT t.id topic_id, t.title, c.id course_id FROM topics t JOIN courses c ON c.id = t.course_id
        WHERE EXISTS (SELECT 1 FROM lessons l WHERE l.topic_id = t.id AND l.status = 'complete') AND NOT EXISTS (SELECT 1 FROM recaps r WHERE r.topic_id = t.id)
        ORDER BY c.title, t.ord LIMIT 50`,
    )
    .all() as { topic_id: string; title: string; course_id: string }[];
  return {
    recaps: rows.map(({ lesson, lines, ...r }) => {
      const ls = parseJson<RecapLine[]>(lines, []).map((l) => ({ ...l, text: l.text.replace(/\s*\[S\d+(?:\s*,\s*S?\d+)*\]/g, "").trim() }));
      const words = ls.reduce((a, l) => a + l.text.split(/\s+/).length, 0);
      return { ...r, lines: ls, minutes: Math.max(1, Math.round(words / 150)), stale: lesson != null && lessonHash(lesson) !== r.lesson_hash };
    }),
    ready,
  };
}

/** Plain-text transcript (who said what), for reading or sharing. */
export function recapTranscript(title: string, lines: RecapLine[]) {
  return `${title}\n\n${lines.map((l) => `${l.host === "A" ? "Host A" : "Host B"}: ${l.text}`).join("\n\n")}\n`;
}

/** Render the whole recap to one WAV (voice pack must be installed). Lines are spoken one at a time. */
export async function renderRecapWav(lines: RecapLine[]) {
  const parts: Buffer[] = [];
  let rate = 24000;
  for (const l of lines) {
    const wav = await speak(l.text, HOST_VOICE[l.host]);
    rate = wav.readUInt32LE(24);
    parts.push(wav.subarray(44));
    parts.push(Buffer.alloc(Math.round(rate * 0.35) * 2)); // a short pause between speakers
  }
  const data = Buffer.concat(parts);
  const h = Buffer.alloc(44);
  h.write("RIFF", 0);
  h.writeUInt32LE(36 + data.length, 4);
  h.write("WAVE", 8);
  h.write("fmt ", 12);
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20);
  h.writeUInt16LE(1, 22);
  h.writeUInt32LE(rate, 24);
  h.writeUInt32LE(rate * 2, 28);
  h.writeUInt16LE(2, 32);
  h.writeUInt16LE(16, 34);
  h.write("data", 36);
  h.writeUInt32LE(data.length, 40);
  return Buffer.concat([h, data]);
}
