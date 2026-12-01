import { handle, notFound } from "@/lib/api";
import { deleteChat, getChat } from "@/lib/services/chat";

export const GET = handle(async (_req: Request, ctx: RouteContext<"/api/chats/[id]">) => {
  const { id } = await ctx.params;
  return Response.json(getChat(id) ?? notFound("Chat not found"));
});
export const DELETE = handle(async (_req: Request, ctx: RouteContext<"/api/chats/[id]">) => {
  const { id } = await ctx.params;
  deleteChat(id);
  return Response.json({ ok: true });
});
