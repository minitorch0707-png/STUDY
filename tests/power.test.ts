import { describe, expect, it } from "vitest";
import { toOutline } from "@/components/mindmap";
import { cardToAnkiHtml } from "@/lib/services/anki";

describe("mind map outline", () => {
  it("keeps headings and bullets, drops citations and code, shortens paragraphs", () => {
    const md = "## Key concepts\n\n**Intention**: aiming at the result [S1]. More detail follows here.\n\n- Recklessness is risk-taking [S2, S3].\n\n```mermaid\nflowchart LR\n```\n\n| a | b |";
    expect(toOutline("Mens rea", md)).toBe("# Mens rea\n## Key concepts\n- **Intention**: aiming at the result.\n- Recklessness is risk-taking.");
  });
});

describe("Anki export", () => {
  it("turns card text into safe Anki HTML", () => {
    expect(cardToAnkiHtml("The **guilty mind** [S1]\n<b>x</b> & y")).toBe("The <b>guilty mind</b><br>&lt;b&gt;x&lt;/b&gt; &amp; y");
  });
});
