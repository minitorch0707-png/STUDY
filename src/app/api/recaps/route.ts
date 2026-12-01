import { handle } from "@/lib/api";
import { recapLibrary } from "@/lib/services/recaps";

export const GET = handle(() => Response.json(recapLibrary()));
