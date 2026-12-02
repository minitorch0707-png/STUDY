import fs from "node:fs";
import path from "node:path";
import { handle } from "@/lib/api";
import { DATA_DIR, db } from "@/lib/db";
import { getSettings } from "@/lib/settings";

function sizeOf(p: string): { bytes: number; count: number } {
  try {
    const st = fs.statSync(p);
    if (st.isFile()) return { bytes: st.size, count: 1 };
    let bytes = 0;
    let count = 0;
    for (const e of fs.readdirSync(p)) {
      const r = sizeOf(path.join(p, e));
      bytes += r.bytes;
      count += r.count;
    }
    return { bytes, count };
  } catch {
    return { bytes: 0, count: 0 };
  }
}

/** Where LectureLab keeps things (sizes and counts only, never contents). */
export const GET = handle(() => {
  const s = getSettings();
  const n = (table: string) => {
    try {
      return (db().prepare(`SELECT COUNT(*) n FROM ${table}`).get() as { n: number }).n;
    } catch {
      return 0;
    }
  };
  const dbSize = ["lecturelab.db", "lecturelab.db-wal"].reduce((a, f) => a + sizeOf(path.join(DATA_DIR, f)).bytes, 0);
  const uploads = sizeOf(path.join(DATA_DIR, "uploads"));
  const models = sizeOf(path.join(DATA_DIR, "models"));
  const parts = [
    { name: "Database", what: "Courses, extracted text, topics, lessons, chats, notes, flashcards, quizzes, mistakes, grades, dates, progress", bytes: dbSize },
    { name: "Your files", what: "Copies of the slides, PDFs, documents and photos you uploaded", bytes: uploads.bytes, count: uploads.count },
    { name: "Voice & speech models", what: "Downloaded once for Listen and lecture recording", bytes: models.bytes },
  ];
  const records = [
    ["courses", "courses"],
    ["files", "documents"],
    ["topics", "topics"],
    ["notes", "notes"],
    ["flashcards", "cards"],
    ["chats", "chats"],
    ["mistakes", "mistakes"],
    ["grades", "grade_items"],
  ].map(([name, table]) => ({ name, count: n(table) }));
  const leaves = [
    { what: "App updates", when: "a version check when the app starts", to: "GitHub (no personal data)" },
    { what: "One-time downloads", when: "AI models, the voice and speech models, when you set them up", to: "Ollama / Hugging Face" },
    { what: "Topic titles", when: "only if you press “Find videos & explainers”", to: "YouTube / Wikipedia" },
    ...(s.voiceProvider === "elevenlabs" && s.elevenlabsKey ? [{ what: "Sentences being read aloud", when: "because you turned on ElevenLabs premium voices", to: "ElevenLabs" }] : []),
    ...(s.aiProvider === "openai-compatible" ? [{ what: "Your questions and course excerpts", when: "because you chose an online AI provider in Settings", to: s.openaiBaseUrl }] : []),
  ];
  return Response.json({ folder: DATA_DIR, parts, records, leaves });
});
