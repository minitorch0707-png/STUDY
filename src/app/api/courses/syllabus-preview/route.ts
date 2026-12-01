import { handle, HttpError, rateLimit } from "@/lib/api";
import { parseDocument, validateUpload } from "@/lib/ingest/parse";
import { syllabusCourseFields } from "@/lib/learning/syllabus";

export const POST = handle(async (req: Request) => {
  rateLimit("syllabus-preview", 30);
  const file = (await req.formData()).get("file");
  if (!(file instanceof File) || file.size > 20 * 1024 * 1024) {
    throw new HttpError(400, "Choose a syllabus under 20 MB to preview.");
  }
  const content = Buffer.from(await file.arrayBuffer());
  const validation = validateUpload(file.name, content);
  if (!validation.ok) throw new HttpError(400, validation.error);
  if (!["pdf", "docx", "doc", "txt", "md"].includes(validation.ext)) {
    throw new HttpError(400, "Use a PDF, Word document or text file for syllabus autofill.");
  }
  const parsed = await parseDocument(validation.ext, content);
  return Response.json(syllabusCourseFields(parsed.sections.slice(0, 5).map((section) => [section.title, section.content].filter(Boolean).join("\n")).join("\n")));
});
