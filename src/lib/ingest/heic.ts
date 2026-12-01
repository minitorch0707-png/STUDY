import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { FriendlyError } from "./types";

const run = promisify(execFile);

/** iPhone photos (HEIC/HEIF): "ftyp" box with an HEIF brand at the start of the file. */
export function isHeic(buf: Buffer) {
  if (buf.length < 12 || buf.subarray(4, 8).toString("latin1") !== "ftyp") return false;
  return ["heic", "heix", "hevc", "heim", "heis", "mif1", "msf1"].includes(buf.subarray(8, 12).toString("latin1"));
}

/**
 * Convert an iPhone photo to JPEG using what the computer already has (no
 * extra libraries): macOS's built-in `sips`, or Windows' image codecs (needs
 * the free "HEIF Image Extensions", preinstalled on most Windows 10/11 PCs).
 */
export async function heicToJpeg(buf: Buffer): Promise<Buffer> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ll-heic-"));
  const src = path.join(dir, "photo.heic");
  const out = path.join(dir, "photo.jpg");
  fs.writeFileSync(src, buf);
  try {
    if (process.platform === "darwin") {
      await run("/usr/bin/sips", ["-s", "format", "jpeg", src, "--out", out], { timeout: 30_000 });
    } else if (process.platform === "win32") {
      const ps = `Add-Type -AssemblyName PresentationCore; $d=[Windows.Media.Imaging.BitmapDecoder]::Create([Uri]'${src}','None','OnLoad'); $e=New-Object Windows.Media.Imaging.JpegBitmapEncoder; $e.QualityLevel=88; $e.Frames.Add($d.Frames[0]); $s=[IO.File]::Create('${out}'); $e.Save($s); $s.Close()`;
      await run("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", ps], { timeout: 30_000, windowsHide: true });
    } else {
      const sharp = (await import("sharp")).default;
      await sharp(buf).jpeg({ quality: 88 }).toFile(out); // works only if this system's image library supports HEIF
    }
    if (!fs.existsSync(out)) throw new Error("no output");
    return fs.readFileSync(out);
  } catch {
    throw new FriendlyError(
      process.platform === "win32"
        ? "This iPhone photo (HEIC) couldn't be opened. Install the free “HEIF Image Extensions” from the Microsoft Store, or export the photo as JPEG and upload that."
        : "This iPhone photo (HEIC) couldn't be opened. Export it as JPEG (Photos or Preview → Export) and upload that.",
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
