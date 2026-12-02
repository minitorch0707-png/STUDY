import "server-only";
import { logEvent } from "@/lib/logs";
import fs from "node:fs";
import path from "node:path";
import { DATA_DIR } from "@/lib/db";

/**
 * Listen mode: lessons and notes read aloud, on this computer, with the
 * Kokoro-82M voice model (Apache-2.0) via kokoro-js. One-time ~90 MB
 * download from Hugging Face; after that it works offline. Speech is made a
 * sentence at a time, so playback starts almost immediately.
 */

export const TTS_MODEL = "onnx-community/Kokoro-82M-v1.0-ONNX";
/** Voices offered in the app (shipped with the desktop build; see next.config.ts). */
export const VOICES = [
  { id: "af_heart", label: "Heart (US) · best", gender: "female" },
  { id: "af_bella", label: "Bella (US) · very natural", gender: "female" },
  { id: "af_nicole", label: "Nicole (US) · calm", gender: "female" },
  { id: "bf_emma", label: "Emma (UK)", gender: "female" },
  { id: "am_fenrir", label: "Fenrir (US)", gender: "male" },
  { id: "am_michael", label: "Michael (US)", gender: "male" },
  { id: "bm_george", label: "George (UK)", gender: "male" },
] as const;
export type VoiceId = (typeof VOICES)[number]["id"];
const modelDir = () => path.join(DATA_DIR, "models", "tts");

type Tts = { generate(text: string, opts: { voice: string; speed?: number }): Promise<{ audio: Float32Array; sampling_rate: number }> };
const g = globalThis as unknown as {
  __llTts?: Promise<Tts>;
  __llTtsInstall?: { phase: "idle" | "downloading" | "ready" | "error"; progress: number; error: string | null };
  __llTtsQueue?: Promise<unknown>;
  __llTtsCache?: Map<string, Buffer>;
};
const install = (g.__llTtsInstall ??= { phase: "idle", progress: 0, error: null });
const cache = (g.__llTtsCache ??= new Map());

/**
 * Is the voice model on disk? Searches the whole voice folder, because the
 * cache layout differs between systems (on a Mac the data folder path has a
 * space, "Application Support", and the files end up in a different subfolder).
 */
function modelFilesPresent() {
  const walk = (dir: string, depth: number): boolean => {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return false;
    }
    for (const e of entries) {
      if (e.isFile() && e.name.endsWith(".onnx") && fs.statSync(path.join(dir, e.name)).size > 1_000_000) return true;
      if (e.isDirectory() && depth < 8 && walk(path.join(dir, e.name), depth + 1)) return true;
    }
    return false;
  };
  return walk(modelDir(), 0);
}

export function ttsStatus() {
  // Loaded and working counts as installed, whatever the folder layout.
  const installed = install.phase === "ready" || modelFilesPresent();
  return { model: TTS_MODEL, installed, phase: installed && install.phase !== "downloading" ? "ready" : install.phase, progress: installed ? 1 : install.progress, error: install.error, sizeMB: 89, voices: VOICES };
}

function loadTts(): Promise<Tts> {
  g.__llTts ??= (async () => {
    const [{ KokoroTTS }, { env }] = await Promise.all([import("kokoro-js"), import("@huggingface/transformers")]);
    env.cacheDir = modelDir();
    env.allowLocalModels = false;
    install.phase = modelFilesPresent() ? "ready" : "downloading";
    install.error = null;
    const files = new Map<string, { loaded: number; total: number }>();
    const tts = (await KokoroTTS.from_pretrained(TTS_MODEL, {
      dtype: "q8",
      device: "cpu",
      progress_callback: (p: { status: string; file?: string; loaded?: number; total?: number }) => {
        if (p.status === "progress" && p.file && p.total) {
          files.set(p.file, { loaded: p.loaded ?? 0, total: p.total });
          const t = [...files.values()].reduce((a, f) => ({ loaded: a.loaded + f.loaded, total: a.total + f.total }), { loaded: 0, total: 0 });
          install.progress = t.total ? Math.min(0.99, t.loaded / t.total) : 0;
        }
      },
    } as never)) as unknown as Tts;
    install.phase = "ready";
    install.progress = 1;
    return tts;
  })().catch((e) => {
    g.__llTts = undefined;
    install.phase = "error";
    install.error = `Couldn't set up the voice: ${(e as Error).message}`;
    logEvent("error", "tts", `${(e as Error).message}\n${((e as Error).stack ?? "").split("\n").slice(1, 5).join("\n")}`);
    throw e;
  });
  return g.__llTts;
}

export function installTts() {
  if (!modelFilesPresent() && install.phase !== "downloading") {
    install.phase = "downloading";
    install.progress = 0;
  }
  void loadTts().catch(() => {});
  return ttsStatus();
}

/** 16-bit mono PCM WAV. */
export function encodeWav(samples: Float32Array, rate: number): Buffer {
  const data = Buffer.alloc(samples.length * 2);
  for (let i = 0; i < samples.length; i++) data.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(samples[i] * 32767))), i * 2);
  const h = Buffer.alloc(44);
  h.write("RIFF", 0);
  h.writeUInt32LE(36 + data.length, 4);
  h.write("WAVE", 8);
  h.write("fmt ", 12);
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20); // PCM
  h.writeUInt16LE(1, 22); // mono
  h.writeUInt32LE(rate, 24);
  h.writeUInt32LE(rate * 2, 28);
  h.writeUInt16LE(2, 32);
  h.writeUInt16LE(16, 34);
  h.write("data", 36);
  h.writeUInt32LE(data.length, 40);
  return Buffer.concat([h, data]);
}

/** Speak one short piece of text (a sentence or two). Returns WAV audio. One at a time; recent pieces are cached. */
export function speak(text: string, voice: VoiceId, speed = 1): Promise<Buffer> {
  const clean = text.replace(/\s+/g, " ").trim().slice(0, 600);
  const key = `${voice}|${speed}|${clean}`;
  const hit = cache.get(key);
  if (hit) return Promise.resolve(hit);
  const job = (g.__llTtsQueue ?? Promise.resolve()).catch(() => {}).then(async () => {
    const tts = await loadTts();
    const audio = await tts.generate(clean, { voice, speed });
    const wav = encodeWav(audio.audio, audio.sampling_rate);
    cache.set(key, wav);
    if (cache.size > 200) cache.delete(cache.keys().next().value!);
    return wav;
  });
  g.__llTtsQueue = job;
  return job;
}

export { speakableSentences } from "@/lib/speech-text";
