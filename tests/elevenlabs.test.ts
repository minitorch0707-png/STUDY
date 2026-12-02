import { afterAll, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ll-eleven-"));
process.env.LECTURELAB_DATA_DIR = tmp;
afterAll(() => {
  vi.unstubAllGlobals();
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe("ElevenLabs premium voices", () => {
  it("speaks with the chosen host voice, model and key; explains errors", async () => {
    const { updateSettings } = await import("@/lib/settings");
    const { elevenSpeak, elevenlabsOn } = await import("@/lib/services/elevenlabs");
    expect(elevenlabsOn()).toBe(false); // off by default: nothing leaves the computer
    updateSettings({ voiceProvider: "elevenlabs", elevenlabsKey: "sk_test", elevenlabsVoiceA: "voiceA", elevenlabsVoiceB: "voiceB", elevenlabsQuality: "fast" });
    expect(elevenlabsOn()).toBe(true);
    const calls: { url: string; init: RequestInit }[] = [];
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response(Buffer.from("ID3fake-mp3"), { status: 200 });
    });
    const mp3 = await elevenSpeak("Mens rea is the guilty mind.", "B");
    expect(mp3.toString()).toBe("ID3fake-mp3");
    expect(calls[0].url).toContain("/text-to-speech/voiceB");
    expect((calls[0].init.headers as Record<string, string>)["xi-api-key"]).toBe("sk_test");
    expect(JSON.parse(calls[0].init.body as string)).toMatchObject({ text: "Mens rea is the guilty mind.", model_id: "eleven_flash_v2_5" });

    vi.stubGlobal("fetch", async () => new Response("{}", { status: 402 }));
    await expect(elevenSpeak("x")).rejects.toThrow(/credits/);
  });
});
