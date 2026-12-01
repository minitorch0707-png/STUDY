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

describe("listen mode text", () => {
  it("speaks prose only and joins short headings onto the next sentence", async () => {
    const { speakableSentences } = await import("@/lib/speech-text");
    const md = "## In a nutshell\n\n**Mens rea** is the guilty mind [S1]. It must be proved.\n\n```mermaid\nflowchart LR\n```\n\n| a | b |\n|---|---|\n\n- Recklessness is risk-taking [?](#uncertain)";
    expect(speakableSentences(md)).toEqual(["In a nutshell. Mens rea is the guilty mind. It must be proved.", "Recklessness is risk-taking"]);
  });
});
