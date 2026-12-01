import { z } from "zod";
import { body, handle, rateLimit } from "@/lib/api";
import { requireChatModel } from "@/lib/ai";
import { benchmark } from "@/lib/services/models";

/** Speed test (cold + warm) for the current model, or another installed one. */
export const POST = handle(async (req: Request) => {
  rateLimit("benchmark", 12);
  await requireChatModel();
  const b = await body(req, z.object({ model: z.string().max(120).optional() })).catch(() => ({ model: undefined }));
  return Response.json(await benchmark(b.model));
});
