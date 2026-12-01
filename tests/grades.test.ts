import { describe, expect, it } from "vitest";
import { courseGradeSummary, findMarks, type GradeItem } from "@/lib/services/grades";

const item = (weight: number | null, score: number | null, out_of: number | null = 100): GradeItem =>
  ({ id: String(Math.random()), course_id: "c", title: "x", kind: "exam", weight, score, out_of, due_date: null, event_id: null, feedback: null, document_id: null, created_at: "" }) as GradeItem;

describe("grade maths (no AI)", () => {
  it("works out average, secured points and what's needed", () => {
    // Midterm 30% → 80%, essay 25% → 30/40 (75%), final 45% not marked yet.
    const s = courseGradeSummary([item(30, 80), item(25, 30, 40), item(45, null)], 75);
    expect(s.secured).toBe(42.8); // 30×0.8 + 25×0.75 = 24 + 18.75
    expect(s.markedWeight).toBe(55);
    expect(s.average).toBe(77.7); // 42.75 / 55
    expect(s.remaining).toBe(45);
    expect(s.needed).toBe(71.7); // (75 − 42.75) / 45
    expect(s.weightsIncomplete).toBe(false);
  });
  it("is honest about missing weights and impossible targets", () => {
    const s = courseGradeSummary([item(50, 20), item(null, 90)], 90);
    expect(s.weightsIncomplete).toBe(true);
    expect(s.unweighted).toBe(1);
    expect(s.needed).toBeGreaterThan(100);
    expect(courseGradeSummary([]).average).toBeNull();
  });
  it("finds marks written on a returned paper", () => {
    const m = findMarks("Well argued. Total: 34 / 40\nGrade: 85%\nPage 3 of 7 (not a mark: 7/3 is ignored)");
    expect(m.map((x) => [x.score, x.out_of])).toEqual([
      [34, 40],
      [85, 100],
    ]);
  });
});
