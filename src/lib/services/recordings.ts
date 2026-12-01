import "server-only";
import fs from "node:fs";
import path from "node:path";
import { DATA_DIR, db, newId, nowIso } from "@/lib/db";
import { addUpload } from "./documents";
import { awardXp } from "./xp";

/**
 * Lecture recordings → transcript → course material.
 *
 * The browser records (or decodes an imported file) and sends 16 kHz mono
 * audio in ~30-second pieces. Each piece is transcribed here, on this
 * computer, with OpenAI's Whisper model running in ONNX Runtime
 * (Transformers.js, Apache-2.0; model weights MIT). Pieces are transcribed one
 * at a time in the background, so a lecture is ready shortly after it ends,
 * and the raw audio of each piece is deleted as soon as it's transcribed.
 *
 * The only network use is the one-time model download (~80 MB from Hugging Face).
 */

export const WHISPER_MODEL = "onnx-community/whisper-base";
export const SAMPLE_RATE = 16000;
const modelDir = () => path.join(DATA_DIR, "models", "whisper");
const audioDir = (id: string) => path.join(DATA_DIR, "recordings", id);

type Status = "recording" | "transcribing" | "ready" | "saved" | "failed";
export interface RecordingRow {
  id: string;
  course_id: string;
  title: string;
  source: "mic" | "file";
  status: Status;
  duration_s: number;
  language: string | null;
  document_id: string | null;
  error: string | null;
  created_at: string;
  updated_at: string;
}
export interface SegmentRow {
  recording_id: string;
  idx: number;
  start_s: number;
  end_s: number;
  status: "pending" | "done" | "failed";
  text: string | null;
  error: string | null;
}

// ---------------------------------------------------------------- model

type Asr = (audio: Float32Array, opts: Record<string, unknown>) => Promise<{ text: string } | { text: string }[]>;
const g = globalThis as unknown as {
  __llAsr?: Promise<Asr>;
  __llAsrInstall?: { phase: "idle" | "downloading" | "ready" | "error"; progress: number; error: string | null };
  __llAsrQueue?: Promise<void>;
};
const install = (g.__llAsrInstall ??= { phase: "idle", progress: 0, error: null });

function modelFilesPresent() {
  const dir = path.join(modelDir(), ...WHISPER_MODEL.split("/"), "onnx");
  try {
    return fs.readdirSync(dir).filter((f) => f.endsWith(".onnx")).length >= 2;
  } catch {
    return false;
  }
}

export function transcriberStatus() {
  const installed = modelFilesPresent();
  return { model: WHISPER_MODEL, installed, phase: installed && install.phase !== "downloading" ? "ready" : install.phase, progress: installed ? 1 : install.progress, error: install.error, sizeMB: 77 };
}

/** Load Whisper (downloading it the first time). Shared by everyone; never loaded twice. */
function loadAsr(): Promise<Asr> {
  g.__llAsr ??= (async () => {
    const { pipeline, env } = await import("@huggingface/transformers");
    env.cacheDir = modelDir();
    env.allowLocalModels = false;
    install.phase = modelFilesPresent() ? "ready" : "downloading";
    install.error = null;
    const files = new Map<string, { loaded: number; total: number }>();
    const asr = (await pipeline("automatic-speech-recognition", WHISPER_MODEL, {
      dtype: "q8",
      progress_callback: (p: { status: string; file?: string; loaded?: number; total?: number }) => {
        if (p.status === "progress" && p.file && p.total) {
          files.set(p.file, { loaded: p.loaded ?? 0, total: p.total });
          const t = [...files.values()].reduce((a, f) => ({ loaded: a.loaded + f.loaded, total: a.total + f.total }), { loaded: 0, total: 0 });
          install.progress = t.total ? Math.min(0.99, t.loaded / t.total) : 0;
        }
      },
    })) as unknown as Asr;
    install.phase = "ready";
    install.progress = 1;
    return asr;
  })().catch((e) => {
    g.__llAsr = undefined;
    install.phase = "error";
    install.error = `Couldn't set up transcription: ${(e as Error).message}`;
    throw e;
  });
  return g.__llAsr;
}

/** Start the one-time model download in the background. */
export function installTranscriber() {
  if (!modelFilesPresent() && install.phase !== "downloading") {
    install.phase = "downloading";
    install.progress = 0;
  }
  void loadAsr().catch(() => {});
  return transcriberStatus();
}

// ---------------------------------------------------------------- recordings

export function createRecording(input: { courseId: string; title: string; source: "mic" | "file"; language?: string | null }) {
  const id = newId();
  const now = nowIso();
  db()
    .prepare("INSERT INTO recordings (id, course_id, title, source, status, language, created_at, updated_at) VALUES (?,?,?,?, 'recording', ?, ?, ?)")
    .run(id, input.courseId, input.title.trim().slice(0, 120) || "Lecture recording", input.source, input.language ?? null, now, now);
  return getRecording(id)!;
}

