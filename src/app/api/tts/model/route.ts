import { handle } from "@/lib/api";
import { installTts, ttsStatus } from "@/lib/services/tts";

/** Voice model status; POST downloads it (one time, ~89 MB). */
export const GET = handle(() => Response.json(ttsStatus()));
export const POST = handle(() => Response.json(installTts()));
