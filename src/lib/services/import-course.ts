import JSZip from "jszip";
import path from "node:path";
import { db, newId, nowIso } from "@/lib/db";
import { createCourse } from "./courses";
import { addUpload } from "./documents";
import { EXPORT_VERSION } from "./export";

/**
 * Import a course ZIP made by "Export course" (on this computer or another).
 * First a dry run shows the plan; nothing is written until the student agrees.
 *  - The course is matched by name and code, otherwise created.
 *  - Notes keep their IDs: one that's already here is left alone (your edits win).
 *  - Files are re-processed like a normal upload; identical files are skipped.
 *  - Flashcards go into an "Imported flashcards" deck, skipping ones already here.
 * Only paths listed in the manifest, inside notes/, sources/ or practice/, are read.
 */
const MAX_ZIP_FILES = 2000;
const MAX_TOTAL = 1024 * 1024 * 1024;

interface Manifest {
  format: string;
  version: number;
  course: { title: string; code: string | null; semester: string | null };
  documents: { id: string; name: string; ext: string; size: number; sha256: string; path: string | null }[];
  notes: { id: string; title: string; path: string }[];
  flashcards: { count: number; path: string } | null;
}

const safe = (p: string | null | undefined, dir: string) => {
  if (!p) return null;
  const n = path.posix.normalize(p);
  return n.startsWith(`${dir}/`) && !n.includes("..") && !path.posix.isAbsolute(n) ? n : null;
};

/** Split a CSV line-aware (quotes, doubled quotes, newlines inside quotes). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  if (cell || row.length) rows.push([...row, cell]);
  return rows.filter((r) => r.some((c) => c.trim()));
}

function stripFrontMatter(md: string) {
  return md.replace(/^---\n[\s\S]*?\n---\n+/, "").replace(/^# .*\n+/, "").replace(/\n## Sources\n[\s\S]*$/, "").trim();
}

export async function importCourseZip(buf: Buffer, opts: { dryRun: boolean }) {
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(buf);
  } catch {
    throw new Error("That file isn't a ZIP. Choose a course export (a .zip from Export course).");
  }
  const entries = Object.values(zip.files);
  if (entries.length > MAX_ZIP_FILES) throw new Error("This ZIP has too many files to be a LectureLab export.");
  const mf = zip.file("manifest.json");
  if (!mf) throw new Error("No manifest.json inside. Only ZIPs made with Export course can be imported.");
  let manifest: Manifest;
  try {
    manifest = JSON.parse(await mf.async("string"));
  } catch {
    throw new Error("The manifest in this ZIP is damaged.");
  }
  if (manifest.format !== "lecturelab-course") throw new Error("This ZIP wasn't made by LectureLab's Export course.");
  if (manifest.version > EXPORT_VERSION) throw new Error("This export is from a newer LectureLab. Update the app, then import it.");
  const declared = manifest.documents.reduce((a, d) => a + (d.size || 0), 0);
  if (declared > MAX_TOTAL) throw new Error("The files in this export are larger than 1 GB in total.");

  const d = db();
  const existing = d.prepare("SELECT id FROM courses WHERE lower(title) = lower(?) AND COALESCE(lower(code), '') = COALESCE(lower(?), '')").get(manifest.course.title, manifest.course.code) as { id: string } | undefined;
  const hasNote = d.prepare("SELECT 1 FROM notes WHERE id = ?");
  const hasFile = existing ? d.prepare("SELECT 1 FROM documents WHERE course_id = ? AND sha256 = ?") : null;

  const notes = manifest.notes.map((n) => ({ ...n, path: safe(n.path, "notes"), exists: Boolean(hasNote.get(n.id)) }));
  const files = manifest.documents.map((x) => ({ ...x, path: safe(x.path, "sources"), exists: Boolean(existing && hasFile!.get(existing.id, x.sha256)) }));
  const csvPath = safe(manifest.flashcards?.path, "practice");
  const cardRows = csvPath && zip.file(csvPath) ? parseCsv((await zip.file(csvPath)!.async("string")).replace(/^﻿/, "")).slice(1) : [];
  const hasCard = d.prepare("SELECT 1 FROM cards WHERE id = ?");
  const cards = cardRows.filter((r) => r.length >= 3 && r[1].trim() && r[2].trim()).map(([deck, front, back, id]) => ({ deck, front, back, id: id?.trim() || null, exists: Boolean(id && hasCard.get(id.trim())) }));

  const plan = {
    course: { title: manifest.course.title, code: manifest.course.code, action: existing ? ("merge" as const) : ("create" as const) },
    notes: { add: notes.filter((n) => n.path && !n.exists).length, skip: notes.filter((n) => n.exists).length },
    files: { add: files.filter((f) => f.path && !f.exists && zip.file(f.path)).length, skip: files.filter((f) => f.exists).length, missing: files.filter((f) => !f.path || !zip.file(f.path)).length },
    cards: { add: cards.filter((c) => !c.exists).length, skip: cards.filter((c) => c.exists).length },
  };
  if (opts.dryRun) return { plan, courseId: existing?.id ?? null };

  const courseId = existing?.id ?? createCourse({ title: manifest.course.title.slice(0, 200), code: manifest.course.code ?? undefined, semester: manifest.course.semester ?? undefined } as never).id;
  const now = nowIso();
  for (const n of notes) {
    if (!n.path || n.exists) continue;
    const md = await zip.file(n.path)?.async("string");
    if (md == null) continue;
    d.prepare("INSERT INTO notes (id, course_id, topic_id, title, content, kind, created_at, updated_at) VALUES (?, ?, NULL, ?, ?, 'manual', ?, ?)").run(n.id, courseId, n.title.slice(0, 200), stripFrontMatter(md).slice(0, 500_000), now, now);
  }
  const uploads = [];
  for (const f of files) {
    if (!f.path || f.exists) continue;
    const entry = zip.file(f.path);
    if (!entry) continue;
    const data = await entry.async("nodebuffer");
    uploads.push(addUpload(courseId, path.posix.basename(f.path), data));
  }
  const fresh = cards.filter((c) => !c.exists);
  if (fresh.length) {
    const deckId = newId();
    d.transaction(() => {
      d.prepare("INSERT INTO decks (id, course_id, title, status, created_at) VALUES (?, ?, 'Imported flashcards', 'ready', ?)").run(deckId, courseId, now);
      const ins = d.prepare("INSERT INTO cards (id, deck_id, front, back, state, due_at, created_at, updated_at) VALUES (?, ?, ?, ?, 'new', ?, ?, ?)");
      for (const c of fresh) ins.run(c.id && !hasCard.get(c.id) ? c.id : newId(), deckId, c.front.slice(0, 2000), c.back.slice(0, 4000), now, now, now);
    })();
  }
  return { plan, courseId, failedFiles: uploads.filter((u) => !u.ok).map((u) => ("error" in u ? u.error : "")) };
}
