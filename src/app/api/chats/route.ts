import { z } from "zod";
import { body, handle } from "@/lib/api";
import { createChat, listChats } from "@/lib/services/chat";

export const GET = handle(() => Response.json({ chats: listChats() }));
export const POST = handle(async (req: Request) => {
  const b = await body(req, z.object({ title: z.string().max(120).optional() }));
  return Response.json({ id: createChat(b.title) });
});
