import { describe, expect, it } from "vitest";
import { sortLectures } from "@/lib/learning/lecture-order";

describe("lecture order", () => {
  it("puts Lecture 2 before Lecture 10 by file name", () => {
    const names = ["Lecture 10 - Torts.pptx", "Lecture 2 - Contracts.pptx", "Lecture 1 - Intro.pdf", "Week 12 notes.docx", "Week 3 notes.docx"];
    expect(sortLectures(names.map((name) => ({ name }))).map((x) => x.name)).toEqual(["Lecture 1 - Intro.pdf", "Lecture 2 - Contracts.pptx", "Lecture 10 - Torts.pptx", "Week 3 notes.docx", "Week 12 notes.docx"]);
  });
  it("lets a manual position win, and keeps unpositioned files in natural order after it", () => {
    const out = sortLectures([{ name: "Lecture 1" }, { name: "Lecture 2", position: 1 }, { name: "Lecture 3", position: 0 }, { name: "Lecture 10" }]);
    expect(out.map((x) => x.name)).toEqual(["Lecture 3", "Lecture 2", "Lecture 1", "Lecture 10"]);
  });
});
