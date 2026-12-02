import "server-only";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { db, newId, nowIso, parseJson, UPLOAD_DIR } from "@/lib/db";
import { getEmbedder, getLLM, getStatus } from "@/lib/ai";
import { toBlob } from "@/lib/rag/vector";
import { invalidateRetrievalCache } from "@/lib/rag/retrieve";
import { chunkText } from "@/lib/ingest/chunk";
import { heicToJpeg, isHeic } from "@/lib/ingest/heic";
import { guessMetadata, parseDocument, validateUpload } from "@/lib/ingest/parse";
import { FriendlyError, type ParsedSection, type SupportedExt } from "@/lib/ingest/types";
import { detectDates, looksLikeSyllabus } from "@/lib/learning/syllabus";
import { getSettings } from "@/lib/settings";
import { runInBackground } from "./generations";
import { extractTopicsForDocument } from "./topics";
import { touchCourse } from "./courses";
import { logEvent } from "@/lib/logs";
import { markInterruptedGenerations } from "./tutor";
import { repairGarbledTitles } from "./title-repair";
import { resumePodcasts } from "./podcasts";

/** 2–3: PDF text spacing is rebuilt from glyph positions (letter-spaced headings). */
export const PARSER_VERSION = 3;

export interface DocumentRow {
  id: string;
  course_id: string;
  stored_name: string;
  original_name: string;
  display_name: string;
  ext: SupportedExt;
  size: number;
  sha256: string;
  kind: string;
  week: number | null;
  lecture_label: string | null;
  status: string;
  status_detail: string | null;
  progress: number;
  section_count: number;
  warnings: string;
  created_at: string;
  updated_at: string;
}

export interface SectionRow {
  id: string;
  document_id: string;
  idx: number;
  label: string;
  title: string | null;
  content: string;
  notes: string | null;
  has_text: number;
  image_count: number;
  image_descriptions: string | null;
}

export const getDocument = (id: string) => (db().prepare("SELECT * FROM documents WHERE id = ?").get(id) as DocumentRow | undefined) ?? null;

export function listDocuments(courseId: string) {
  const rows = db()
    .prepare("SELECT * FROM documents WHERE course_id = ? ORDER BY COALESCE(week, 999), kind != 'syllabus', created_at")
    .all(courseId) as DocumentRow[];
  return rows.map((r) => ({ ...r, warnings: parseJson<string[]>(r.warnings, []) }));
}

export function getSections(documentId: string) {
  return db().prepare("SELECT * FROM sections WHERE document_id = ? ORDER BY idx").all(documentId) as SectionRow[];
}

export function filePath(doc: Pick<DocumentRow, "course_id" | "stored_name">) {
  return path.join(UPLOAD_DIR, doc.course_id, doc.stored_name);
}

function setStatus(id: string, status: string, detail: string | null, progress: number) {
  db().prepare("UPDATE documents SET status = ?, status_detail = ?, progress = ?, updated_at = ? WHERE id = ?").run(status, detail, progress, nowIso(), id);
}

export type UploadResult = { ok: true; document: DocumentRow; duplicate?: boolean } | { ok: false; error: string; filename: string };

