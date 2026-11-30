import { afterAll, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ll-rec-"));
process.env.LECTURELAB_DATA_DIR = tmp;
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

/** 16-bit PCM of `seconds` at 16 kHz: a tone (speech stand-in) or silence. */
function pcm(seconds: number, loud: boolean) {
  const n = seconds * 16000;
  const b = Buffer.alloc(n * 2);
  for (let i = 0; i < n; i++) b.writeInt16LE(loud ? Math.round(Math.sin(i / 8) * 8000) : 0, i * 2);
  return b;
}
const until = async (fn: () => boolean, ms = 5000) => {
  const end = Date.now() + ms;
  while (!fn()) {
    if (Date.now() > end) throw new Error("timed out");
    await new Promise((r) => setTimeout(r, 20));
  }
};

describe("lecture recordings", () => {
  it("transcribes pieces in order, skips silence, deletes audio and saves a timestamped transcript", async () => {
    // A stand-in for Whisper so the test needs no download.
    const calls: number[] = [];
    (globalThis as { __llAsr?: unknown }).__llAsr = Promise.resolve(async (audio: Float32Array) => {
      calls.push(audio.length);
      return { text: ` Piece ${calls.length} about mens rea. ` };
    });
    const { createCourse } = await import("@/lib/services/courses");
    const rec = await import("@/lib/services/recordings");
    const course = createCourse({ title: "Criminal Law" });
    const r = rec.createRecording({ courseId: course.id, title: "Week 3 lecture", source: "mic" });

    rec.addAudioChunk(r.id, 0, pcm(30, true));
    rec.addAudioChunk(r.id, 1, pcm(30, false)); // silence: must not reach the model
    rec.addAudioChunk(r.id, 2, pcm(30, true));
    rec.addAudioChunk(r.id, 2, pcm(30, true)); // a retried upload replaces, doesn't duplicate
    rec.finishRecording(r.id);
    await until(() => rec.getRecording(r.id)!.status === "ready");

    const done = rec.getRecording(r.id)!;
    expect(done.segments.map((s) => [s.idx, s.start_s, s.end_s])).toEqual([
      [0, 0, 30],
      [1, 30, 60],
      [2, 60, 90],
    ]);
    expect(done.segments[1].text).toBe("");
    expect(calls.every((n) => n === 30 * 16000)).toBe(true);
    expect(calls.length).toBe(2); // silent piece skipped; the retried piece is only transcribed once
    expect(fs.existsSync(path.join(tmp, "recordings", r.id))).toBe(false); // raw audio deleted

    const saved = rec.saveRecordingToCourse(r.id);
    expect(saved.documentId).toBeTruthy();
    expect(rec.saveRecordingToCourse(r.id).documentId).toBe(saved.documentId); // idempotent
  });

  it("writes one section per time block and labels it with the minute", async () => {
    const { transcriptMarkdown } = await import("@/lib/services/recordings");
    const { parseTranscript } = await import("@/lib/ingest/parsers/text");
    const segs = [0, 1, 2, 3, 4, 10, 11, 12].map((i) => ({ start_s: i * 60, end_s: i * 60 + 60, text: `Minute ${i} words.`, status: "done" as const }));
    const md = transcriptMarkdown("Week 3", segs);
    expect(md.startsWith("<!-- lecturelab:transcript -->\n# Week 3")).toBe(true);
    expect(md).toContain("## 0:00–5:00");
    expect(md).toContain("## 10:00–13:00");
    const parsed = parseTranscript(md);
    expect(parsed.sections.map((s) => s.label)).toEqual(["At 0:00", "At 10:00"]);
  });
});
