import { handle, HttpError, notFound, rateLimit } from "@/lib/api";
import { getCourse } from "@/lib/services/courses";
import { addUpload, type UploadResult } from "@/lib/services/documents";
import { expandZip, isZip } from "@/lib/ingest/zip";

export const POST = handle(async (req: Request, ctx: RouteContext<"/api/courses/[id]/documents">) => {
  const { id } = await ctx.params;
  if (!getCourse(id)) notFound("Course not found");
  rateLimit("upload", 120);
  const form = await req.formData();
  const files = form.getAll("files").filter((f): f is File => f instanceof File);
  if (!files.length) throw new HttpError(400, "No files received");
  if (files.length > 30) throw new HttpError(400, "Upload at most 30 files at a time");
  const kind = form.get("kind") === "syllabus" ? "syllabus" : undefined;
  const results: (UploadResult | { ok: false; error: string; filename: string })[] = [];
  for (const f of files) {
    const buf = Buffer.from(await f.arrayBuffer());
    if (!isZip(f.name, buf)) {
      results.push(addUpload(id, f.name, buf, undefined, kind));
      continue;
    }
    // A course download (ZIP): import every readable file inside.
    try {
      const { files: inside, skipped } = await expandZip(buf);
      if (inside.some((x) => x.name.endsWith("manifest.json")) && !inside.some((x) => !/\.(md|json|csv)$/i.test(x.name))) {
        results.push({ ok: false, filename: f.name, error: `"${f.name}" looks like a LectureLab course export. Use My Courses → Import to bring it back in.` });
        continue;
      }
      for (const x of inside) results.push(addUpload(id, x.name, x.data, undefined, kind));
      if (!inside.length) results.push({ ok: false, filename: f.name, error: `Nothing in "${f.name}" is a file LectureLab can read (slides, PDFs, documents or photos).` });
      else if (skipped.length) results.push({ ok: false, filename: f.name, error: `From "${f.name}": added ${inside.length} file${inside.length === 1 ? "" : "s"}, skipped ${skipped.length} it can't read (e.g. ${skipped.slice(0, 3).join(", ")}).` });
    } catch (e) {
      results.push({ ok: false, filename: f.name, error: (e as Error).message.includes("1.5 GB") ? (e as Error).message : `"${f.name}" couldn't be opened as a ZIP. It may be damaged.` });
    }
  }
  return Response.json({ results });
});
