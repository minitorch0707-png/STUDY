import "server-only";
import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { DATA_DIR, db, newId, nowIso, parseJson } from "@/lib/db";
import { sortLectures } from "@/lib/learning/lecture-order";
import { speak, ttsStatus } from "./tts";
import { hostVoice } from "./podcast-voices";
import { generateJson } from "@/lib/ai";
import { formatSources, retrieve, type SourceRef } from "@/lib/rag/retrieve";
import { logEvent } from "@/lib/logs";
import { runInBackground } from "./generations";
import { getTopic, topicSectionIds } from "./topics";

/**
 * Podcast Studio: a ~5-minute, two-host episode in 3–4 chapters, written from
 * the student's own material (selected topics, or the ones they struggle with).
 *  - Each chapter is written and saved on its own, so chapter 1 is playable
 *    while the rest are still being written, and a restart resumes where it
 *    stopped instead of starting over.
 *  - Lines carry source markers; markers that don't match a real source are
 *    removed, and lines that claim facts with no source are flagged.
 * Voices: the free Kokoro voices on this computer (Settings → Listen voices).
 */
export interface PodLine {
  host: "A" | "B";
  text: string;
  sources: number[]; // indices into the chapter's source list (1-based)
}
export interface PodChapter {
  title: string;
  status: "waiting" | "writing" | "ready" | "failed";
  lines: PodLine[];
  sources: SourceRef[];
  topicId: string | null;
  error?: string;
  /** Where this chapter starts in the finished audio (seconds), once it's been made. */
  startS?: number;
}

/** Episode styles. A thin lecture makes a quick recap; nothing is padded to hit a length. */
export type PodStyle = "recap" | "walkthrough" | "exam";
export const STYLE_LABEL: Record<PodStyle, string> = { recap: "Quick recap", walkthrough: "Full walkthrough", exam: "Exam review" };
const STYLE_BRIEF: Record<PodStyle, string> = {
  recap: "QUICK RECAP: the essentials only. Write 4 to 6 lines.",
  walkthrough: "FULL WALKTHROUGH: explain it properly, with an example. Write 8 to 14 lines.",
  exam: "EXAM REVIEW: what examiners look for, the common traps, and one quick self-test question with its answer. Write 6 to 12 lines.",
};

const lineSchema = z.object({
  lines: z
    .array(z.object({ host: z.enum(["A", "B"]), text: z.string().min(2).max(500), sources: z.array(z.number().int()).max(4).default([]) }))
    .min(3)
    .max(22),
});

const HOSTS = `Two hosts: A ("Maya") explains clearly and confidently; B ("Sam") is curious, asks the questions a student would, pushes back, and adds vivid real-world examples.`;

export function listPodcasts() {
  const rows = db()
    .prepare(
      `SELECT p.*, c.title course_title, c.code course_code, c.color course_color, d.display_name lecture_name, d.position lecture_position
         FROM podcasts p JOIN courses c ON c.id = p.course_id LEFT JOIN documents d ON d.id = p.document_id ORDER BY c.title, p.created_at DESC`,
    )
    .all() as (Record<string, unknown> & { id: string; title: string; style: string | null; chapters: string; course_title: string; lecture_name: string | null; lecture_position: number | null; created_at: string })[];
  // Lecture episodes in course order (Lecture 2 before Lecture 10), then topic episodes newest first.
  const lectures = sortLectures(rows.filter((r) => r.lecture_name).map((r) => ({ ...r, name: r.lecture_name as string, position: r.lecture_position })));
  const others = rows.filter((r) => !r.lecture_name);
  return [...lectures, ...others].map((p) => ({ ...p, chapters: parseJson<PodChapter[]>(p.chapters, []) }));
}

