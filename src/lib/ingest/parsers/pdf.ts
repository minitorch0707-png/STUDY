import { extractImages, getDocumentProxy } from "unpdf";
import type { ParsedDocument, ParsedSection } from "../types";

interface TextItem {
  str: string;
  transform: number[];
  width?: number;
  height: number;
  hasEOL?: boolean;
}

/** Join one line's text pieces, adding a space only where the gap is word-sized. */
export function joinRow(row: TextItem[]): string {
  const size = Math.max(1, ...row.map((p) => p.height || Math.abs(p.transform?.[0] ?? 0) || 0), 1);
  // Gaps between pieces that touch directly (no space piece between them).
  const gaps: number[] = [];
  for (let i = 1; i < row.length; i++) {
    const a = row[i - 1];
    const b = row[i];
    if (a.str.trim() && b.str.trim() && a.width != null) gaps.push((b.transform?.[4] ?? 0) - ((a.transform?.[4] ?? 0) + a.width));
  }
  const sorted = [...gaps].sort((x, y) => x - y);
  const base = Math.min(size * 0.5, Math.max(0, sorted.length ? sorted[Math.floor(sorted.length * 0.25)] : 0));
  let out = "";
  let pendingSpace = false;
  let prev: TextItem | null = null;
  for (const it of row) {
    if (!it.str.trim()) {
      pendingSpace = out.length > 0;
      continue;
    }
    const str = collapseLetterSpaced(it.str);
    if (prev) {
      const gap = prev.width != null ? (it.transform?.[4] ?? 0) - ((prev.transform?.[4] ?? 0) + prev.width) : size;
      const space = pendingSpace || /\s$/.test(prev.str) || /^\s/.test(it.str) || gap > base + size * 0.18;
      out += space ? " " : "";
    }
    out += str;
    prev = it;
    pendingSpace = false;
  }
  return fixSpacedLetters(out);
}

/** A piece made only of single letters with spaces ("O F", "Y O U T H") is one word. */
function collapseLetterSpaced(str: string) {
  const t = str.trim();
  return /^(?:\S )+\S$/.test(t) && t.length <= 60 ? t.replace(/ /g, "") : str;
}

const MAX_SCANNED_PAGES = 40;

/** The biggest picture on a page with no text (a scan), as JPEG. */
async function pagePicture(pdf: Parameters<typeof extractImages>[0], page: number) {
  try {
    const imgs = await extractImages(pdf, page);
    const big = imgs.filter((i) => i.width >= 300 && i.height >= 200).sort((a, b) => b.width * b.height - a.width * a.height)[0];
    if (!big) return [];
    const sharp = (await import("sharp")).default;
    const data = await sharp(Buffer.from(big.data), { raw: { width: big.width, height: big.height, channels: big.channels as 1 | 2 | 3 | 4 } })
      .resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true })
      .jpeg({ quality: 82 })
      .toBuffer();
    return [{ name: `page-${page}.jpg`, mime: "image/jpeg", data }];
  } catch {
    return [];
  }
}

/** "P H I L O S O P H Y" (one letter, one space, repeated) → "PHILOSOPHY". */
export function fixSpacedLetters(text: string): string {
  return text.replace(/(?:\b[A-Za-z0-9] ){3,}[A-Za-z0-9]\b/g, (m) => m.replace(/ /g, ""));
}

/**
 * PDFs are read page by page. We rebuild lines from text positions and guess
 * each page's title from its largest text. Pages with no text layer (scans,
 * photos of handouts) are flagged honestly instead of silently skipped.
 */
export async function parsePdf(buf: Buffer): Promise<ParsedDocument> {
  const pdf = await getDocumentProxy(new Uint8Array(buf));
  const sections: ParsedSection[] = [];
  const warnings: string[] = [];

  let scans = 0;
  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const tc = await page.getTextContent();
    const items = (tc.items as unknown as TextItem[]).filter((it) => typeof it.str === "string");

    // Rebuild lines from glyph positions. Spaces come from the real gaps between
    // pieces of text, measured against that line's normal letter spacing, so
    // letter-spaced headings ("P H I L O S O P H Y") come out as whole words.
    const lines: { text: string; height: number }[] = [];
    let row: TextItem[] = [];
    let lastY: number | null = null;
    const flush = () => {
      const t = joinRow(row).replace(/\s+/g, " ").trim();
      if (t) lines.push({ text: t, height: Math.max(0, ...row.map((r) => r.height || 0)) });
      row = [];
    };
    for (const it of items) {
      const y = it.transform?.[5] ?? 0;
      if (lastY !== null && Math.abs(y - lastY) > Math.max(2, (it.height || 10) * 0.5)) flush();
      row.push(it);
      lastY = y;
      if (it.hasEOL) {
        flush();
        lastY = null;
      }
    }
    flush();

    let title: string | null = null;
    if (lines.length) {
      const heights = lines.map((l) => l.height).sort((a, b) => a - b);
      const median = heights[Math.floor(heights.length / 2)] || 0;
      const top = lines.slice(0, 6).reduce((a, b) => (b.height > a.height ? b : a), lines[0]);
      if (top.height > median * 1.2 && top.text.length <= 120) title = top.text;
    }

    // Join lines into paragraphs: a line ending without punctuation followed by a
    // lowercase start is usually a wrapped sentence.
    const out: string[] = [];
    for (const l of lines) {
      if (title && l.text === title && !out.length) continue;
      const prev = out[out.length - 1];
      if (prev && !/[.:;!?)]$/.test(prev) && /^[a-z(]/.test(l.text) && !/^\s*[-•▪◦*]/.test(prev)) {
        out[out.length - 1] = `${prev} ${l.text}`;
      } else {
        out.push(l.text.replace(/^[•▪◦]\s*/, "- "));
      }
    }
    const content = out.join("\n").trim();
    const hasText = content.length > 0 || Boolean(title);
    // Scanned page: keep its picture so the image reader can read it.
    const images = hasText || scans >= MAX_SCANNED_PAGES ? [] : await pagePicture(pdf, p);
    if (images.length) scans++;
    sections.push({ label: `Page ${p}`, title, content, hasText, images });
    page.cleanup();
  }

  const noText = sections.filter((s) => !s.hasText);
  if (noText.length === sections.length && sections.length > 0) {
    warnings.push(
      "This PDF is scanned (pictures of text). LectureLab reads scans with its free image reader: Settings → AI Models → install “gemma3:4b” → Use as vision model, then choose Re-analyse on this file.",
    );
  } else if (noText.length) {
    warnings.push(
      `${noText.length} page(s) had no readable text (${noText.slice(0, 6).map((s) => s.label).join(", ")}${noText.length > 6 ? "…" : ""}), probably images or scans.`,
    );
  }
  await pdf.destroy();
  return { sections, warnings };
}
