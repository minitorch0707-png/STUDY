import { z } from "zod";
import { handle, HttpError, notFound, rateLimit } from "@/lib/api";
import { generateJson, requireChatModel } from "@/lib/ai";
import { getTopic } from "@/lib/services/topics";
import { getLesson } from "@/lib/services/tutor";

/**
 * Audio recap: a short two-voice conversation about the topic (like a mini
 * podcast), written from the student's own lesson. The script is returned;
 * the Listen player reads each line in its host's voice.
 */
const schema = z.object({
  lines: z
    .array(z.object({ host: z.enum(["A", "B"]), text: z.string().min(2).max(400) }))
    .min(4)
    .max(16),
});

export const POST = handle(async (_req: Request, ctx: RouteContext<"/api/topics/[id]/recap">) => {
  const { id } = await ctx.params;
  rateLimit("recap", 10);
  const topic = getTopic(id) ?? notFound("Topic not found");
  const lesson = getLesson(id);
  if (!lesson || lesson.status !== "complete") throw new HttpError(400, "Open the lesson first; the recap is made from it.");
  await requireChatModel();
  const material = lesson.content.replace(/\s*\[S\d+(?:\s*,\s*S?\d+)*\]/g, "").slice(0, 6000);
  const res = await generateJson(schema, {
    messages: [
      {
        role: "system",
        content:
          "You write short, lively study podcasts for university students. Two hosts: A (explains clearly) and B (curious, asks the questions a student would, adds a memorable example). Only use facts from the lesson provided. Plain spoken English: no markdown, no lists, no citations, no stage directions.",
      },
      {
        role: "user",
        content: `Lesson on "${topic.title}":\n\n${material}\n\nWrite a 2-minute recap as 8–12 alternating lines (A starts). Each line 1–3 short sentences. End with A giving a one-sentence summary to remember.`,
      },
    ],
    temperature: 0.6,
    usage: { task: "recap" },
  });
  return Response.json({ title: topic.title, lines: res.lines });
});