/** Save an uploaded file and start processing it in the background. */
export function addUpload(courseId: string, filename: string, buf: Buffer, replaceId?: string, kind?: "syllabus"): UploadResult {
  const safeName = path.basename(filename).replace(/[\u0000-\u001f]/g, "").slice(0, 200) || "file";
  const v = validateUpload(safeName, buf);
  if (!v.ok) {
    logEvent("warn", "upload", `Rejected ${safeName.replace(/^.*(\.[^.]+)$/, "file$1")} (${buf.length} bytes): ${v.error}`);
    return { ok: false, error: v.error, filename: safeName };
  }
  const sha = crypto.createHash("sha256").update(buf).digest("hex");

  // Same file already in this course → reuse the stored, processed copy.
  const dup = db().prepare("SELECT * FROM documents WHERE course_id = ? AND sha256 = ?").get(courseId, sha) as DocumentRow | undefined;
  if (dup && dup.id !== replaceId) return { ok: true, document: dup, duplicate: true };

  const dir = path.join(UPLOAD_DIR, courseId);
  fs.mkdirSync(dir, { recursive: true });
  const now = nowIso();

  if (replaceId) {
    cancelled.delete(replaceId);
    const old = getDocument(replaceId);
    if (!old || old.course_id !== courseId) return { ok: false, error: "File to replace not found", filename: safeName };
    const stored = `${replaceId}-${Date.now()}.${v.ext}`;
    fs.writeFileSync(path.join(dir, stored), buf);
    fs.rmSync(filePath(old), { force: true });
    db().transaction(() => {
      db().prepare("DELETE FROM sections WHERE document_id = ?").run(replaceId); // cascades to chunks + topic links
      db().prepare("DELETE FROM topics WHERE document_id = ?").run(replaceId);
      db()
        .prepare("UPDATE documents SET stored_name=?, original_name=?, ext=?, size=?, sha256=?, status='queued', status_detail=NULL, progress=0, section_count=0, warnings='[]', updated_at=? WHERE id=?")
        .run(stored, safeName, v.ext, buf.length, sha, now, replaceId);
    })();
    invalidateRetrievalCache(courseId);
    runInBackground("ingest", () => processDocument(replaceId));
    return { ok: true, document: getDocument(replaceId)! };
  }

  const id = newId();
  const stored = `${id}.${v.ext}`;
  fs.writeFileSync(path.join(dir, stored), buf);
  const meta = guessMetadata(safeName);
  db()
    .prepare(
      `INSERT INTO documents (id, course_id, stored_name, original_name, display_name, ext, size, sha256, kind, week, lecture_label, status, parser_version, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,'queued',?,?,?)`,
    )
    .run(id, courseId, stored, safeName, safeName.replace(/\.[^.]+$/, ""), v.ext, buf.length, sha, kind ?? meta.kind, meta.week, meta.lecture, PARSER_VERSION, now, now);
  touchCourse(courseId);
  runInBackground("ingest", () => processDocument(id));
  return { ok: true, document: getDocument(id)! };
}

/** Photos and screenshots of notes/slides are transcribed by the vision model. */
async function readImage(buf: Buffer, name: string): Promise<string> {
  const s = getSettings();
  const st = await getStatus();
  if (!s.visionModel || !st.reachable || !st.visionModel?.installed) {
    throw new FriendlyError(
      "Reading photos needs the free image reader. Go to Settings → AI Models, install “gemma3:4b” and choose “Use as vision model”, then use Re-analyse on this file.",
    );
  }
  const res = await getLLM().chat({
    model: s.visionModel,
    temperature: 0.1,
    maxTokens: 1500,
    signal: AbortSignal.timeout(60_000),
    messages: [
      {
        role: "user",
        content: `This image ("${name}") is a student's course material: a slide, handout, whiteboard or handwritten notes. Transcribe ALL the text exactly, in reading order, using markdown (headings, bullet points, tables). Then, if there are diagrams or charts, add a short "Diagram:" description of each. Don't add anything that isn't in the image.`,
        images: [buf.toString("base64")],
      },
    ],
  });
  return res.text.trim();
}

async function describeImages(sections: ParsedSection[], warnings: string[]) {
  const s = getSettings();
  if (!s.describeImages || !s.visionModel) return new Map<number, string>();
  const st = await getStatus();
  if (!st.reachable || !st.visionModel?.installed) {
    warnings.push(`Vision model "${s.visionModel}" isn't available, so images were not described.`);
    return new Map<number, string>();
  }
  const out = new Map<number, string>();
  const llm = getLLM();
  const signal = AbortSignal.timeout(25_000);
  let described = 0;
  for (let i = 0; i < sections.length && described < 40; i++) {
    const imgs = sections[i].images.filter((im) => im.data.length > 8_000 && im.data.length < 6_000_000).slice(0, 2);
    if (!imgs.length) continue;
    try {
      const res = await llm.chat({
        model: s.visionModel,
        temperature: 0.1,
        maxTokens: 300,
        signal,
        usage: { task: "vision" },
        messages: [
          {
            role: "user",
            content: `This image is from a university lecture slide titled "${sections[i].title ?? sections[i].label}". Describe what it shows for a student: transcribe any text, explain diagrams/charts and their key takeaway. Be factual and concise (max 120 words). If it's decorative (logo, stock photo), reply only "decorative".`,
            images: imgs.map((im) => im.data.toString("base64")),
          },
        ],
      });
      const text = res.text.trim();
      if (text && !/^decorative\.?$/i.test(text)) out.set(i, text);
      described++;
    } catch (e) {
      warnings.push(signal.aborted
        ? "Image descriptions did not finish in time. The lecture text is available."
        : `Couldn't describe images on ${sections[i].label}: ${(e as Error).message}`);
      break;
    }
  }
  return out;
}

