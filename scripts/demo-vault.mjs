// Fills the demo database with a realistic semester (5 courses, ~50 topics,
// files, notes, decks, a recording, study history) so the knowledge map,
// arcade and progress screens show what a busy vault looks like.
// Used by scripts/demo.mjs; never touches a real install.
import { createRequire } from "node:module";
import crypto from "node:crypto";
import path from "node:path";

const require = createRequire(import.meta.url);
const Database = require("better-sqlite3");

const COURSES = [
  { title: "Criminal Law", code: "LAW 101", color: "indigo", topics: ["Mens rea", "Actus reus", "Causation", "Strict liability", "Omissions", "Intention", "Recklessness", "Defences", "Self-defence", "Insanity", "Consent"] },
  { title: "Microeconomics", code: "ECON 1006", color: "emerald", topics: ["Supply and demand", "Elasticity", "Consumer surplus", "Market equilibrium", "Incentives", "Game theory", "Monopoly", "Externalities", "Opportunity cost", "Network effects"] },
  { title: "Biology 101", code: "BIO 101", color: "rose", topics: ["Cells", "DNA", "Protein synthesis", "Neurons", "Evolution", "Natural selection", "Photosynthesis", "Ecosystems", "Hormones", "Genetics"] },
  { title: "Intro Psychology", code: "PSY 100", color: "amber", topics: ["Memory", "Learning", "Motivation", "Perception", "Cognitive biases", "Development", "Personality", "Stress", "Conditioning", "Decision making"] },
  { title: "Computer Science", code: "CS 50", color: "sky", topics: ["Algorithms", "Graphs", "Recursion", "Data structures", "Complexity", "Neural networks", "Search", "Sorting", "Databases", "Networks"] },
];
// Ideas that genuinely connect across courses (shared direction in "meaning space").
const BRIDGES = [
  ["Memory", "Neurons", "Neural networks", "Learning"],
  ["Incentives", "Motivation", "Game theory", "Decision making"],
  ["Graphs", "Network effects", "Networks", "Ecosystems"],
  ["Evolution", "Natural selection", "Genetics", "DNA"],
  ["Intention", "Decision making", "Cognitive biases"],
  ["Conditioning", "Learning", "Hormones"],
];

