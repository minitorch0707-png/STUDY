import JSZip from "jszip";
import { EXTENSION_ALIASES } from "./types";

/**
 * Course downloads from Moodle, D2L, Canvas or Blackboard usually arrive as one
 * ZIP. We open it and hand back every file LectureLab can read, named with
 * its folder ("Week 3 - Slides.pdf") so week detection still works. Hidden
 * files, Mac metadata and nested ZIPs are skipped; size and count are capped.
 */
const MAX_FILES = 300;
const MAX_TOTAL = 1.5 * 1024 * 1024 * 1024; // 1.5 GB unpacked

export const isZip = (name: string, buf: Buffer) => /\.zip$/i.test(name) || (buf[0] === 0x50 && buf[1] === 0x4b && buf[2] === 0x03 && buf[3] === 0x04 && !/\.(pptx|docx|odp|odt|epub|xlsx)$/i.test(name));

export async function expandZip(buf: Buffer) {
  const zip = await JSZip.loadAsync(buf);
  const files: { name: string; data: Buffer }[] = [];
  const skipped: string[] = [];
  let total = 0;
  for (const entry of Object.values(zip.files)) {
    if (entry.dir) continue;
    const parts = entry.name.split("/").filter(Boolean);
    const base = parts[parts.length - 1] ?? "";
    if (!base || base.startsWith(".") || base.startsWith("~$") || parts.some((p) => p === "__MACOSX" || p.startsWith("."))) continue;
    const ext = base.split(".").pop()?.toLowerCase() ?? "";
    // Loose images in course downloads are mostly logos and icons: skip them.
    if (!EXTENSION_ALIASES[ext] || EXTENSION_ALIASES[ext] === "image") {
      skipped.push(base);
      continue;
    }
    if (files.length >= MAX_FILES) {
      skipped.push(base);
      continue;
    }
    const data = await entry.async("nodebuffer");
    total += data.length;
    if (total > MAX_TOTAL) throw new Error("This ZIP unpacks to more than 1.5 GB. Unzip it and upload the files you need.");
    const folder = parts.length > 1 ? parts[parts.length - 2] : "";
    const name = folder && !base.toLowerCase().includes(folder.toLowerCase()) ? `${folder} - ${base}` : base;
    files.push({ name: name.slice(0, 200), data });
  }
  return { files, skipped };
}