// ---- Cancel: the student can stop a file that's still processing.
const gc = globalThis as unknown as { __llCancelled?: Set<string> };
const cancelled = (gc.__llCancelled ??= new Set());
const isCancelled = (id: string) => cancelled.has(id);
export function cancelDocument(id: string) {
  const doc = getDocument(id);
  if (!doc || ["ready", "failed"].includes(doc.status)) return false;
  cancelled.add(id);
  setStatus(id, "failed", "Cancelled. Choose Re-analyse to try again.", 1);
  return true;
}
function checkCancelled(id: string) {
  if (isCancelled(id)) throw new FriendlyError("Cancelled. Choose Re-analyse to try again.");
}

/** The full pipeline: parse → store sections → chunk → embed → find topics → find dates. */
export async function processDocument(id: string) {
  const doc = getDocument(id);
  if (!doc) return;
  const warnings: string[] = [];
  if (isCancelled(id)) return; // cancelled while waiting its turn
  try {
    setStatus(id, "parsing", "Reading the file…", 0.1);
    const buf = fs.readFileSync(filePath(doc));
    const s = getSettings();
    const parsed = await parseDocument(doc.ext, buf, { withImages: doc.kind !== "syllabus" && s.describeImages && Boolean(s.visionModel) });
    warnings.push(...parsed.warnings);
    if (doc.ext === "image") {
      setStatus(id, "parsing", "Reading the photo with the image reader…", 0.2);
      const photo = isHeic(buf) ? await heicToJpeg(buf) : buf;
      const text = await readImage(photo, doc.display_name);
      parsed.sections[0] = { label: "Image", title: doc.display_name, content: text, hasText: Boolean(text.trim()), images: [] };
    }
    // Scanned PDF pages: read their picture with the image reader (vision model).
    if (doc.ext === "pdf") {
      const scanned = parsed.sections.filter((x) => !x.hasText && x.images.length);
      if (scanned.length) {
        const st = await getStatus();
        if (getSettings().visionModel && st.reachable && st.visionModel?.installed) {
          let n = 0;
          for (const sec of scanned) {
            checkCancelled(id);
            setStatus(id, "parsing", `Reading scanned page ${++n} of ${scanned.length} with the image reader…`, 0.1 + 0.25 * (n / scanned.length));
            try {
              const text = await readImage(sec.images[0].data, `${doc.display_name} ${sec.label}`);
              if (text) Object.assign(sec, { content: text, hasText: true });
            } catch {
              /* keep going: other pages may still work */
            }
            sec.images = [];
          }
        } else {
          warnings.push(
            `${scanned.length} page(s) are scans (pictures of text). To read them, install the free image reader: Settings → AI Models → “gemma3:4b” → Use as vision model, then choose Re-analyse on this file.`,
          );
        }
      }
    }
    if (!parsed.sections.some((s) => s.hasText)) {
      db().prepare("UPDATE documents SET warnings = ? WHERE id = ?").run(JSON.stringify(warnings), id);
      setStatus(id, "failed", doc.ext === "pdf" || doc.ext === "image" ? "This is a scan or photo. Install the free image reader (Settings → AI Models → gemma3:4b → Use as vision model), then choose Re-analyse." : "No readable text found in this file.", 1);
      return;
    }

    checkCancelled(id);
    const fullText = parsed.sections.map((s) => `${s.title ?? ""}\n${s.content}`).join("\n");
    const syllabus = doc.kind === "syllabus" || looksLikeSyllabus(fullText);
    const visions = syllabus ? new Map<number, string>() : await describeImages(parsed.sections, warnings);

    // The file may have been deleted while it was being read: stop quietly.
    if (!getDocument(id)) return;
    const insertSection = db().prepare(
      "INSERT INTO sections (id, document_id, idx, label, title, content, notes, has_text, image_count, image_descriptions) VALUES (?,?,?,?,?,?,?,?,?,?)",
    );
    const insertChunk = db().prepare("INSERT INTO chunks (id, course_id, document_id, section_id, ord, text) VALUES (?,?,?,?,?,?)");
    const chunkIds: { id: string; text: string }[] = [];
    db().transaction(() => {
      db().prepare("DELETE FROM sections WHERE document_id = ?").run(id);
      parsed.sections.forEach((s, i) => {
        const sid = newId();
        const vision = visions.get(i) ?? null;
        insertSection.run(sid, id, i + 1, s.label, s.title, s.content, s.notes ?? null, s.hasText ? 1 : 0, s.images.length, vision);
        const full = [s.title ? `# ${s.title}` : "", s.content, s.notes ? `Lecturer notes: ${s.notes}` : "", vision ? `Image description: ${vision}` : ""]
          .filter(Boolean)
          .join("\n\n");
        chunkText(full).forEach((text, ord) => {
          const cid = newId();
          insertChunk.run(cid, doc.course_id, id, sid, ord, text);
          // Contextual header: helps embeddings know where the chunk came from.
          chunkIds.push({ id: cid, text: `${doc.display_name} — ${s.label}${s.title ? `: ${s.title}` : ""}\n${text}` });
        });
      });
      db().prepare("UPDATE documents SET section_count = ? WHERE id = ?").run(parsed.sections.length, id);
    })();

    // Dates and readiness for a syllabus do not need either AI model.
    if (syllabus) {
      if (doc.kind !== "syllabus") db().prepare("UPDATE documents SET kind = 'syllabus' WHERE id = ?").run(id);
      importDetectedDates(doc.course_id, id, fullText);
    }

    // Embeddings (semantic search). Optional: keyword search works without them.
    if (!syllabus) {
      try {
        setStatus(id, "embedding", "Indexing for search…", 0.4);
        const st = await getStatus();
        if (st.reachable && st.embeddingModel.installed) {
          const embedder = getEmbedder();
          const upd = db().prepare("UPDATE chunks SET embedding = ?, embedding_model = ? WHERE id = ?");
          const signal = AbortSignal.timeout(25_000);
          for (let i = 0; i < chunkIds.length; i += 16) {
            const batch = chunkIds.slice(i, i + 16);
            checkCancelled(id);
            const vecs = await embedder.embed(batch.map((b) => b.text), "document", signal);
            db().transaction(() => batch.forEach((b, j) => upd.run(toBlob(vecs[j]), embedder.model, b.id)))();
            setStatus(id, "embedding", `Indexing for search… ${Math.min(i + 16, chunkIds.length)}/${chunkIds.length}`, 0.4 + 0.3 * ((i + 16) / chunkIds.length));
          }
        } else {
          warnings.push(
            st.reachable
              ? `Embedding model "${st.embeddingModel.name}" isn't installed, so only keyword search is available. Install it in Settings → AI Models, then re-index.`
              : "The local AI engine wasn't running, so only keyword search is available for now. Start Ollama, then use Re-analyse.",
          );
        }
      } catch {
        warnings.push("Semantic indexing did not finish. Keyword search is available. Use Re-analyse to finish indexing.");
      }
      checkCancelled(id);
      setStatus(id, "analyzing", "Finding the main topics…", 0.75);
      const topicWarning = await extractTopicsForDocument(id);
      if (topicWarning) warnings.push(topicWarning);
    }
    invalidateRetrievalCache(doc.course_id);

    db().prepare("UPDATE documents SET warnings = ? WHERE id = ?").run(JSON.stringify(warnings), id);
    checkCancelled(id);
    setStatus(id, "ready", null, 1);
    touchCourse(doc.course_id);
  } catch (e) {
    if (!getDocument(id)) return; // deleted while processing: nothing to report
    console.error("ingest failed", e);
    logEvent("error", "ingest", `${doc.ext} file (${doc.size} bytes) failed: ${(e as Error).message}\n${((e as Error).stack ?? "").split("\n").slice(1, 4).join("\n")}`);
    db().prepare("UPDATE documents SET warnings = ? WHERE id = ?").run(JSON.stringify(warnings), id);
    if (isCancelled(id)) return;
    setStatus(id, "failed", (e instanceof FriendlyError ? (e as Error).message : `Processing failed: ${(e as Error).message}`).slice(0, 500), 1);
  }
}

