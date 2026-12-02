import "server-only";
import { z } from "zod";
import { db, newId, nowIso, parseJson } from "@/lib/db";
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
}

const lineSchema = z.object({
  lines: z
    .array(z.object({ host: z.enum(["A", "B"]), text: z.string().min(2).max(500), sources: z.array(z.number().int()).max(4).default([]) }))
    .min(6)
    .max(22),
});

const HOSTS = `Two hosts: A ("Maya") explains clearly and confidently; B ("Sam") is curious, asks the questions a student would, pushes back, and adds vivid real-world examples.`;

export function listPodcasts() {
  return (db().prepare("SELECT p.*, c.title course_title, c.code course_code, c.color course_color FROM podcasts p JOIN courses c ON c.id = p.course_id ORDER BY p.created_at DESC").all() as (Record<string, unknown> & { chapters: string })[]).map(
    (p) => ({ ...p, chapters: parseJson<PodChapter[]>(p.chapters, []) }),
  );
}

export function getPodcast(id: string) {
  const p = db().prepare("SELECT * FROM podcasts WHERE id = ?").get(id) as (Record<string, unknown> & { chapters: string; course_id: string; title: string; status: string; focus: string }) | undefined;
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
      const { chunks } = await retrieve({ courseId: p.course_id, query: `${ch.title}. ${topic?.keywords.join(", ") ?? ""}`, preferSectionIds: ch.topicId ? topicSectionIds(ch.topicId) : undefined, limit: 5 });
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
            content: `${block}\n\nChapter ${i + 1} of ${total}: "${ch.title}"${p.focus === "exam" ? " (exam-review style: what examiners look for, common traps, one quick self-test question)" : ""}.\n${position}\nWrite 12–16 alternating lines (about 75 seconds of speech), each 1–3 sentences.`,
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
}

/** After a restart: finish episodes that were being written. */
export function resumePodcasts() {
  const rows = db().prepare("SELECT id FROM podcasts WHERE status = 'writing'").all() as { id: string }[];
  for (const r of rows) runInBackground("podcast-resume", () => writePodcast(r.id));
}

export function retryPodcast(id: string) {
  const p = getPodcast(id);
  if (!p) throw new Error("Episode not found");
  const chapters = p.chapters.map((c) => (c.status === "failed" ? { ...c, status: "waiting" as const, error: undefined } : c));
  saveChapters(id, chapters, "writing");
  runInBackground("podcast", () => writePodcast(id));
}

export function deletePodcast(id: string) {
  db().prepare("DELETE FROM podcasts WHERE id = ?").run(id);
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
