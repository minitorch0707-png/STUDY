"use client";

/**
 * Lecture recorder (browser side). Records the microphone, or decodes an
 * imported audio/video file, converts it to 16 kHz mono and sends it to the
 * app in ~30-second pieces, which are transcribed on this computer as they
 * arrive. Lives at module level, so recording keeps going while the student
 * moves between screens.
 */

export const RATE = 16000;
const PIECE_SECONDS = 30;

export type RecorderPhase = "idle" | "starting" | "recording" | "paused" | "stopping" | "importing" | "error";
export interface RecorderState {
  phase: RecorderPhase;
  recordingId: string | null;
  courseId: string | null;
  title: string;
  elapsed: number; // seconds of audio captured
  level: number; // 0..1, for the level meter
  piecesSent: number;
  importProgress: number; // 0..1 while decoding/sending a file
  error: string | null;
}

let state: RecorderState = { phase: "idle", recordingId: null, courseId: null, title: "", elapsed: 0, level: 0, piecesSent: 0, importProgress: 0, error: null };
const listeners = new Set<(s: RecorderState) => void>();
const set = (patch: Partial<RecorderState>) => {
  state = { ...state, ...patch };
  listeners.forEach((l) => l(state));
};
export const getRecorderState = () => state;
export function subscribeRecorder(fn: (s: RecorderState) => void) {
  listeners.add(fn);
  fn(state);
  return () => void listeners.delete(fn);
}

// ---------------------------------------------------------------- upload (in order, retried)

let uploadChain: Promise<void> = Promise.resolve();
let nextIdx = 0;
function toPcm16(f: Float32Array) {
  const out = new Int16Array(f.length);
  for (let i = 0; i < f.length; i++) out[i] = Math.max(-32768, Math.min(32767, Math.round(f[i] * 32767)));
  return out;
}
function sendPiece(id: string, samples: Float32Array) {
  const idx = nextIdx++;
  const body = toPcm16(samples);
  uploadChain = uploadChain.then(async () => {
    for (let attempt = 0; ; attempt++) {
      try {
        const res = await fetch(`/api/recordings/${id}/chunks?idx=${idx}`, { method: "POST", headers: { "Content-Type": "application/octet-stream" }, body: body.buffer as ArrayBuffer });
        if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? `Upload failed (${res.status})`);
        set({ piecesSent: state.piecesSent + 1 });
        return;
      } catch (e) {
        if (attempt >= 3) {
          set({ error: (e as Error).message });
          return;
        }
        await new Promise((r) => setTimeout(r, 1000 * (attempt + 1)));
      }
    }
  });
}

async function createRecording(courseId: string, title: string, source: "mic" | "file") {
  const res = await fetch("/api/recordings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ courseId, title, source }) });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? "Couldn't start the recording");
  return data.id as string;
}
async function finish(id: string) {
  await uploadChain;
  await fetch(`/api/recordings/${id}/finish`, { method: "POST" });
}

// ---------------------------------------------------------------- microphone

let stream: MediaStream | null = null;
let ctx: AudioContext | null = null;
let node: AudioWorkletNode | null = null;
let pending: Float32Array[] = [];
let pendingLen = 0;
let resamplePos = 0; // fractional read position carried between buffers

// Collects microphone samples in ~0.25 s batches and posts them to the page.
const WORKLET = `
class Tap extends AudioWorkletProcessor {
  constructor() { super(); this.buf = new Float32Array(4096); this.n = 0; }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (ch) for (let i = 0; i < ch.length; i++) { this.buf[this.n++] = ch[i]; if (this.n === this.buf.length) { this.port.postMessage(this.buf.slice()); this.n = 0; } }
    return true;
  }
}
registerProcessor("ll-tap", Tap);`;

/** Linear resampling from the device rate to 16 kHz, continuous across buffers. */
function resample(input: Float32Array, fromRate: number): Float32Array {
  if (fromRate === RATE) return input;
  const step = fromRate / RATE;
  const out: number[] = [];
  let pos = resamplePos;
  while (pos < input.length - 1) {
    const i = Math.floor(pos);
    const t = pos - i;
    out.push(input[i] * (1 - t) + input[i + 1] * t);
    pos += step;
  }
  resamplePos = pos - input.length;
  return Float32Array.from(out);
}

function flushPending(force: boolean) {
  if (!state.recordingId) return;
  const need = PIECE_SECONDS * RATE;
  while (pendingLen >= need || (force && pendingLen > RATE / 2)) {
    const take = Math.min(need, pendingLen);
    const out = new Float32Array(take);
    let o = 0;
    while (o < take) {
      const head = pending[0];
      const n = Math.min(head.length, take - o);
      out.set(head.subarray(0, n), o);
      o += n;
      if (n === head.length) pending.shift();
      else pending[0] = head.subarray(n);
    }
    pendingLen -= take;
    sendPiece(state.recordingId, out);
  }
  if (force) {
    pending = [];
    pendingLen = 0;
  }
}

export async function startRecording(courseId: string, title: string) {
  if (state.phase !== "idle" && state.phase !== "error") return;
  set({ phase: "starting", error: null, courseId, title, elapsed: 0, piecesSent: 0, level: 0 });
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: false, noiseSuppression: true, autoGainControl: true } });
    const id = await createRecording(courseId, title, "mic");
    nextIdx = 0;
    pending = [];
    pendingLen = 0;
    resamplePos = 0;
    ctx = new AudioContext();
    const url = URL.createObjectURL(new Blob([WORKLET], { type: "text/javascript" }));
    await ctx.audioWorklet.addModule(url);
    URL.revokeObjectURL(url);
    node = new AudioWorkletNode(ctx, "ll-tap");
    const rate = ctx.sampleRate;
    node.port.onmessage = (e: MessageEvent<Float32Array>) => {
      if (state.phase !== "recording") return;
      let sum = 0;
      for (let i = 0; i < e.data.length; i++) sum += e.data[i] * e.data[i];
      const level = Math.min(1, Math.sqrt(sum / e.data.length) * 6);
      const samples = resample(e.data, rate);
      pending.push(samples);
      pendingLen += samples.length;
      set({ elapsed: state.elapsed + samples.length / RATE, level: state.level * 0.6 + level * 0.4 });
      flushPending(false);
    };
    ctx.createMediaStreamSource(stream).connect(node);
    // Keep the graph running without playing the microphone back.
    const mute = ctx.createGain();
    mute.gain.value = 0;
    node.connect(mute).connect(ctx.destination);
    set({ phase: "recording", recordingId: id });
    return id;
  } catch (e) {
    cleanupMic();
    const msg = (e as Error).name === "NotAllowedError" ? "LectureLab isn't allowed to use the microphone. Allow it in your system settings and try again." : (e as Error).message;
    set({ phase: "error", error: msg });
    return null;
  }
}

