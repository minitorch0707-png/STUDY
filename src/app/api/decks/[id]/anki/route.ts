import { handle, notFound } from "@/lib/api";
import { exportDeckToAnki } from "@/lib/services/anki";

/** Download a deck as an Anki .apkg file. */
export const GET = handle(async (_req: Request, ctx: RouteContext<"/api/decks/[id]/anki">) => {
  const { id } = await ctx.params;
  const out = (await exportDeckToAnki(id)) ?? notFound("Deck not found");
  return new Response(Buffer.from(out.data), {
    headers: {
      "Content-Type": "application/octet-stream",
      "Content-Disposition": `attachment; filename="${encodeURIComponent(out.filename)}"; filename*=UTF-8''${encodeURIComponent(out.filename)}`,
    },
  });
});
