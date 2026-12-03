import "server-only";
import { getSettings } from "@/lib/settings";
import { HOST_VOICE } from "./recaps";
import type { VoiceId } from "./tts";

/** The two podcast hosts' voices: the ones chosen in Settings, else Heart and Bella. */
export function hostVoice(host: "A" | "B"): VoiceId {
  const s = getSettings() as unknown as { podcastVoiceA?: VoiceId; podcastVoiceB?: VoiceId };
  return (host === "A" ? s.podcastVoiceA : s.podcastVoiceB) ?? HOST_VOICE[host];
}