export function importDetectedDates(courseId: string, documentId: string, text: string) {
  const found = detectDates(text);
  const exists = db().prepare("SELECT 1 FROM calendar_events WHERE course_id = ? AND date = ? AND lower(title) = lower(?)");
  const ins = db().prepare(
    "INSERT INTO calendar_events (id, course_id, title, kind, date, weight, source_document_id, source_text, confirmed, created_at) VALUES (?,?,?,?,?,?,?,?,0,?)",
  );
  for (const f of found) {
    if (exists.get(courseId, f.date, f.title)) continue;
    ins.run(newId(), courseId, f.title, f.kind, f.date, f.weight, documentId, f.sourceText, nowIso());
  }
  return found.length;
}

/** Re-run embeddings + topic analysis using stored text (no re-parsing). */
export async function reanalyzeDocument(id: string) {
  const doc = getDocument(id);
  if (!doc) return;
  cancelled.delete(id); // the student asked to try again
  // Files that never produced text (e.g. a photo before the image reader was installed) are processed from scratch.
  const scannedPages = doc.ext === "pdf" && Boolean(db().prepare("SELECT 1 FROM sections WHERE document_id = ? AND has_text = 0").get(id));
  if (doc.status === "failed" || doc.section_count === 0 || doc.ext === "image" || scannedPages) return processDocument(id);
  try {
    if (doc.kind === "syllabus") {
      importDetectedDates(doc.course_id, id, getSections(id).map((s) => [s.title, s.content].join("\n")).join("\n"));
      setStatus(id, "ready", null, 1);
      return;
    }
    const st = await getStatus();
    const missing = db()
      .prepare(
        `SELECT c.id, c.text, s.label, s.title FROM chunks c JOIN sections s ON s.id = c.section_id
         WHERE c.document_id = ? AND (c.embedding IS NULL OR c.embedding_model != ?)`,
      )
      .all(id, getEmbedder().model) as { id: string; text: string; label: string; title: string | null }[];
    const warnings: string[] = parseJson<string[]>(doc.warnings, []).filter((w) => !/keyword search|AI engine|topics/i.test(w));
    if (missing.length && st.reachable && st.embeddingModel.installed) {
      setStatus(id, "embedding", "Indexing for search…", 0.3);
      const embedder = getEmbedder();
      const upd = db().prepare("UPDATE chunks SET embedding = ?, embedding_model = ? WHERE id = ?");
      const signal = AbortSignal.timeout(60_000);
      for (let i = 0; i < missing.length; i += 16) {
        const batch = missing.slice(i, i + 16);
        const vecs = await embedder.embed(batch.map((b) => `${doc.display_name} — ${b.label}${b.title ? `: ${b.title}` : ""}\n${b.text}`), "document", signal);
        db().transaction(() => batch.forEach((b, j) => upd.run(toBlob(vecs[j]), embedder.model, b.id)))();
      }
      invalidateRetrievalCache(doc.course_id);
    } else if (missing.length) {
      warnings.push("Semantic search is unavailable until the embedding model is running; keyword search is used.");
    }
    setStatus(id, "analyzing", "Finding the main topics…", 0.7);
    const tw = await extractTopicsForDocument(id, { replace: true });
    if (tw) warnings.push(tw);
    db().prepare("UPDATE documents SET warnings = ? WHERE id = ?").run(JSON.stringify(warnings), id);
    setStatus(id, "ready", null, 1);
  } catch (e) {
    setStatus(id, "failed", `Re-analysis failed: ${(e as Error).message}`.slice(0, 500), 1);
  }
}

