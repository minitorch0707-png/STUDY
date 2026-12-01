import { describe, expect, it } from "vitest";
import { normaliseMath } from "@/components/learning";

describe("maths in answers", () => {
  it("turns \\( \\) and \\[ \\] into KaTeX dollar forms", () => {
    expect(normaliseMath("Elasticity is \\(E = \\frac{a}{b}\\).")).toBe("Elasticity is $E = \\frac{a}{b}$.");
    expect(normaliseMath("\\[x^2 + 1\\]")).toBe("$$x^2 + 1$$");
  });
  it("keeps prices as text, not formulas", () => {
    expect(normaliseMath("It costs $5 and $10.50 a week.")).toBe("It costs \\$5 and \\$10.50 a week.");
  });
  it("leaves real formulas alone", () => {
    expect(normaliseMath("Solve $2x = 4$ and $$y = mx + c$$")).toBe("Solve $2x = 4$ and $$y = mx + c$$");
  });
});
