import { z } from "zod";
import { body, handle } from "@/lib/api";
import { logEvent } from "@/lib/logs";

/** The app's screens report a failure here so it shows up in Settings → Diagnostics (no file contents). */
export const POST = handle(async (req: Request) => {
  const b = await body(req, z.object({ area: z.enum(["tts", "map", "ui"]), message: z.string().max(500) }));
  logEvent("warn", b.area, b.message);
  return Response.json({ ok: true });
});
