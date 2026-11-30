import { handle, HttpError } from "@/lib/api";
import { addAudioChunk } from "@/lib/services/recordings";

/** One piece of audio: raw 16-bit mono PCM at 16 kHz, numbered with ?idx=. */
export const POST = handle(async (req: Request, ctx: RouteContext<"/api/recordings/[id]/chunks">) => {
  const { id } = await ctx.params;
  const idx = Number(new URL(req.url).searchParams.get("idx"));
  if (!Number.isInteger(idx) || idx < 0 || idx > 100_000) throw new HttpError(400, "Bad piece number");
  const buf = Buffer.from(await req.arrayBuffer());
  try {
    addAudioChunk(id, idx, buf);
  } catch (e) {
    throw new HttpError(400, (e as Error).message);
  }
  return Response.json({ ok: true });
});
