import { handle } from "@/lib/api";
import { knowledgeGraph } from "@/lib/services/graph";

/** Knowledge map: nodes and links for one course (?course=) or the whole vault. */
export const GET = handle((req: Request) => Response.json(knowledgeGraph(new URL(req.url).searchParams.get("course"))));
