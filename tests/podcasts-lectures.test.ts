import { afterAll, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ll-podlec-"));
process.env.LECTURELAB_DATA_DIR = tmp;
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

describe("Lecture-first podcasts", () => {
  it("makes one episode per lecture in natural order, topics as chapters, and calls thin output a quick recap", async () => {
    const { db } = await import("@/lib/db");
    const { setProvidersForTests } = await import("@/lib/ai");
    const { courseLectures, createLecturePodcasts, listPodcasts, writePodcast } = await import("@/lib/services/podcasts");
    const now = new Date().toISOString();
    db().prepare("INSERT INTO courses (id, title, code, color, created_at, updated_at) VALUES ('c1', 'Biology', 'BIO', 'rose', ?, ?)").run(now, now);
    const doc = (id: string, name: string, kind = "lecture") =>
      db().prepare("INSERT INTO documents (id, course_id, stored_name, original_name, display_name, ext, size, sha256, status, kind, section_count, created_at, updated_at) VALUES (?, 'c1', 'x', ?, ?, 'pptx', 1, ?, 'ready', ?, 2, ?, ?)").run(id, `${name}.pptx`, name, id, kind, now, now);
    doc("d10", "Lecture 10 - Ecology");
    doc("d2", "Lecture 2 - Cells");
    doc("dsyl", "Syllabus", "syllabus");
    let n = 0;
    for (const [docId, topics] of [["d2", ["Cell membrane", "Organelles"]], ["d10", ["Food webs"]]] as const)
      topics.forEach((t, i) => {
        n++;
        db().prepare("INSERT INTO sections (id, document_id, idx, label, title, content) VALUES (?, ?, ?, ?, ?, ?)").run(`s${n}`, docId, i, `Slide ${i + 1}`, t, `${t} explained.`);
        db().prepare("INSERT INTO chunks (id, course_id, document_id, section_id, ord, text) VALUES (?, 'c1', ?, ?, 0, ?)").run(`k${n}`, docId, `s${n}`, `${t} explained with an example.`);
        db().prepare("INSERT INTO topics (id, course_id, title, ord, created_at) VALUES (?, 'c1', ?, ?, ?)").run(`t${n}`, t, n, now);
        db().prepare("INSERT INTO topic_sections (topic_id, section_id) VALUES (?, ?)").run(`t${n}`, `s${n}`);
      });

    expect(courseLectures("c1").map((l) => l.name)).toEqual(["Lecture 2 - Cells", "Lecture 10 - Ecology"]); // the syllabus is not a lecture

    const prompts: string[] = [];
    setProvidersForTests({
      name: "test",
      model: "t",
      chat: async (o: { messages: { content: string }[] }) => {
        prompts.push(o.messages[1].content);
        return { text: JSON.stringify({ lines: [{ host: "A", text: "Short line.", sources: [1] }, { host: "B", text: "Another.", sources: [1] }, { host: "A", text: "Done.", sources: [] }] }) };
      },
      stream: async function* () {},
    } as never);

    expect(createLecturePodcasts("c1", "walkthrough")).toEqual({ created: 2, skipped: 0 });
    for (const p of listPodcasts()) await writePodcast(p.id as string);
    const eps = listPodcasts();
    expect(eps.map((e) => e.title)).toEqual(["Lecture 2 - Cells", "Lecture 10 - Ecology"]);
    expect(eps[0].chapters.map((c) => c.title)).toEqual(["Cell membrane", "Organelles"]);
    expect(prompts[0]).toContain("Never pad");
    expect(eps.every((e) => e.style === "recap")).toBe(true); // a 9-word "walkthrough" is honestly a quick recap
    expect(createLecturePodcasts("c1", "walkthrough").created).toBe(2); // an episode relabelled as a recap does not count as the walkthrough
    setProvidersForTests(undefined, undefined);
  });
});
