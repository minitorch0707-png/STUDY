import { afterAll, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import JSZip from "jszip";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ll-img-"));
process.env.LECTURELAB_DATA_DIR = tmp;
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

// A 1×1 PNG.
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

describe("hide-the-label image cards", () => {
  it("makes one card per box, each hiding its own box, and exports to Anki with the picture", async () => {
    const { createCourse } = await import("@/lib/services/courses");
    const { createDeck, deckCards } = await import("@/lib/services/flashcards");
    const { createImageCards, parseOcclusion } = await import("@/lib/services/image-cards");
    const { exportDeckToAnki } = await import("@/lib/services/anki");
    const course = createCourse({ title: "Anatomy" });
    const deck = createDeck(course.id, "Heart diagram");
    const r = createImageCards(deck, { data: PNG, mime: "image/png" }, [
      { x: 0.1, y: 0.1, w: 0.2, h: 0.1, label: "Left atrium" },
      { x: 0.6, y: 0.5, w: 0.2, h: 0.1, label: "" },
    ]);
    expect(r.cardIds).toHaveLength(2);
    const cards = deckCards(deck) as (ReturnType<typeof deckCards>[number] & { occlusion: string })[];
    expect(cards.map((c) => c.back)).toEqual(["Left atrium", "Box 2"]);
    expect(cards.map((c) => parseOcclusion(c.occlusion)!.target)).toEqual([0, 1]);
    expect(parseOcclusion(cards[0].occlusion)!.boxes).toHaveLength(2);

    const out = (await exportDeckToAnki(deck))!;
    const zip = await JSZip.loadAsync(out.data);
    const manifest = JSON.parse(await zip.file("media")!.async("string")) as Record<string, string>;
    expect(Object.values(manifest)).toEqual([`${r.imageId}.png`]); // the picture is shipped once
  });

  it("refuses files that aren't pictures", async () => {
    const { createCourse } = await import("@/lib/services/courses");
    const { createDeck } = await import("@/lib/services/flashcards");
    const { createImageCards } = await import("@/lib/services/image-cards");
    const deck = createDeck(createCourse({ title: "X" }).id, "D");
    expect(() => createImageCards(deck, { data: Buffer.from("%PDF"), mime: "application/pdf" }, [{ x: 0, y: 0, w: 0.1, h: 0.1, label: "" }])).toThrow(/PNG/);
  });
});
