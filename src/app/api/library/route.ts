import { z } from "zod";
import { body, handle, HttpError } from "@/lib/api";
import { repairGarbledTitles, rereadAllFiles, startFresh } from "@/lib/services/maintenance";

/** Library maintenance from Settings. "fresh" needs the word DELETE typed by the student. */
export const POST = handle(async (req: Request) => {
  const b = await body(req, z.object({ action: z.enum(["repair", "reread", "fresh"]), confirm: z.string().max(20).optional() }));
  if (b.action === "repair") return Response.json({ fixed: repairGarbledTitles() });
  if (b.action === "reread") return Response.json({ files: rereadAllFiles() });
  if (b.confirm !== "DELETE") throw new HttpError(400, "Type DELETE to confirm.");
  startFresh();
  return Response.json({ ok: true });
});
