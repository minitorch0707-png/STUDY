import { afterAll, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ll-pod-"));
process.env.LECTURELAB_DATA_DIR = tmp;
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

describe("Podcast Studio", () => {
  it("writes chapters one by one, keeps only real sources, and can retry a failed chapter", async () => {
    const { db } = await import("@/lib/db");
    const { setProvidersForTests } = await import("@/lib/ai");
    const { getPodcast, writePodcast, retryPodcast, podcastTranscript } = await import("@/lib/services/podcasts");
    const now = new Date().toISOString();
    db().prepare("INSERT INTO courses (id, title, code, color, created_at, updated_at) VALUES ('c1', 'Criminal Law', 'LAW 101', 'indigo', ?, ?)").run(now, now);
    db().prepare("INSERT INTO documents (id, course_id, stored_name, original_name, display_name, ext, size, sha256, status, created_at, updated_at) VALUES ('d1', 'c1', 'x', 'x.pdf', 'Week 3 slides', 'pdf', 1, 'h', 'ready', ?, ?)").run(now, now);
    db().prepare("INSERT INTO sections (id, document_id, idx, label, title, content) VALUES ('s1', 'd1', 1, 'Slide 4', 'Mens rea', 'Mens rea is the guilty mind.')").run();
    db().prepare("INSERT INTO chunks (id, course_id, document_id, section_id, ord, text) VALUES ('k1', 'c1', 'd1', 's1', 0, 'Mens rea is the guilty mind. Recklessness is conscious risk-taking.')").run();
    for (const [id, title] of [["t1", "Mens rea"], ["t2", "Recklessness"]]) db().prepare("INSERT INTO topics (id, course_id, title, ord, created_at) VALUES (?, 'c1', ?, 0, ?)").run(id, title, now);
    db().prepare("INSERT INTO podcasts (id, course_id, title, focus, status, chapters, created_at, updated_at) VALUES ('p1', 'c1', 'LAW 101', 'explain', 'writing', ?, ?, ?)").run(
      JSON.stringify([
        { title: "Mens rea", status: "waiting", lines: [], sources: [], topicId: "t1" },
        { title: "Recklessness", status: "waiting", lines: [], sources: [], topicId: "t2" },
      ]),
      now,
      now,
    );
    let calls = 0;
    const lines = Array.from({ length: 8 }, (_, i) => ({ host: i % 2 ? "B" : "A", text: `Line ${i} about the guilty mind [S1].`, sources: [1, 7] }));
    setProvidersForTests({
      name: "test",
      model: "t",
      chat: async () => {
        calls++;
        if (calls === 2) throw new Error("engine stalled");
        return { text: JSON.stringify({ lines }) };
      },
      stream: async function* () {},
    } as never);

    await writePodcast("p1");
    let p = getPodcast("p1")!;
    expect(p.status).toBe("partial");
    expect(p.chapters[0].status).toBe("ready");
    expect(p.chapters[0].lines[0]).toEqual({ host: "A", text: "Line 0 about the guilty mind.", sources: [1] }); // [S1] not spoken, source 7 doesn't exist
    expect(p.chapters[1].status).toBe("failed");

    retryPodcast("p1");
    await writePodcast("p1"); // what the background job does
    p = getPodcast("p1")!;
    expect(p.status).toBe("ready");
    expect(calls).toBe(3); // the retry rewrote only the failed chapter
    expect(podcastTranscript(p)).toContain("Maya: Line 0 about the guilty mind.  [Week 3 slides, Slide 4]");
    setProvidersForTests(undefined, undefined);
  });
});
