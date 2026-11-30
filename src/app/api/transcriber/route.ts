import { handle } from "@/lib/api";
import { installTranscriber, transcriberStatus } from "@/lib/services/recordings";

/** Speech-to-text model status; POST downloads it (one time, ~77 MB). */
export const GET = handle(() => Response.json(transcriberStatus()));
export const POST = handle(() => Response.json(installTranscriber()));