export function updateDocument(id: string, patch: { display_name?: string; kind?: string; week?: number | null; lecture_label?: string | null }) {
  const doc = getDocument(id);
  if (!doc) return null;
  db()
    .prepare("UPDATE documents SET display_name = ?, kind = ?, week = ?, lecture_label = ?, updated_at = ? WHERE id = ?")
    .run(
      patch.display_name?.trim().slice(0, 200) || doc.display_name,
      patch.kind ?? doc.kind,
      patch.week === undefined ? doc.week : patch.week,
      patch.lecture_label === undefined ? doc.lecture_label : patch.lecture_label,
      nowIso(),
      id,
    );
  invalidateRetrievalCache(doc.course_id);
  return getDocument(id);
}

export function deleteDocument(id: string) {
  const doc = getDocument(id);
  if (!doc) return;
  db().prepare("DELETE FROM documents WHERE id = ?").run(id);
  fs.rmSync(filePath(doc), { force: true });
  invalidateRetrievalCache(doc.course_id);
}

/** After a restart, resume documents that were mid-processing. */
export function resumeInterruptedJobs() {
  const g = globalThis as unknown as { __resumed?: boolean };
  if (g.__resumed) return;
  g.__resumed = true;
  const stuck = db().prepare("SELECT id FROM documents WHERE status IN ('queued','parsing','embedding','analyzing')").all() as { id: string }[];
  for (const s of stuck) runInBackground("resume-ingest", () => processDocument(s.id));
  runInBackground("repair-pdf-text", () => repairOldPdfText());
  resumePodcasts();
  db().prepare("UPDATE quizzes SET status = 'failed', status_detail = 'Interrupted by a restart — please generate again.' WHERE status = 'generating'").run();
  db().prepare("UPDATE decks SET status = 'failed', status_detail = 'Interrupted by a restart — please generate again.' WHERE status = 'generating'").run();
  // Tutor answers and lessons that were being written when the app closed keep their
  // last checkpoint and show "Interrupted · Retry".
  markInterruptedGenerations();
}