export async function pauseRecording() {
  if (state.phase !== "recording" || !ctx) return;
  await ctx.suspend();
  set({ phase: "paused", level: 0 });
}
export async function resumeRecording() {
  if (state.phase !== "paused" || !ctx) return;
  await ctx.resume();
  set({ phase: "recording" });
}

function cleanupMic() {
  node?.port.close();
  node?.disconnect();
  stream?.getTracks().forEach((t) => t.stop());
  void ctx?.close().catch(() => {});
  node = null;
  stream = null;
  ctx = null;
}

/** Stop and hand the rest to transcription. Returns the recording id. */
export async function stopRecording() {
  const id = state.recordingId;
  if (!id || (state.phase !== "recording" && state.phase !== "paused")) return id;
  set({ phase: "stopping", level: 0 });
  flushPending(true);
  cleanupMic();
  await finish(id);
  set({ phase: "idle", recordingId: null });
  return id;
}

// ---------------------------------------------------------------- import a file

/** Decode an audio/video file to 16 kHz mono and send it in pieces. Returns the recording id. */
export async function importRecording(courseId: string, title: string, file: File) {
  if (state.phase !== "idle" && state.phase !== "error") return null;
  set({ phase: "importing", error: null, courseId, title, importProgress: 0, piecesSent: 0, elapsed: 0 });
  try {
    if (file.size > 1.5 * 1024 ** 3) throw new Error("That file is over 1.5 GB. Trim it or export just the audio and try again.");
    const decodeCtx = new AudioContext({ sampleRate: RATE });
    let audio: AudioBuffer;
    try {
      audio = await decodeCtx.decodeAudioData(await file.arrayBuffer());
    } catch {
      throw new Error("This file's audio couldn't be read. Try an MP3, M4A, WAV or MP4 file.");
    } finally {
      void decodeCtx.close();
    }
    const id = await createRecording(courseId, title, "file");
    nextIdx = 0;
    set({ recordingId: id, elapsed: audio.duration });
    const total = audio.length;
    const piece = PIECE_SECONDS * RATE;
    for (let start = 0; start < total; start += piece) {
      const n = Math.min(piece, total - start);
      const mono = new Float32Array(n);
      for (let c = 0; c < audio.numberOfChannels; c++) {
        const ch = audio.getChannelData(c).subarray(start, start + n);
        for (let i = 0; i < n; i++) mono[i] += ch[i] / audio.numberOfChannels;
      }
      sendPiece(id, mono);
      await uploadChain; // keep memory low on long files
      set({ importProgress: Math.min(1, (start + n) / total) });
    }
    await finish(id);
    set({ phase: "idle", recordingId: null, importProgress: 1 });
    return id;
  } catch (e) {
    set({ phase: "error", error: (e as Error).message });
    return null;
  }
}
