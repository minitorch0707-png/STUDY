import { handle } from "@/lib/api";
import { installTts, ttsStatus } from "@/lib/services/tts";
import { elevenlabsOn } from "@/lib/services/elevenlabs";

/** Voice status (premium on, or the local voice model); POST downloads the local one (one time, ~89 MB). */
export const GET = handle(() => Response.json({ ...ttsStatus(), premium: elevenlabsOn() }));
export const POST = handle(() => Response.json(installTts()));