/**
 * Re-read PDFs from an older reader version and fix their stored text in
 * place: same sections, same chunk IDs (so citations, cards, mistakes and
 * progress stay linked). Topic titles that were copied from a broken heading
 * get the repaired heading. Runs once per file, quietly in the background.
 */
export async function repairOldPdfText() {
  const docs = db().prepare("SELECT id, course_id, stored_name FROM documents WHERE ext = 'pdf' AND status = 'ready' AND parser_version < ?").all(PARSER_VERSION) as { id: string; course_id: string; stored_name: string }[];
  for (const d of docs) {
    try {
      const file = filePath(d);
      if (!fs.existsSync(file)) {
        db().prepare("UPDATE documents SET parser_version = ? WHERE id = ?").run(PARSER_VERSION, d.id);
        continue;
      }
      const parsed = await parseDocument("pdf", fs.readFileSync(file), { withImages: false });
      const old = db().prepare("SELECT id, idx, title, content FROM sections WHERE document_id = ? ORDER BY idx").all(d.id) as { id: string; idx: number; title: string | null; content: string }[];
      db().transaction(() => {
        if (old.length === parsed.sections.length) {
          old.forEach((o, i) => {
            const n = parsed.sections[i];
            if (n.title === o.title && n.content === o.content) return;
            db().prepare("UPDATE sections SET title = ?, content = ? WHERE id = ?").run(n.title, n.content, o.id);
            // Chunks keep their IDs; when the count matches, refresh their text too.
            const chunks = db().prepare("SELECT id FROM chunks WHERE section_id = ? ORDER BY ord").all(o.id) as { id: string }[];
            const full = [n.title ? `# ${n.title}` : "", n.content].filter(Boolean).join("\n\n");
            const pieces = chunkText(full);
            if (pieces.length === chunks.length) chunks.forEach((c, k) => db().prepare("UPDATE chunks SET text = ? WHERE id = ?").run(pieces[k], c.id));
            if (o.title && n.title && o.title !== n.title) db().prepare("UPDATE topics SET title = ? WHERE course_id = ? AND title = ?").run(n.title.slice(0, 200), d.course_id, o.title);
          });
        }
        db().prepare("UPDATE documents SET parser_version = ? WHERE id = ?").run(PARSER_VERSION, d.id);
      })();
      invalidateRetrievalCache(d.course_id);
    } catch (e) {
      logEvent("warn", "ingest", `Text repair skipped for a PDF: ${(e as Error).message}`);
      db().prepare("UPDATE documents SET parser_version = ? WHERE id = ?").run(PARSER_VERSION, d.id);
    }
  }
  // Topic titles the AI copied from broken headings: match by letters, ignoring spaces.
  repairGarbledTitles();
}