export function getRecording(id: string) {
  const r = db().prepare("SELECT * FROM recordings WHERE id = ?").get(id) as RecordingRow | undefined;
  if (!r) return null;
  const segments = db().prepare("SELECT * FROM recording_segments WHERE recording_id = ? ORDER BY idx").all(id) as SegmentRow[];
  const done = segments.filter((s) => s.status !== "pending").length;
  return { ...r, segments, progress: segments.length ? done / segments.length : 0 };
}

export function listRecordings(courseId?: string) {
  return db()
    .prepare(
      `SELECT r.*, c.title course_title,
         (SELECT COUNT(*) FROM recording_segments s WHERE s.recording_id = r.id) segments,
         (SELECT COUNT(*) FROM recording_segments s WHERE s.recording_id = r.id AND s.status != 'pending') segments_done
       FROM recordings r JOIN courses c ON c.id = r.course_id ${courseId ? "WHERE r.course_id = ?" : ""} ORDER BY r.created_at DESC LIMIT 100`,
    )
    .all(...(courseId ? [courseId] : [])) as (RecordingRow & { course_title: string; segments: number; segments_done: number })[];
}

export function deleteRecording(id: string) {
  db().prepare("DELETE FROM recordings WHERE id = ?").run(id);
  fs.rmSync(audioDir(id), { recursive: true, force: true });
}

/**
 * Store one piece of audio (16-bit mono PCM at 16 kHz) and queue it for
 * transcription. Re-sending the same piece replaces it (safe to retry).
 */
export function addAudioChunk(id: string, idx: number, pcm16: Buffer) {
  const rec = getRecording(id);
  if (!rec) throw new Error("Recording not found");
  if (rec.status === "saved") throw new Error("This recording was already added to the course.");
  if (pcm16.length < 2 || pcm16.length % 2) throw new Error("Audio must be 16-bit PCM.");
  if (pcm16.length > SAMPLE_RATE * 2 * 120) throw new Error("Audio pieces must be at most 2 minutes long.");
  const prevEnd = (db().prepare("SELECT MAX(end_s) e FROM recording_segments WHERE recording_id = ? AND idx < ?").get(id, idx) as { e: number | null }).e ?? 0;
  const existing = rec.segments.find((s) => s.idx === idx);
  const start = existing?.start_s ?? prevEnd;
  const end = start + pcm16.length / 2 / SAMPLE_RATE;
  fs.mkdirSync(audioDir(id), { recursive: true });
  fs.writeFileSync(path.join(audioDir(id), `${idx}.pcm`), pcm16);
  db()
    .prepare(
      `INSERT INTO recording_segments (recording_id, idx, start_s, end_s, status) VALUES (?,?,?,?, 'pending')
       ON CONFLICT(recording_id, idx) DO UPDATE SET end_s = excluded.end_s, status = 'pending', text = NULL, error = NULL`,
    )
    .run(id, idx, start, end);
  db().prepare("UPDATE recordings SET duration_s = MAX(duration_s, ?), updated_at = ? WHERE id = ?").run(end, nowIso(), id);
  enqueue(id, idx);
}

/** The student stopped recording (or the import finished uploading). */
export function finishRecording(id: string) {
  db().prepare("UPDATE recordings SET status = 'transcribing', updated_at = ? WHERE id = ? AND status = 'recording'").run(nowIso(), id);
  maybeComplete(id);
  return getRecording(id);
}

function maybeComplete(id: string) {
  const rec = getRecording(id);
  if (!rec || rec.status !== "transcribing") return;
  if (rec.segments.every((s) => s.status !== "pending")) {
    const anyText = rec.segments.some((s) => s.status === "done" && s.text?.trim());
    db()
      .prepare("UPDATE recordings SET status = ?, error = ?, updated_at = ? WHERE id = ?")
      .run(anyText ? "ready" : "failed", anyText ? null : "No speech was found in this recording.", nowIso(), id);
    fs.rmSync(audioDir(id), { recursive: true, force: true });
  }
}

// ---------------------------------------------------------------- transcription queue

function enqueue(id: string, idx: number) {
  g.__llAsrQueue = (g.__llAsrQueue ?? Promise.resolve()).then(() => transcribeSegment(id, idx)).catch(() => {});
}

/** Very quiet pieces are skipped: Whisper tends to invent words ("Thank you.") for silence. */
export function isSilent(pcm: Float32Array) {
  let sum = 0;
  for (let i = 0; i < pcm.length; i++) sum += pcm[i] * pcm[i];
  return Math.sqrt(sum / Math.max(1, pcm.length)) < 0.004;
}

