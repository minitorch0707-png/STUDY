import { handle, HttpError, rateLimit } from "@/lib/api";
import { importCourseZip } from "@/lib/services/import-course";

/** POST a course export ZIP. dryRun=1 returns the plan only; without it, imports. */
export const POST = handle(async (req: Request) => {
  rateLimit("import", 20);
  const form = await req.formData();
  const f = form.get("file");
  if (!(f instanceof File)) throw new HttpError(400, "Choose a ZIP file to import.");
  if (f.size > 1.2 * 1024 * 1024 * 1024) throw new HttpError(400, "That file is too large to import.");
  try {
    return Response.json(await importCourseZip(Buffer.from(await f.arrayBuffer()), { dryRun: form.get("dryRun") === "1" }));
  } catch (e) {
    throw new HttpError(400, (e as Error).message);
  }
});
