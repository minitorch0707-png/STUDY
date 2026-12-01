import { handle, HttpError } from "@/lib/api";
import { boxesSchema, createImageCards } from "@/lib/services/image-cards";

/** Create "hide the label" cards: multipart form with `image` (file), `boxes` (JSON) and optional width/height. */
export const POST = handle(async (req: Request, ctx: RouteContext<"/api/decks/[id]/image-cards">) => {
  const { id } = await ctx.params;
  const form = await req.formData();
  const image = form.get("image");
  if (!(image instanceof File)) throw new HttpError(400, "Choose a picture first.");
  const boxes = boxesSchema.safeParse(JSON.parse(String(form.get("boxes") ?? "[]")));
  if (!boxes.success) throw new HttpError(400, "Draw at least one box over a label.");
  try {
    const r = createImageCards(id, { data: Buffer.from(await image.arrayBuffer()), mime: image.type }, boxes.data, {
      width: Number(form.get("width")) || undefined,
      height: Number(form.get("height")) || undefined,
    });
    return Response.json(r, { status: 201 });
  } catch (e) {
    throw new HttpError(400, (e as Error).message);
  }
});
