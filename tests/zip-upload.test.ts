import { describe, expect, it } from "vitest";
import JSZip from "jszip";

describe("course ZIP uploads", () => {
  it("unpacks readable files with their folder name and skips junk", async () => {
    const { expandZip, isZip } = await import("@/lib/ingest/zip");
    const z = new JSZip();
    z.file("CRJS 3356/Week 3/Slides.pdf", "%PDF-1.4 fake");
    z.file("CRJS 3356/Week 3/Reading.docx", "x");
    z.file("CRJS 3356/Week 3/lecture.mp4", "x");
    z.file("CRJS 3356/logo.png", "x");
    z.file("__MACOSX/CRJS 3356/._Slides.pdf", "x");
    z.file("CRJS 3356/.DS_Store", "x");
    const buf = await z.generateAsync({ type: "nodebuffer" });
    expect(isZip("CRJS 3356.zip", buf)).toBe(true);
    expect(isZip("deck.pptx", buf)).toBe(false); // PowerPoint files are ZIPs inside: not a course download
    const { files, skipped } = await expandZip(buf);
    expect(files.map((f) => f.name).sort()).toEqual(["Week 3 - Reading.docx", "Week 3 - Slides.pdf"]);
    expect(skipped.sort()).toEqual(["lecture.mp4", "logo.png"]);
  });
});
