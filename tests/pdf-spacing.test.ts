import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

describe("PDF text spacing", () => {
  it("keeps letter-spaced headings as whole words", async () => {
    const { parsePdf } = await import("@/lib/ingest/parsers/pdf");
    const r = await parsePdf(fs.readFileSync(path.join(__dirname, "..", "test-fixtures", "files", "letter-spaced-heading.pdf")));
    const s = r.sections[0];
    expect(s.title).toBe("PHILOSOPHY OF YOUTH COURTS");
    expect(s.content).toContain("Youth justice in Canada balances accountability and rehabilitation.");
    expect(s.content).toContain("PHILOSOPHY OF THE"); // a title drawn in broken pieces
  });

  it("joins single spaced-out letters but leaves normal words alone", async () => {
    const { fixSpacedLetters } = await import("@/lib/ingest/parsers/pdf");
    expect(fixSpacedLetters("Intro: P H I L O S O P H Y today")).toBe("Intro: PHILOSOPHY today");
    expect(fixSpacedLetters("I am a student")).toBe("I am a student");
  });
});
