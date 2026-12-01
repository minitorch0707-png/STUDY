import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const fixture = (f: string) => fs.readFileSync(path.join(__dirname, "..", "test-fixtures", "files", f));

describe("import robustness", () => {
  it("keeps the picture of a scanned PDF page so the image reader can read it", async () => {
    const { parsePdf } = await import("@/lib/ingest/parsers/pdf");
    const r = await parsePdf(fixture("scanned-page.pdf"));
    expect(r.sections[0].hasText).toBe(false);
    expect(r.sections[0].images).toHaveLength(1);
    const jpg = r.sections[0].images[0].data;
    expect(jpg[0]).toBe(0xff); // JPEG
    expect(jpg[1]).toBe(0xd8);
  });

  it("recognises iPhone photos (HEIC) by their content", async () => {
    const { isHeic } = await import("@/lib/ingest/heic");
    const { validateUpload } = await import("@/lib/ingest/parse");
    const heic = Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from("ftypheic"), Buffer.alloc(64)]);
    expect(isHeic(heic)).toBe(true);
    expect(isHeic(Buffer.from("not a photo at all"))).toBe(false);
    expect(validateUpload("IMG_0042.HEIC", heic)).toEqual({ ok: true, ext: "image" });
    expect(validateUpload("fake.heic", Buffer.from("hello there, not an image")).ok).toBe(false);
  });
});