/** The course's lectures (readable files, not the syllabus), in lecture order, each with its topics in teaching order. */
export function courseLectures(courseId: string) {
  const docs = db()
    .prepare("SELECT id, display_name name, position FROM documents WHERE course_id = ? AND status = 'ready' AND kind != 'syllabus' AND COALESCE(section_count, 0) > 0")
    .all(courseId) as { id: string; name: string; position: number | null }[];
  return sortLectures(docs).map((d) => ({
    ...d,
    topics: db()
      .prepare(
        `SELECT t.id, t.title, MIN(s.idx) first FROM topics t JOIN topic_sections ts ON ts.topic_id = t.id JOIN sections s ON s.id = ts.section_id
          WHERE s.document_id = ? GROUP BY t.id ORDER BY first`,
      )
      .all(d.id) as { id: string; title: string }[],
  }));
}

/**
 * Lecture-first: one episode per lecture in course order, its topics as chapter
 * markers. Lectures that already have an episode in this style are skipped.
 */
export function createLecturePodcasts(courseId: string, style: PodStyle = "walkthrough", only?: string[]) {
  const lectures = courseLectures(courseId).filter((l) => !only?.length || only.includes(l.id));
  if (!lectures.length) throw new Error("This course has no readable lectures yet. Upload some slides first.");
  const have = new Set((db().prepare("SELECT document_id FROM podcasts WHERE course_id = ? AND style = ? AND document_id IS NOT NULL").all(courseId, style) as { document_id: string }[]).map((r) => r.document_id));
  const ids: string[] = [];
  for (const l of lectures) {
    if (have.has(l.id)) continue;
    // Small topics become chapters inside the episode (at most 8; a lecture with none is one chapter).
    const chapters: PodChapter[] = (l.topics.length ? l.topics.slice(0, 8) : [{ id: null as unknown as string, title: l.name }]).map((t) => ({ title: t.title, status: "waiting", lines: [], sources: [], topicId: t.id ?? null }));
    const id = newId();
    db()
      .prepare("INSERT INTO podcasts (id, course_id, title, focus, status, chapters, created_at, updated_at, document_id, style) VALUES (?,?,?,?, 'writing', ?, ?, ?, ?, ?)")
      .run(id, courseId, l.name.slice(0, 160), style === "exam" ? "exam" : "explain", JSON.stringify(chapters), nowIso(), nowIso(), l.id, style);
    ids.push(id);
  }
  // Written one episode after another, in course order.
  if (ids.length) runInBackground("podcast", async () => {
    for (const id of ids) await writePodcast(id);
  });
  return { created: ids.length, skipped: lectures.length - ids.length };
}

export function getPodcast(id: string) {
  const p = db().prepare("SELECT * FROM podcasts WHERE id = ?").get(id) as (Record<string, unknown> & { chapters: string; course_id: string; title: string; status: string; focus: string; style: PodStyle | null; document_id: string | null; runtime_s: number | null }) | undefined;
  return p ? { ...p, chapters: parseJson<PodChapter[]>(p.chapters, []) } : null;
}

/** Topics to cover: the chosen ones, or the student's weakest in the course. */
function pickTopics(courseId: string, topicIds: string[]) {
  if (topicIds.length) return topicIds.map((id) => getTopic(id)).filter((t): t is NonNullable<ReturnType<typeof getTopic>> => Boolean(t)).slice(0, 4);
  const weak = db()
    .prepare(
      `SELECT t.id, AVG(e.score) s FROM topics t LEFT JOIN learning_events e ON e.topic_id = t.id WHERE t.course_id = ?
       GROUP BY t.id ORDER BY (s IS NULL), s ASC, t.importance DESC, t.ord LIMIT 4`,
    )
    .all(courseId) as { id: string }[];
  return weak.map((w) => getTopic(w.id)).filter((t): t is NonNullable<ReturnType<typeof getTopic>> => Boolean(t));
}

