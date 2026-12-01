import { afterAll, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ll-scope-"));
process.env.LECTURELAB_DATA_DIR = tmp;
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

describe("tutor scope across courses", () => {
  it("keeps evidence from every chosen course and none from others", async () => {
    const { db } = await import("@/lib/db");
    const { retrieveAcross } = await import("@/lib/rag/retrieve");
    const now = new Date().toISOString();
    const course = (id: string, code: string, texts: string[]) => {
      db().prepare("INSERT INTO courses (id, title, code, color, created_at, updated_at) VALUES (?, ?, ?, 'indigo', ?, ?)").run(id, code, code, now, now);
      db().prepare("INSERT INTO documents (id, course_id, stored_name, original_name, display_name, ext, size, sha256, status, created_at, updated_at) VALUES (?, ?, 'x', 'x.pdf', 'Slides', 'pdf', 1, ?, 'ready', ?, ?)").run(`d-${id}`, id, id, now, now);
      texts.forEach((t, i) => {
        db().prepare("INSERT INTO sections (id, document_id, idx, label, title, content) VALUES (?, ?, ?, ?, NULL, ?)").run(`s-${id}-${i}`, `d-${id}`, i + 1, `Slide ${i + 1}`, t);
        db().prepare("INSERT INTO chunks (id, course_id, document_id, section_id, ord, text) VALUES (?, ?, ?, ?, 0, ?)").run(`k-${id}-${i}`, id, `d-${id}`, `s-${id}-${i}`, t);
      });
    };
    // LAW mentions intention a lot, so on its own it would win every slot.
    course("law", "LAW 101", ["Intention and decision making in criminal law", "Intention: direct and oblique intention", "Intention and recklessness compared", "Mens rea means intention"]);
    course("psy", "PSY 100", ["Decision making and cognitive biases", "Memory and attention"]);
    course("bio", "BIO 101", ["Decision making in cells? Intention of enzymes"]);
    const r = await retrieveAcross({ courseIds: ["law", "psy"], courseLabels: new Map([["law", "LAW 101"], ["psy", "PSY 100"]]), query: "intention decision making", limit: 4 });
    const names = r.chunks.map((c) => c.documentName);
    expect(names.some((n) => n.startsWith("PSY 100"))).toBe(true);
    expect(names.some((n) => n.startsWith("LAW 101"))).toBe(true);
    expect(r.chunks.some((c) => c.documentId === "d-bio")).toBe(false);
  });
});
