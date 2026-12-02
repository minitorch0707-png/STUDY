import { afterAll, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ll-titles-"));
process.env.LECTURELAB_DATA_DIR = tmp;
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

describe("garbled title repair", () => {
  it("spots broken titles but leaves normal ones alone", async () => {
    const { looksGarbled } = await import("@/lib/services/title-repair");
    expect(looksGarbled("P HILOSOP HY OF THE YOUTH CRIMINAL JUSTICE ACT")).toBe(true);
    expect(looksGarbled("YOUTH C OURTS")).toBe(true);
    expect(looksGarbled("Y O U T H")).toBe(true);
    expect(looksGarbled("Mens rea and actus reus")).toBe(false);
    expect(looksGarbled("PHILOSOPHY OF THE YCJA")).toBe(false);
    expect(looksGarbled("Section 7 of the Charter")).toBe(false);
  });

  it("fixes titles by matching letters against the re-read text", async () => {
    const { db } = await import("@/lib/db");
    const { repairGarbledTitles } = await import("@/lib/services/title-repair");
    const now = new Date().toISOString();
    db().prepare("INSERT INTO courses (id, title, color, created_at, updated_at) VALUES ('c1', 'Youth Justice', 'indigo', ?, ?)").run(now, now);
    db().prepare("INSERT INTO documents (id, course_id, stored_name, original_name, display_name, ext, size, sha256, status, created_at, updated_at) VALUES ('d1', 'c1', 'x', 'x.pdf', 'Week 2', 'pdf', 1, 'h', 'ready', ?, ?)").run(now, now);
    db().prepare("INSERT INTO sections (id, document_id, idx, label, title, content) VALUES ('s1', 'd1', 1, 'Page 1', 'PHILOSOPHY OF THE YOUTH CRIMINAL JUSTICE ACT', 'Youth Courts\nPrinciples of sentencing')").run();
    const ins = db().prepare("INSERT INTO topics (id, course_id, title, ord, created_at) VALUES (?, 'c1', ?, 0, ?)");
    ins.run("t1", "P HILOSOP HY OF THE YOUTH CRIMINAL JUSTICE ACT", now);
    ins.run("t2", "Y OUTH C OURTS", now);
    ins.run("t3", "Mens rea", now);
    expect(repairGarbledTitles()).toBe(2);
    const titles = db().prepare("SELECT id, title FROM topics ORDER BY id").all();
    expect(titles).toEqual([
      { id: "t1", title: "Philosophy of the Youth Criminal Justice Act" },
      { id: "t2", title: "Youth Courts" },
      { id: "t3", title: "Mens rea" },
    ]);
  });
});
