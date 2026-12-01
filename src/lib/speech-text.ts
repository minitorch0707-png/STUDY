/** Shared by the browser (Listen player) and the server. */

/** Turn lesson/note Markdown into speakable sentences (no citations, code, diagrams or tables). */
export function speakableSentences(md: string): string[] {
  const text = md
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/^\s*\|.*\|\s*$/gm, " ")
    .replace(/\s*\[S\d+(?:\s*,\s*S?\d+)*\]/g, "")
    .replace(/\s*\[\?\]\(#uncertain\)/g, "")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/^#{1,6}\s+(.*)$/gm, "$1.")
    .replace(/^\s*(?:[-*+]|\d+[.)])\s+/gm, "")
    .replace(/[*_`>#~]/g, "")
    .replace(/\.{2,}/g, ".")
    .replace(/\n{2,}/g, "\n");
  const out: string[] = [];
  for (const para of text.split("\n")) {
    const p = para.replace(/\s+/g, " ").trim();
    if (!p) continue;
    // Split into sentences, then merge very short ones so speech flows.
    const parts = p.match(/[^.!?]+[.!?]+["')\]]*|[^.!?]+$/g) ?? [p];
    let buf = "";
    for (const s of parts.map((x) => x.trim()).filter(Boolean)) {
      if (buf && (buf + " " + s).length > 220) {
        out.push(buf);
        buf = s;
      } else buf = buf ? `${buf} ${s}` : s;
    }
    if (buf) out.push(buf);
  }
  // Join very short lines (headings like "In a nutshell.") onto the next sentence.
  const merged: string[] = [];
  for (const s of out.filter((x) => /[a-z0-9]/i.test(x))) {
    const prev = merged[merged.length - 1];
    if (prev !== undefined && prev.length < 40) merged[merged.length - 1] = `${prev} ${s}`;
    else merged.push(s);
  }
  return merged;
}
