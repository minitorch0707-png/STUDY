import { z } from "zod";
import { body, handle, notFound, rateLimit } from "@/lib/api";
import { requireChatModel } from "@/lib/ai";
import { chatReply, getChat } from "@/lib/services/chat";

/** Send a message; the reply streams back as newline-separated JSON events. */
export const POST = handle(async (req: Request, ctx: RouteContext<"/api/chats/[id]/messages">) => {
  const { id } = await ctx.params;
  rateLimit("chat", 30);
  if (!getChat(id)) notFound("Chat not found");
  const b = await body(req, z.object({ message: z.string().min(1).max(8000), useCourses: z.boolean().default(true), courseIds: z.array(z.string().max(64)).max(20).optional() }));
  await requireChatModel();
  const enc = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      try {
        for await (const ev of chatReply(id, b.message, { useCourses: b.useCourses, courseIds: b.courseIds })) controller.enqueue(enc.encode(JSON.stringify(ev) + "\n"));
      } catch (e) {
        controller.enqueue(enc.encode(JSON.stringify({ type: "error", message: (e as Error).message }) + "\n"));
      } finally {
        controller.close();
      }
    },
  });
  return new Response(stream, { headers: { "Content-Type": "application/x-ndjson", "Cache-Control": "no-store" } });
});