let DIM = 48;
const id = () => crypto.randomUUID();
const rand = (seed) => {
  let s = seed;
  return () => ((s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296);
};
const r = rand(42);
const unit = () => Array.from({ length: DIM }, () => r() * 2 - 1);
const add = (a, b, w = 1) => a.map((x, i) => x + b[i] * w);
const blob = (v) => {
  const n = Math.hypot(...v) || 1;
  return Buffer.from(new Float32Array(v.map((x) => x / n)).buffer);
};

export function seedVault(dbPath) {
  const db = new Database(dbPath);
  db.pragma("busy_timeout = 20000"); // the app may still be importing the sample files
  const have = db.prepare("SELECT COUNT(*) n FROM courses").get().n;
  if (have >= 4) return db.close();
  // Use the app's embedding model (the map only compares vectors from one model)
  // and the same vector size as any sample files already imported.
  const setting = db.prepare("SELECT value FROM settings WHERE key = 'embeddingModel'").get();
  const model = setting ? JSON.parse(setting.value) : "nomic-embed-text";
  const sized = db.prepare("SELECT length(embedding) b FROM chunks WHERE embedding_model = ? AND embedding IS NOT NULL LIMIT 1").get(model);
  if (sized) DIM = sized.b / 4;
  const now = new Date();
  const iso = (daysAgo = 0) => new Date(now.getTime() - daysAgo * 86400000).toISOString();
  const bridgeVec = new Map(BRIDGES.map((b) => [b, unit()]));
  const tx = db.transaction(() => {
    for (const [ci, c] of COURSES.entries()) {
      let courseId = db.prepare("SELECT id FROM courses WHERE title = ?").get(c.title)?.id;
      if (!courseId) {
        courseId = id();
        db.prepare("INSERT INTO courses (id, title, code, color, created_at, updated_at) VALUES (?,?,?,?,?,?)").run(courseId, c.title, c.code, c.color, iso(40 - ci), iso(ci));
      }
      if (db.prepare("SELECT COUNT(*) n FROM topics WHERE course_id = ?").get(courseId).n >= 6) continue;
      const courseVec = unit();
      const files = [0, 1, 2].map((k) => {
        const docId = id();
        const name = k === 2 ? `Week ${k + 4} lecture recording` : `Week ${k + 1} ${["slides", "reading", ""][k]}`.trim();
        db.prepare("INSERT INTO documents (id, course_id, stored_name, original_name, display_name, ext, size, sha256, status, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?, 'ready', ?, ?)").run(
          docId, courseId, `${docId}.pdf`, `${name}.pdf`, name, k === 2 ? "md" : k === 0 ? "pptx" : "pdf", 1000, crypto.randomBytes(16).toString("hex"), iso(30 - k * 7), iso(30 - k * 7),
        );
        if (k === 2) db.prepare("INSERT INTO recordings (id, course_id, title, source, status, duration_s, document_id, created_at, updated_at) VALUES (?,?,?, 'mic', 'saved', 3120, ?, ?, ?)").run(id(), courseId, name, docId, iso(10), iso(10));
        return docId;
      });
      c.topics.forEach((title, ti) => {
        const topicId = id();
        db.prepare("INSERT INTO topics (id, course_id, title, ord, importance, summary, created_at) VALUES (?,?,?,?,?,?,?)").run(topicId, courseId, title, ti, 1 + (ti % 3), `${title}: a key idea in ${c.title}.`, iso(25));
        let v = add(courseVec, unit(), 0.55);
        for (const b of BRIDGES) if (b.includes(title)) v = add(v, bridgeVec.get(b), 1.4);
        const doc = files[ti % 3];
        const secId = id();
        db.prepare("INSERT INTO sections (id, document_id, idx, label, title, content) VALUES (?,?,?,?,?,?)").run(secId, doc, ti, `Slide ${ti + 1}`, title, `${title} explained.`);
        db.prepare("INSERT INTO topic_sections (topic_id, section_id) VALUES (?,?)").run(topicId, secId);
        const chunkId = id();
        const text = `${title}: ${c.title} lecture notes. ${title} is introduced with a worked example, the key definition and how it connects to the rest of week ${(ti % 3) + 1}.`;
        db.prepare("UPDATE sections SET content = ? WHERE id = ?").run(text, secId);
        db.prepare("INSERT INTO chunks (id, course_id, document_id, section_id, ord, text, embedding, embedding_model) VALUES (?,?,?,?,?,?,?,?)").run(chunkId, courseId, doc, secId, 0, text, blob(v), model);
        // Study history → varied mastery colours on the map.
        const skill = [0.92, 0.65, 0.3, null][(ti * 7 + ci) % 4];
        if (skill !== null)
          for (let k = 0; k < 5; k++)
            db.prepare("INSERT INTO learning_events (id, course_id, topic_id, kind, score, ref_id, created_at) VALUES (?,?,?, 'quiz', ?, ?, ?)").run(id(), courseId, topicId, Math.max(0, Math.min(1, skill + (r() - 0.5) * 0.2)), id(), iso(k * 2 + ti % 5));
        if (ti % 3 === 0) db.prepare("INSERT INTO notes (id, course_id, topic_id, title, content, kind, created_at, updated_at) VALUES (?,?,?,?,?, 'auto', ?, ?)").run(id(), courseId, topicId, `${title} notes`, `## ${title}\n\n- Key points about ${title.toLowerCase()}.`, iso(5), iso(5));
        if (ti % 4 === 1) {
          const deckId = id();
          db.prepare("INSERT INTO decks (id, course_id, topic_id, title, status, created_at) VALUES (?,?,?,?, 'ready', ?)").run(deckId, courseId, topicId, `${title} flashcards`, iso(6));
          for (let k = 0; k < 5; k++)
            db.prepare("INSERT INTO cards (id, deck_id, front, back, chunk_id, state, due_at, created_at, updated_at) VALUES (?,?,?,?,?, 'new', ?, ?, ?)").run(id(), deckId, `${title}: question ${k + 1}`, `Answer ${k + 1} about ${title.toLowerCase()}`, chunkId, iso(0), iso(6), iso(6));
        }
      });
    }
    // A few weeks of earned XP (level 4: Neon, Gravity and Aurora unlocked, shades still to earn).
    const day = (d) => iso(d).slice(0, 10);
    for (let d = 1; d <= 13; d++) db.prepare("INSERT OR IGNORE INTO xp_events (id, kind, ref_id, amount, day, created_at) VALUES (?, 'lesson', ?, 50, ?, ?)").run(id(), `demo-${d}`, day(d), iso(d));
  });
  tx();
  db.close();
}

if (import.meta.url === `file://${process.argv[1]}`) seedVault(path.resolve(process.argv[2]));
