import { z } from "zod";
import { body, handle } from "@/lib/api";
import { createSketch, listSketches } from "@/lib/services/sketches";

export const GET = handle(() => Response.json(listSketches()));
export const POST = handle(async (req: Request) => {
  const b = await body(req, z.object({ title: z.string().max(120).optional(), courseId: z.string().nullable().optional(), topicId: z.string().nullable().optional() }));
  return Response.json(createSketch(b), { status: 201 });
});
