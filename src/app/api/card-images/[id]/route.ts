import fs from "node:fs";
import { handle, notFound } from "@/lib/api";
import { cardImage } from "@/lib/services/image-cards";

export const GET = handle(async (_req: Request, ctx: RouteContext<"/api/card-images/[id]">) => {
  const { id } = await ctx.params;
  const img = cardImage(id) ?? notFound("Picture not found");
  return new Response(new Uint8Array(fs.readFileSync(img.path)), { headers: { "Content-Type": img.mime, "Cache-Control": "private, max-age=31536000, immutable" } });
});