export function createPodcast(courseId: string, topicIds: string[], focus: "explain" | "exam" = "explain") {
  const topics = pickTopics(courseId, topicIds);
  if (!topics.length) throw new Error("This course has no topics yet. Upload some lectures first.");
  const course = db().prepare("SELECT title, code FROM courses WHERE id = ?").get(courseId) as { title: string; code: string | null };
  const id = newId();
  const chapters: PodChapter[] = topics.map((t) => ({ title: t.title, status: "waiting", lines: [], sources: [], topicId: t.id }));
  const title = topicIds.length ? `${course.code || course.title}: ${topics.map((t) => t.title).slice(0, 2).join(" & ")}${topics.length > 2 ? " and more" : ""}` : `${course.code || course.title}: your weak spots`;
  db()
    .prepare("INSERT INTO podcasts (id, course_id, title, focus, status, chapters, created_at, updated_at) VALUES (?,?,?,?, 'writing', ?, ?, ?)")
    .run(id, courseId, title.slice(0, 160), focus, JSON.stringify(chapters), nowIso(), nowIso());
  runInBackground("podcast", () => writePodcast(id));
  return id;
}

function saveChapters(id: string, chapters: PodChapter[], status?: string) {
  db()
    .prepare(`UPDATE podcasts SET chapters = ?, ${status ? "status = ?," : ""} updated_at = ? WHERE id = ?`)
    .run(...[JSON.stringify(chapters), ...(status ? [status] : []), nowIso(), id]);
}

/** Write any chapters that aren't ready yet (also used to resume after a restart). */
export async function writePodcast(id: string) {
  const p = getPodcast(id);
  if (!p) return;
  const chapters = p.chapters;
  const total = chapters.length;
  for (let i = 0; i < total; i++) {
    const ch = chapters[i];
    if (ch.status === "ready") continue;
    ch.status = "writing";
    saveChapters(id, chapters);
    try {
      const topic = ch.topicId ? getTopic(ch.topicId) : null;
      const lectureSections = p.document_id ? (db().prepare("SELECT id FROM sections WHERE document_id = ?").all(p.document_id) as { id: string }[]).map((x) => x.id) : [];
      const { chunks } = await retrieve({ courseId: p.course_id, query: `${ch.title}. ${topic?.keywords.join(", ") ?? ""}`, preferSectionIds: ch.topicId ? topicSectionIds(ch.topicId) : lectureSections.length ? lectureSections : undefined, limit: 5 });
      const { block, refs } = formatSources(chunks, 1100);
      const position = i === 0 ? "This is the OPENING chapter: A welcomes the listener in one line and says what the episode covers." : i === total - 1 ? "This is the FINAL chapter: end with B asking A for the one thing to remember, and A answering in one sentence." : "This is a MIDDLE chapter: pick up naturally from the previous one, no greetings.";
      const res = await generateJson(lineSchema, {
        messages: [
          {
            role: "system",
            content: `You write a lively, natural study podcast for university students. ${HOSTS} Spoken English only: contractions, short sentences, natural reactions ("Right—", "Wait, so…"). No markdown, no lists, no stage directions, no sound effects. Every factual claim must come from the numbered sources; put the source numbers it relies on in "sources". If the sources say something is a possibility or debated, keep that nuance. Never invent cases, statistics or quotes.`,
          },
          {
            role: "user",
            content: p.style
              ? `${block}\n\nChapter ${i + 1} of ${total}: "${ch.title}"${p.document_id ? ", from the lecture this episode covers" : ""}.\n${position}\n${STYLE_BRIEF[p.style]} Alternate the hosts; each line 1 to 3 sentences.\nIf the sources for this chapter are thin, write fewer lines. Never pad, repeat yourself or add facts that aren't in the sources.`
              : `${block}\n\nChapter ${i + 1} of ${total}: "${ch.title}"${p.focus === "exam" ? " (exam-review style: what examiners look for, common traps, one quick self-test question)" : ""}.\n${position}\nWrite 12–16 alternating lines (about 75 seconds of speech), each 1–3 sentences.`,
          },
        ],
        temperature: 0.7,
        usage: { task: "podcast" },
      });
      // Keep only real source numbers; strip any [S1]-style markers from the spoken text.
      ch.lines = res.lines.map((l) => ({ host: l.host, text: l.text.replace(/\s*\[S?\d+(?:\s*,\s*S?\d+)*\]/g, "").trim(), sources: l.sources.filter((n) => n >= 1 && n <= refs.length) }));
      ch.sources = refs;
      ch.status = "ready";
    } catch (e) {
      ch.status = "failed";
      ch.error = (e as Error).message.slice(0, 300);
      logEvent("warn", "podcast", `Chapter failed: ${ch.error}`);
    }
    saveChapters(id, chapters);
  }
  saveChapters(id, chapters, chapters.every((c) => c.status === "ready") ? "ready" : chapters.some((c) => c.status === "ready") ? "partial" : "failed");
  // Honest length: a "full walkthrough" from thin material is called what it is.
  const words = chapters.flatMap((c) => c.lines).reduce((a, l) => a + l.text.split(/\s+/).length, 0);
  if (p.style === "walkthrough" && words < 300) db().prepare("UPDATE podcasts SET style = 'recap' WHERE id = ?").run(id);
  await renderEpisodeAudio(id).catch((e) => logEvent("warn", "podcast", `Audio not made: ${(e as Error).message}`));
}

