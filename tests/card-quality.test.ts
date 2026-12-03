import { describe, expect, it } from "vitest";
import { checkCard } from "@/lib/learning/card-quality";

const ok = (f: string, b = "A short answer.") => checkCard(f, b, { hasSource: true });

describe("flashcard quality gate", () => {
  it("rejects cards that point at the sources without naming the subject", () => {
    expect(ok("What's the second major element according to the sources?").ok).toBe(false);
    expect(ok("What is the third factor listed in the slides?").ok).toBe(false);
    expect(ok("What does this process produce?").ok).toBe(false);
    expect(ok("What is it?").ok).toBe(false);
  });
  it("keeps cards that name what they ask about, and drops the 'according to' filler", () => {
    const c = ok("According to the sources, what is the second stage of photosynthesis?", "The Calvin cycle.");
    expect(c.ok).toBe(true);
    expect(c.front).toBe("What is the second stage of photosynthesis?");
    expect(ok("What does RuBisCO capture?", "Carbon dioxide.").ok).toBe(true);
    expect(ok("Mens rea", "The guilty mind.").ok).toBe(true);
  });
  it("needs one idea, a short answer and an exact source", () => {
    expect(ok("What is mitosis? What is meiosis?").ok).toBe(false);
    expect(ok("What is mitosis?", Array(40).fill("word").join(" ")).ok).toBe(false);
    expect(checkCard("What is mitosis?", "Cell division into two identical cells.", { hasSource: false }).ok).toBe(false);
  });
  it("cleans citation markers and bold from the text", () => {
    const c = ok("What is **chlorophyll**? [S2]", "The green pigment that absorbs light [S1].");
    expect(c.front).toBe("What is chlorophyll?");
    expect(c.back).toBe("The green pigment that absorbs light.");
  });
});