export function pcm16ToFloat32(buf: Buffer): Float32Array {
  const out = new Float32Array(buf.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = buf.readInt16LE(i * 2) / 32768;
  return out;
}

async function transcribeSegment(id: string, idx: number) {
  const file = path.join(audioDir(id), `${idx}.pcm`);
  const seg = db().prepare("SELECT status FROM recording_segments WHERE recording_id = ? AND idx = ?").get(id, idx) as { status: string } | undefined;
  if (!seg || seg.status !== "pending" || !fs.existsSync(file)) return;
  const rec = db().prepare("SELECT language FROM recordings WHERE id = ?").get(id) as { language: string | null } | undefined;
  try {
    const pcm = pcm16ToFloat32(fs.readFileSync(file));
    let text = "";
    if (!isSilent(pcm)) {
      const asr = await loadAsr();
      const out = await asr(pcm, { task: "transcribe", ...(rec?.language ? { language: rec.language } : {}), chunk_length_s: 30, stride_length_s: 5 });
      text = (Array.isArray(out) ? out.map((o) => o.text).join(" ") : out.text).replace(/\s+/g, " ").trim();
    }
    db().prepare("UPDATE recording_segments SET status = 'done', text = ?, error = NULL WHERE recording_id = ? AND idx = ?").run(text, id, idx);
    fs.rmSync(file, { force: true });
  } catch (e) {
    db().prepare("UPDATE recording_segments SET status = 'failed', error = ? WHERE recording_id = ? AND idx = ?").run((e as Error).message.slice(0, 300), id, idx);
  }
  maybeComplete(id);
}

/** After a restart: finish transcribing any pieces that were still waiting. */
export function resumeRecordings() {
  const pending = db()
    .prepare("SELECT s.recording_id, s.idx FROM recording_segments s JOIN recordings r ON r.id = s.recording_id WHERE s.status = 'pending' ORDER BY r.created_at, s.idx")
    .all() as { recording_id: string; idx: number }[];
  for (const p of pending) enqueue(p.recording_id, p.idx);
  // A recording cut off mid-way (app closed while recording) keeps what it has.
  db().prepare("UPDATE recordings SET status = 'transcribing' WHERE status = 'recording' AND updated_at < ?").run(new Date(Date.now() - 10 * 60_000).toISOString());
  for (const r of db().prepare("SELECT id FROM recordings WHERE status = 'transcribing'").all() as { id: string }[]) maybeComplete(r.id);
}

// ---------------------------------------------------------------- transcript → course

export const TRANSCRIPT_MARKER = "<!-- lecturelab:transcript -->";
const clock = (s: number) => {
  const t = Math.max(0, Math.floor(s));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const sec = t % 60;
  return `${h ? `${h}:` : ""}${String(m).padStart(h ? 2 : 1, "0")}:${String(sec).padStart(2, "0")}`;
};

/** Markdown transcript, one section per ~5 minutes, so citations point to the right minute. */
export function transcriptMarkdown(title: string, segments: Pick<SegmentRow, "start_s" | "end_s" | "text" | "status">[], blockSeconds = 300) {
  const lines = [TRANSCRIPT_MARKER, `# ${title}`, ""];
  const done = segments.filter((s) => s.status === "done" && s.text?.trim());
  let blockStart = -1;
  let buf: string[] = [];
  let blockEnd = 0;
  const flush = () => {
    if (!buf.length) return;
    lines.push(`## ${clock(blockStart)}–${clock(blockEnd)}`, "", buf.join(" "), "");
    buf = [];
  };
  for (const s of done) {
    if (blockStart < 0 || s.start_s - blockStart >= blockSeconds) {
      flush();
      blockStart = s.start_s;
    }
    buf.push(s.text!.trim());
    blockEnd = s.end_s;
  }
  flush();
  return lines.join("\n").trim() + "\n";
}

/** Add the transcript to the course as a document (topics, search and flashcards then work as usual). */
export function saveRecordingToCourse(id: string, title?: string) {
  const rec = getRecording(id);
  if (!rec) throw new Error("Recording not found");
  if (rec.status === "saved" && rec.document_id) return { recording: rec, documentId: rec.document_id };
  if (rec.status !== "ready") throw new Error("The transcript isn't ready yet.");
  const name = (title?.trim() || rec.title).slice(0, 120);
  const md = transcriptMarkdown(name, rec.segments);
  const result = addUpload(rec.course_id, `${name.replace(/[\\/:*?"<>|]+/g, " ").trim() || "Lecture recording"}.md`, Buffer.from(md, "utf8"));
  if (!result.ok) throw new Error(result.error);
  db().prepare("UPDATE recordings SET status = 'saved', title = ?, document_id = ?, updated_at = ? WHERE id = ?").run(name, result.document.id, nowIso(), id);
  awardXp("recording", id, 40);
  return { recording: getRecording(id), documentId: result.document.id };
}
