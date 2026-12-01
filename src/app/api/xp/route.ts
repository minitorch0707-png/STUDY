import { handle } from "@/lib/api";
import { xpSummary } from "@/lib/services/xp";

export const GET = handle(() => Response.json(xpSummary()));
