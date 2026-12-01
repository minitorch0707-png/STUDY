import { afterAll, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ll-graph-"));
process.env.LECTURELAB_DATA_DIR = tmp;
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

describe("knowledge map", () => {
  it("links files, notes and decks to topics, and joins topics that mean similar things", async () => {
    const { db, newId, nowIso } = await import("@/lib/db");
    const { toBlob } = await import("@/lib/rag/vector");
    const { createCourse } = await import("@/lib/services/courses");
    const { knowledgeGraph } = await import("@/lib/services/graph");
    const { updateSettings } = await import("@/lib/settings");
    updateSettings({ embeddingModel: "test" });
    const c1 = createCourse({ title: "Criminal Law" });
    const c2 = createCourse({ title: "Ethics" });
    const now = nowIso();
    const d = db();
    const doc = newId();
    d.prepare("INSERT INTO documents (id, course_id, stored_name, original_name, display_name, ext, size, sha256, status, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?, 'ready', ?, ?)").run(doc, c1.id, "a.pdf", "a.pdf", "Week 1", "pdf", 1, newId(), now, now);
    // Four topics: "intent" (law) and "intention" (ethics) mean similar things; two unrelated ones.
    const vec = (dir: number[]) => toBlob(dir);
    const topics: Record<string, { course: string; v: number[] }> = {
      intent: { course: c1.id, v: [1, 0.1, 0, 0] },
      causation: { course: c1.id, v: [0, 1, 0, 0] },
      intention: { course: c2.id, v: [0.95, 0.15, 0.05, 0] },
      virtue: { course: c2.id, v: [0, 0, 0, 1] },
    };
    const ids: Record<string, string> = {};
    let ord = 0;
    for (const [name, t] of Object.entries(topics)) {
      const tid = (ids[name] = newId());
      d.prepare("INSERT INTO topics (id, course_id, title, ord, created_at) VALUES (?,?,?,?,?)").run(tid, t.course, name, ord++, now);
      const sec = newId();
      d.prepare("INSERT INTO sections (id, document_id, idx, label, content) VALUES (?,?,?,?,?)").run(sec, doc, ord, `Page ${ord}`, name);
      d.prepare("INSERT INTO topic_sections (topic_id, section_id) VALUES (?,?)").run(tid, sec);
      d.prepare("INSERT INTO chunks (id, course_id, document_id, section_id, ord, text, embedding, embedding_model) VALUES (?,?,?,?,?,?,?, 'test')").run(newId(), t.course, doc, sec, 0, name, vec(t.v));
    }
    d.prepare("INSERT INTO notes (id, course_id, topic_id, title, content, kind, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?)").run(newId(), c1.id, ids.intent, "Intent notes", "x", "manual", now, now);

    const g = knowledgeGraph();
    const kinds = (k: string) => g.links.filter((l) => l.kind === k);
    expect(g.nodes.filter((n) => n.type === "course")).toHaveLength(2);
    expect(kinds("uses").length).toBe(4); // the file feeds all four topics
    expect(kinds("about").some((l) => l.source === `t:${ids.intent}`)).toBe(true); // note hangs off its topic
    const related = kinds("related").map((l) => [l.source, l.target].sort().join("|"));
    expect(kinds("related").some((l) => l.crossCourse)).toBe(true);
    expect(related).toContain([`t:${ids.intent}`, `t:${ids.intention}`].sort().join("|")); // across courses
    expect(related.some((r) => r.includes(ids.virtue))).toBe(false); // unrelated stays apart

    // One course only
    const g1 = knowledgeGraph(c1.id);
    expect(g1.nodes.filter((n) => n.type === "topic").map((n) => n.label).sort()).toEqual(["causation", "intent"]);
  });
});
