import { afterAll, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import JSZip from "jszip";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ll-export-"));
process.env.LECTURELAB_DATA_DIR = tmp;
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

describe("course export", () => {
  it("writes Markdown notes, flashcards and a manifest, leaving chats out", async () => {
    const { db } = await import("@/lib/db");
    const { exportCourse, quizPack } = await import("@/lib/services/export");
    const now = new Date().toISOString();
    db().prepare("INSERT INTO courses (id, title, code, color, created_at, updated_at) VALUES ('c1', 'Criminal Law', 'LAW 101', 'indigo', ?, ?)").run(now, now);
    db().prepare("INSERT INTO topics (id, course_id, title, ord, created_at) VALUES ('t1', 'c1', 'Mens rea', 0, ?)").run(now);
    for (const n of ["n1", "n2"]) db().prepare("INSERT INTO notes (id, course_id, topic_id, title, content, created_at, updated_at) VALUES (?, 'c1', 't1', 'Mens rea: notes', '- guilty mind', ?, ?)").run(n, now, now);
    db().prepare("INSERT INTO decks (id, course_id, title, status, created_at) VALUES ('d1', 'c1', 'Deck', 'ready', ?)").run(now);
    db().prepare(`INSERT INTO cards (id, deck_id, front, back, due_at, created_at, updated_at) VALUES ('k1', 'd1', 'What is "mens rea"?', 'Guilty mind, the mental element', ?, ?, ?)`).run(now, now, now);

    const { buf, name } = await exportCourse("c1", { attachments: true });
    expect(name).toBe("LAW-101-lecturelab.zip");
    const zip = await JSZip.loadAsync(buf);
    const manifest = JSON.parse(await zip.file("manifest.json")!.async("string"));
    expect(manifest.version).toBe(1);
    expect(manifest.notes).toHaveLength(2);
    // Two notes with the same title get distinct file names.
    expect(new Set(manifest.notes.map((n: { path: string }) => n.path)).size).toBe(2);
    expect(manifest.excluded).toContain("tutor chats");
    expect(await zip.file(manifest.notes[0].path)!.async("string")).toContain("guilty mind");
    expect(await zip.file("practice/flashcards.csv")!.async("string")).toContain('"What is ""mens rea""?"');
    expect(await zip.file("README.md")!.async("string")).toContain("LAW 101");

    const pack = quizPack("c1").pack;
    expect(pack.cards).toEqual([{ front: 'What is "mens rea"?', back: "Guilty mind, the mental element", deck: "Deck" }]);
  });
});
