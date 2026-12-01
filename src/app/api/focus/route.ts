import { z } from "zod";
import { body, handle } from "@/lib/api";
import { awardXp } from "@/lib/services/xp";

/** A finished focus session: +1 XP per minute (once per session). Nothing is ever taken away. */
export const POST = handle(async (req: Request) => {
  const b = await body(req, z.object({ id: z.string().min(8).max(64), minutes: z.number().int().min(1).max(120) }));
  const xp = Math.min(50, b.minutes);
  return Response.json({ xp: awardXp("focus", b.id, xp) ? xp : 0 });
});
