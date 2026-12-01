import "server-only";
import { db, newId, nowIso } from "@/lib/db";

/** Sketch pad drawings (Excalidraw scenes) saved on this computer. */
export interface SketchRow {
  id: string;
  course_id: string | null;
  topic_id: string | null;
  title: string;
  scene: string;
  thumbnail: string | null;
  created_at: string;
  updated_at: string;
}

export function listSketches() {
  return db()
    .prepare("SELECT s.id, s.title, s.thumbnail, s.course_id, s.topic_id, s.updated_at, c.title course_title FROM sketches s LEFT JOIN courses c ON c.id = s.course_id ORDER BY s.updated_at DESC LIMIT 200")
    .all() as (Omit<SketchRow, "scene" | "created_at"> & { course_title: string | null })[];
}
export const getSketch = (id: string) => db().prepare("SELECT * FROM sketches WHERE id = ?").get(id) as SketchRow | undefined;

export function createSketch(input: { title?: string; courseId?: string | null; topicId?: string | null }) {
  const id = newId();
  const now = nowIso();
  db()
    .prepare("INSERT INTO sketches (id, course_id, topic_id, title, scene, created_at, updated_at) VALUES (?,?,?,?, '{}', ?, ?)")
    .run(id, input.courseId ?? null, input.topicId ?? null, (input.title ?? "").trim().slice(0, 120) || "Untitled sketch", now, now);
  return getSketch(id)!;
}

export function updateSketch(id: string, patch: { title?: string; scene?: string; thumbnail?: string | null; courseId?: string | null }) {
  const s = getSketch(id);
  if (!s) return null;
  if (patch.scene && patch.scene.length > 20_000_000) throw new Error("This sketch is too large to save.");
  db()
    .prepare("UPDATE sketches SET title = ?, scene = ?, thumbnail = ?, course_id = ?, updated_at = ? WHERE id = ?")
    .run(
      patch.title !== undefined ? patch.title.trim().slice(0, 120) || "Untitled sketch" : s.title,
      patch.scene ?? s.scene,
      patch.thumbnail !== undefined ? patch.thumbnail : s.thumbnail,
      patch.courseId !== undefined ? patch.courseId : s.course_id,
      nowIso(),
      id,
    );
  return getSketch(id);
}
export const deleteSketch = (id: string) => db().prepare("DELETE FROM sketches WHERE id = ?").run(id);
