import { handle, HttpError } from "@/lib/api";
import { aiCheckSyllabus } from "@/lib/services/syllabus-ai";

/** Ask the local AI to double-check the syllabus for dates and weights (suggestions only). */
export const POST = handle(async (_req: Request, ctx: RouteContext<"/api/courses/[id]/syllabus-check">) => {
  const { id } = await ctx.params;
  try {
    return Response.json(await aiCheckSyllabus(id));
  } catch (e) {
    const msg = (e as Error).message;
    throw new HttpError(400, /malformed/i.test(msg) ? "The AI couldn't read the dates clearly this time. Try again, or check the dates below yourself." : msg);
  }
});
