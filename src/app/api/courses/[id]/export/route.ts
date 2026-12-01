import { handle } from "@/lib/api";
import { exportCourse, exportPreview } from "@/lib/services/export";

/** GET ?preview=1 → what's inside; GET → the ZIP (add ?attachments=0 to leave out files). */
export const GET = handle(async (req: Request, ctx: RouteContext<"/api/courses/[id]/export">) => {
  const { id } = await ctx.params;
  const q = new URL(req.url).searchParams;
  if (q.get("preview")) return Response.json(exportPreview(id));
  const { buf, name } = await exportCourse(id, { attachments: q.get("attachments") !== "0" });
  return new Response(new Uint8Array(buf), {
    headers: { "Content-Type": "application/zip", "Content-Disposition": `attachment; filename="${name}"`, "Content-Length": String(buf.length) },
  });
});
