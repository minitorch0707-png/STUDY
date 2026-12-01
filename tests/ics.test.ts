import { afterAll, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ll-ics-"));
process.env.LECTURELAB_DATA_DIR = tmp;
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

describe("calendar export", () => {
  it("exports only confirmed dates, with stable IDs and escaped text", async () => {
    const { db } = await import("@/lib/db");
    const { calendarIcs } = await import("@/lib/services/ics");
    const now = new Date().toISOString();
    db().prepare("INSERT INTO courses (id, title, code, color, created_at, updated_at) VALUES ('c1', 'Criminal Law', 'LAW 101', 'indigo', ?, ?)").run(now, now);
    const ins = db().prepare("INSERT INTO calendar_events (id, course_id, title, kind, date, weight, confirmed, all_day, start_time, created_at) VALUES (?, 'c1', ?, ?, ?, ?, ?, ?, ?, ?)");
    ins.run("e1", "Midterm, part 1; essay", "exam", "2026-10-20", 30, 1, 1, null, now);
    ins.run("e2", "Guess", "exam", "2026-10-21", null, 0, 1, null, now); // not confirmed
    ins.run("e3", "Lab", "assignment", "2026-12-31", null, 1, 0, "14:30", now);
    const { ics, count } = calendarIcs();
    expect(count).toBe(2);
    expect(ics).toContain("UID:e1@lecturelab.local");
    expect(ics).toContain("SUMMARY:LAW 101: Midterm\\, part 1\; essay");
    expect(ics).toContain("DTSTART;VALUE=DATE:20261020");
    expect(ics).toContain("DTEND;VALUE=DATE:20261021");
    expect(ics).toContain("DTSTART:20261231T143000");
    expect(ics).not.toContain("Guess");
    expect(ics.split("\r\n").every((l) => Buffer.byteLength(l) <= 75)).toBe(true);
  });
});
