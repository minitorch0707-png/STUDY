import fs from "node:fs";
import JSZip from "jszip";
import { db } from "@/lib/db";
import { filePath } from "./documents";

/**
 * Portable vault: a course as a plain ZIP you can open in Finder/Explorer.
 *   README.md          start here (topics, notes and files, all linked)
 *   manifest.json      versioned list of what's inside, with stable IDs
 *   notes/*.md         your notes as ordinary Markdown (works in Obsidian)
 *   sources/*          copies of your slides and PDFs (optional)
 *   practice/*.csv     your flashcards
 * Chats, grades and model settings are left out. It's a snapshot: later
 * changes stay with whichever copy you edit.
 */
export const EXPORT_VERSION = 1;

const slug = (s: string) =>
  s
    .normalize("NFKD")
    .replace(/[^\w\s.-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .slice(0, 60) || "untitled";
const short = (id: string) => id.replace(/-/g, "").slice(0, 6);
const csv = (v: string) => `"${v.replace(/"/g, '""')}"`;

interface Course {
  id: string;
  title: string;
  code: string | null;
  semester: string | null;
}

export function exportPreview(courseId: string) {
  const d = db();
  const course = d.prepare("SELECT id, title, code, semester FROM courses WHERE id = ?").get(courseId) as Course | undefined;
  if (!course) throw new Error("Course not found");
  const count = (sql: string) => (d.prepare(sql).get(courseId) as { n: number }).n;
  const bytes = (d.prepare("SELECT COALESCE(SUM(size), 0) n FROM documents WHERE course_id = ?").get(courseId) as { n: number }).n;
  return {
    course,
    notes: count("SELECT COUNT(*) n FROM notes WHERE course_id = ?"),
    topics: count("SELECT COUNT(*) n FROM topics WHERE course_id = ?"),
    files: count("SELECT COUNT(*) n FROM documents WHERE course_id = ?"),
    fileBytes: bytes,
    cards: count("SELECT COUNT(*) n FROM cards k JOIN decks x ON x.id = k.deck_id WHERE x.course_id = ? AND k.occlusion IS NULL"),
  };
}

export async function exportCourse(courseId: string, opts: { attachments: boolean }) {
  const d = db();
  const { course } = exportPreview(courseId);
  const zip = new JSZip();
  const taken = new Set<string>();
  const unique = (dir: string, base: string, ext: string, id: string) => {
    let name = `${dir}/${slug(base)}${ext}`;
    if (taken.has(name.toLowerCase())) name = `${dir}/${slug(base)}-${short(id)}${ext}`;
    taken.add(name.toLowerCase());
    return name;
  };

  // Sources
  const docs = d.prepare("SELECT id, course_id, stored_name, display_name, ext, size, sha256 FROM documents WHERE course_id = ? ORDER BY created_at").all(courseId) as {
    id: string;
    course_id: string;
    stored_name: string;
    display_name: string;
    ext: string;
    size: number;
    sha256: string;
  }[];
  const docPath = new Map<string, string | null>();
  for (const doc of docs) {
    let p: string | null = null;
    if (opts.attachments) {
      const src = filePath(doc);
      if (fs.existsSync(src)) {
        p = unique("sources", doc.display_name.replace(new RegExp(`\\.${doc.ext}$`, "i"), ""), `.${doc.ext}`, doc.id);
        zip.file(p, fs.readFileSync(src));
      }
    }
    docPath.set(doc.id, p);
  }

  // Notes, each linking to the files its topic came from.
  const topicDocs = d.prepare("SELECT DISTINCT s.document_id id FROM topic_sections ts JOIN sections s ON s.id = ts.section_id WHERE ts.topic_id = ?");
  const notes = d.prepare("SELECT n.id, n.title, n.content, n.topic_id, t.title topic, n.updated_at FROM notes n LEFT JOIN topics t ON t.id = n.topic_id WHERE n.course_id = ? ORDER BY n.updated_at").all(courseId) as {
    id: string;
    title: string;
    content: string;
    topic_id: string | null;
    topic: string | null;
    updated_at: string;
  }[];
  const notePaths: { id: string; path: string; title: string; topic: string | null }[] = [];
  for (const n of notes) {
    const p = unique("notes", n.title, ".md", n.id);
    const links = n.topic_id
      ? (topicDocs.all(n.topic_id) as { id: string }[])
          .map((x) => docPath.get(x.id))
          .filter((x): x is string => !!x)
          .map((x) => `- [${x.split("/").pop()}](<../${x}>)`)
      : [];
    const front = ["---", `id: ${n.id}`, `course: ${JSON.stringify(course.title)}`, n.topic ? `topic: ${JSON.stringify(n.topic)}` : null, `updated: ${n.updated_at}`, "---", ""].filter((x) => x !== null).join("\n");
    zip.file(p, `${front}\n# ${n.title}\n\n${n.content.replace(/^# .*\n+/, "")}\n${links.length ? `\n## Sources\n\n${links.join("\n")}\n` : ""}`);
    notePaths.push({ id: n.id, path: p, title: n.title, topic: n.topic });
  }

  // Practice: flashcards as CSV (opens in Excel/Numbers, imports into most card apps).
  const cards = d.prepare("SELECT k.id, k.front, k.back, x.title deck FROM cards k JOIN decks x ON x.id = k.deck_id WHERE x.course_id = ? AND k.occlusion IS NULL ORDER BY x.created_at, k.created_at").all(courseId) as {
    id: string;
    front: string;
    back: string;
    deck: string;
  }[];
  if (cards.length) zip.file("practice/flashcards.csv", "﻿deck,front,back,id\n" + cards.map((c) => [c.deck, c.front, c.back, c.id].map(csv).join(",")).join("\n") + "\n");

  const topics = d.prepare("SELECT id, title, summary FROM topics WHERE course_id = ? ORDER BY ord").all(courseId) as { id: string; title: string; summary: string | null }[];
  const manifest = {
    format: "lecturelab-course",
    version: EXPORT_VERSION,
    exportedAt: new Date().toISOString(),
    course,
    topics: topics.map((t) => ({ id: t.id, title: t.title })),
    documents: docs.map((x) => ({ id: x.id, name: x.display_name, ext: x.ext, size: x.size, sha256: x.sha256, path: docPath.get(x.id) })),
    notes: notePaths.map((n) => ({ id: n.id, title: n.title, path: n.path })),
    flashcards: cards.length ? { count: cards.length, path: "practice/flashcards.csv" } : null,
    excluded: ["tutor chats", "grades", "model settings", ...(opts.attachments ? [] : ["attachments"])],
  };
  zip.file("manifest.json", JSON.stringify(manifest, null, 2));

  const readme = [
    `# ${course.code ? `${course.code} · ` : ""}${course.title}`,
    "",
    `Exported from LectureLab on ${new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}. Notes are ordinary Markdown files; you can open this folder in Obsidian or any text editor.`,
    "",
    "## Topics",
    "",
    ...topics.map((t) => {
      const note = notePaths.find((n) => n.topic === t.title);
      const summary = t.summary?.replace(/\s*\[S\d+(?:\s*,\s*S?\d+)*\]/g, "").trim();
      return `- ${note ? `[${t.title}](<${note.path}>)` : t.title}${summary ? `: ${summary}` : ""}`;
    }),
    "",
    "## Notes",
    "",
    ...(notePaths.length ? notePaths.map((n) => `- [${n.title}](<${n.path}>)`) : ["(none yet)"]),
    "",
    "## Files",
    "",
    ...(docs.length ? docs.map((x) => (docPath.get(x.id) ? `- [${x.display_name}](<${docPath.get(x.id)}>)` : `- ${x.display_name} (not included)`)) : ["(none)"]),
    "",
    cards.length ? `## Practice\n\n- [${cards.length} flashcards](<practice/flashcards.csv>)\n` : "",
  ].join("\n");
  zip.file("README.md", readme);

  const buf = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE", compressionOptions: { level: 6 } });
  return { buf, name: `${slug(course.code || course.title)}-lecturelab.zip` };
}

/**
 * "Share quiz pack" for classmates: questions and answers only (no slides,
 * notes, recordings or grades). A small JSON file anyone can open offline.
 */
export function quizPack(courseId: string) {
  const { course } = exportPreview(courseId);
  const cards = db()
    .prepare("SELECT k.front, k.back, x.title deck FROM cards k JOIN decks x ON x.id = k.deck_id WHERE x.course_id = ? AND k.occlusion IS NULL ORDER BY x.created_at, k.created_at")
    .all(courseId) as { front: string; back: string; deck: string }[];
  return {
    pack: { format: "lecturelab-quiz-pack", version: 1, title: `${course.code ? `${course.code} · ` : ""}${course.title}`, createdAt: new Date().toISOString(), cards },
    name: `${slug(course.code || course.title)}-quiz-pack.json`,
  };
}
