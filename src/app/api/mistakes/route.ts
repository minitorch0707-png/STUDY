import { z } from "zod";
import { body, handle } from "@/lib/api";
import { listMistakes, recordCardMistake } from "@/lib/services/mistakes";

export const GET = handle((req: Request) => {
  const q = new URL(req.url).searchParams;
  const status = q.get("status");
  return Response.json(listMistakes({ status: status === "open" || status === "fixed" ? status : undefined, courseId: q.get("course") ?? undefined }));
});

/** Arcade rounds report the cards that were missed. */
export const POST = handle(async (req: Request) => {
  const b = await body(req, z.object({ cardIds: z.array(z.string().max(64)).max(60) }));
  for (const id of b.cardIds) recordCardMistake(id, "arcade");
  return Response.json({ ok: true });
});