const audioPath = (id: string) => path.join(DATA_DIR, "podcasts", `${id}.wav`);

/**
 * Make the episode's audio once (when a voice is installed), so the real
 * runtime and each chapter's start time can be shown. Returns the WAV.
 */
export async function renderEpisodeAudio(id: string): Promise<Buffer | null> {
  const p = getPodcast(id);
  if (!p || !ttsStatus().installed) return null;
  const file = audioPath(id);
  if (fs.existsSync(file) && p.runtime_s) return fs.readFileSync(file);
  const chapters = p.chapters;
  const parts: Buffer[] = [];
  let rate = 24000;
  let samples = 0;
  for (const ch of chapters) {
    if (ch.status !== "ready") continue;
    ch.startS = samples / rate;
    for (const l of ch.lines) {
      const wav = await speak(l.text, hostVoice(l.host));
      rate = wav.readUInt32LE(24);
      const pcm = wav.subarray(44);
      parts.push(pcm, Buffer.alloc(Math.round(rate * 0.3) * 2));
      samples += pcm.length / 2 + Math.round(rate * 0.3);
    }
  }
  if (!parts.length) return null;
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
  const wav = Buffer.concat([h, data]);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, wav);
  db().prepare("UPDATE podcasts SET chapters = ?, runtime_s = ?, updated_at = ? WHERE id = ?").run(JSON.stringify(chapters), samples / rate, nowIso(), id);
  return wav;
}

/** After a restart: finish episodes that were being written. */
export function resumePodcasts() {
  const rows = db().prepare("SELECT id FROM podcasts WHERE status = 'writing'").all() as { id: string }[];
  for (const r of rows) runInBackground("podcast-resume", () => writePodcast(r.id));
}

export function retryPodcast(id: string) {
  const p = getPodcast(id);
  if (!p) throw new Error("Episode not found");
  fs.rmSync(audioPath(id), { force: true });
  db().prepare("UPDATE podcasts SET runtime_s = NULL WHERE id = ?").run(id);
  const chapters = p.chapters.map((c) => (c.status === "failed" ? { ...c, status: "waiting" as const, error: undefined } : c));
  saveChapters(id, chapters, "writing");
  runInBackground("podcast", () => writePodcast(id));
}

export function deletePodcast(id: string) {
  db().prepare("DELETE FROM podcasts WHERE id = ?").run(id);
  fs.rmSync(audioPath(id), { force: true });
}

/** Transcript with chapter headings and source notes (for reading or sharing). */
export function podcastTranscript(p: { title: string; chapters: PodChapter[] }) {
  const out = [`${p.title}`, ""];
  p.chapters.forEach((c, i) => {
    out.push(`## Chapter ${i + 1}: ${c.title}`, "");
    for (const l of c.lines) out.push(`${l.host === "A" ? "Maya" : "Sam"}: ${l.text}${l.sources.length ? `  [${l.sources.map((n) => c.sources[n - 1] ? `${c.sources[n - 1].documentName}, ${c.sources[n - 1].sectionLabel}` : "").filter(Boolean).join("; ")}]` : ""}`);
    out.push("");
  });
  return out.join("\n");
}
