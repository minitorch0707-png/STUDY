import { afterAll, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ll-syl-"));
process.env.LECTURELAB_DATA_DIR = tmp;
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

describe("AI-checked syllabus dates", () => {
  it("keeps only quoted, real dates; never overwrites; flags odd weight totals", async () => {
    const { db } = await import("@/lib/db");
    const { setProvidersForTests } = await import("@/lib/ai");
    const { aiCheckSyllabus, validDate } = await import("@/lib/services/syllabus-ai");
    expect(validDate("2026-02-30")).toBeNull();
    expect(validDate("2026-10-20")).toBe("2026-10-20");

    const now = new Date().toISOString();
    db().prepare("INSERT INTO courses (id, title, color, created_at, updated_at) VALUES ('c1', 'Criminal Law', 'indigo', ?, ?)").run(now, now);
    db().prepare("INSERT INTO documents (id, course_id, stored_name, original_name, display_name, ext, size, sha256, kind, status, created_at, updated_at) VALUES ('d1', 'c1', 'x', 'syl.pdf', 'Syllabus', 'pdf', 1, 'h', 'syllabus', 'ready', ?, ?)").run(now, now);
    db().prepare("INSERT INTO sections (id, document_id, idx, label, title, content) VALUES ('s1', 'd1', 2, 'Page 2', 'Assessment', ?)").run(
      "| Midterm exam | 30% | October 20 |\n| Research essay | 40% | due 11/3 |\n| Participation | 10% | Week 6 |",
    );
    // Something the student already confirmed by hand must survive untouched.
    db().prepare("INSERT INTO calendar_events (id, course_id, title, kind, date, weight, confirmed, origin, created_at) VALUES ('e1', 'c1', 'Midterm exam', 'exam', '2026-10-20', 30, 1, 'manual', ?)").run(now);

    const rows = [
      { title: "Midterm exam", kind: "exam", raw_date: "October 20", date: "2026-10-20", weight: 30, evidence: "Midterm exam | 30% | October 20", part: 2, unsure: null },
      { title: "Research essay", kind: "assignment", raw_date: "11/3", date: "2026-11-03", weight: 40, evidence: "Research essay | 40% | due 11/3", part: 2, unsure: "11/3 could be 3 November or 11 March." },
      { title: "Participation", kind: "other", raw_date: "Week 6", date: null, weight: 10, evidence: "Participation | 10% | Week 6", part: 2, unsure: null },
      { title: "Final exam", kind: "exam", raw_date: "December 12", date: "2026-12-12", weight: 50, evidence: "Final exam | 50% | December 12", part: 2, unsure: null }, // invented
    ];
    setProvidersForTests({ name: "test", model: "t", chat: async () => ({ text: JSON.stringify({ rows }) }), stream: async function* () {} } as never);

    const r = await aiCheckSyllabus("c1");
    expect(r.added).toBe(1); // the essay
    expect(r.duplicates).toBe(1); // midterm already there
    expect(r.rejected).toBe(1); // the made-up final exam
    expect(r.unplaced.map((u) => u.title)).toEqual(["Participation"]);
    const essay = db().prepare("SELECT * FROM calendar_events WHERE title = 'Research essay'").get() as { confirmed: number; review_note: string; origin: string };
    expect(essay).toMatchObject({ confirmed: 0, origin: "ai" });
    expect(essay.review_note).toContain("11 March");
    expect(db().prepare("SELECT confirmed, weight FROM calendar_events WHERE id = 'e1'").get()).toEqual({ confirmed: 1, weight: 30 });
    expect(r.notes[0]).toContain("70%");
    setProvidersForTests(undefined, undefined);
  });
});
