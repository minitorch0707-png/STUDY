#!/usr/bin/env node
/**
 * Demo mode: run LectureLab in the browser with a stand-in AI and sample data,
 * so designers, testers and AI agents can use every screen without installing
 * Ollama or downloading models.
 *
 *   npm run demo            # sample course ready to use, at http://127.0.0.1:3000
 *   npm run demo -- --fresh # empty app: walk through first-run setup like a new user
 *
 * The stand-in AI streams a fixed, realistic answer slowly (so loading and
 * streaming states are visible) and fills structured requests with placeholder
 * values. It only listens on 127.0.0.1. Demo data lives in ~/.lecturelab-demo (LECTURELAB_DEMO_DIR) and
 * never touches a real install.
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
// Kept outside the project folder: the dev server watches everything in it
// (node_modules/.cache included), so database writes there make it rebuild and
// reload the page in a loop.
const DATA = process.env.LECTURELAB_DEMO_DIR || path.join(os.homedir(), ".lecturelab-demo");
const AI_PORT = Number(process.env.DEMO_AI_PORT || 11998);
const APP_PORT = Number(process.env.PORT || 3000);
const DELAY = Number(process.env.DEMO_AI_DELAY_MS || 60); // per word; raise it to study loading states
const fresh = process.argv.includes("--fresh");
const BASE = `http://127.0.0.1:${APP_PORT}`;

if (fresh) fs.rmSync(DATA, { recursive: true, force: true });
fs.mkdirSync(DATA, { recursive: true });

// ---------------------------------------------------------------- stand-in AI (Ollama-compatible)
// The sample files are Criminal Law (LAW 101), so every stand-in answer is too.
const ANSWER = `## In a nutshell

**Mens rea** is the guilty mind: the mental element the prosecution must prove alongside the guilty act (actus reus) [S1].

## Key concepts

- **Intention**: the defendant aimed to bring about the result, or saw it as virtually certain [S1].
- **Recklessness**: the defendant was aware of a risk and unreasonably took it anyway [S1].
- Mens rea and actus reus must happen **at the same time** (the coincidence principle) [S2].

## How a court checks it

\`\`\`mermaid
flowchart LR
  A["Guilty act (actus reus)"] --> C{"Both at the same time?"}
  B["Guilty mind (mens rea)"] --> C
  C -->|yes| D["Offence made out"]
  C -->|no| E["No offence"]
\`\`\`

## Recap

- Guilty act + guilty mind, at the same time [S1].
- Intention is harder to prove than recklessness.`;

const words = ANSWER.split(/(?<=\s)/);
const MODELS = ["qwen3:4b-instruct-2507-q4_K_M", "qwen3:4b", "nomic-embed-text:latest", "gemma3:4b"];

let batch = 0;
const LAW = {
  topics: ["Mens rea", "Actus reus", "Causation", "Strict liability"],
  terms: ["Mens rea", "Actus reus", "Recklessness", "Intention", "Causation", "Omission"],
  defs: ["The guilty mind", "The guilty act", "Knowingly taking an unjustified risk", "Aiming to bring about a result", "The link between act and result", "A failure to act where there is a duty"],
};
/** A pool of distinct, valid questions (MCQ, true/false, short answer, matching), handed out in turn. */
const POOL = [
  { type: "mcq", prompt: "Which mental state requires that the defendant was aware of a risk and took it unreasonably?", options: ["Recklessness", "Intention", "Negligence", "Strict liability"], correctIndex: 0, explanation: "Recklessness is conscious, unjustified risk-taking [S1]." },
  { type: "true_false", prompt: "For most offences the guilty act and the guilty mind must happen at the same time.", correctBoolean: true, explanation: "This is the coincidence principle [S2]." },
  { type: "short_answer", prompt: "Explain the difference between direct and oblique intention, with an example.", modelAnswer: "Direct intention means aiming at the result; oblique intention means foreseeing the result as a virtual certainty of one's actions.", rubric: ["Defines direct intention as aiming at the result", "Defines oblique intention as virtual certainty", "Gives a relevant example"], explanation: "See the lecture on intention [S1]." },
  { type: "matching", prompt: "Match each criminal law term to its meaning.", pairs: [0, 1, 2].map((i) => ({ left: LAW.terms[i], right: LAW.defs[i] })), explanation: "Core vocabulary from the lecture [S1]." },
  { type: "mcq", prompt: "What does the prosecution have to prove for actus reus?", options: ["A voluntary guilty act or omission", "A guilty state of mind", "A previous conviction", "A confession"], correctIndex: 0, explanation: "Actus reus is the physical element [S1]." },
  { type: "true_false", prompt: "A strict liability offence requires proof of intention for every element.", correctBoolean: false, explanation: "Strict liability needs no mens rea for at least one element [S2]." },
  { type: "mcq", prompt: "When can a failure to act (an omission) be criminal?", options: ["When the defendant had a legal duty to act", "Whenever someone is harmed nearby", "Only on public roads", "Never under common law"], correctIndex: 0, explanation: "Omissions need a duty, e.g. by contract or relationship [S1]." },
  { type: "short_answer", prompt: "Describe the 'but for' test in causation.", modelAnswer: "The result would not have happened but for the defendant's conduct, so their act is a factual cause.", rubric: ["States the result would not have occurred without the act", "Links it to factual causation"], explanation: "Causation lecture [S2]." },
];
function questions() {
  const out = [];
  for (let k = 0; k < 4; k++) out.push({ ...POOL[(batch + k) % POOL.length], sourceId: "S1", difficulty: "medium" });
  batch += 4;
  return { questions: out };
}
/** Generic structured answers: fill each field with readable, varied law content. */
function fake(schema, key = "", i = 0) {
  if (!schema || typeof schema !== "object") return null;
  if (schema.anyOf) return fake(schema.anyOf.find((s) => s.type !== "null") ?? schema.anyOf[0], key, i);
  if (schema.type === "object") return Object.fromEntries(Object.entries(schema.properties ?? {}).map(([k, v]) => [k, fake(v, k, i)]));
  if (schema.type === "array") {
    const n = /options/i.test(key) ? 4 : Math.max(schema.minItems ?? 0, 3);
    return Array.from({ length: n }, (_, j) => fake(schema.items, key, j));
  }
  if (schema.type === "string") {
    if (schema.enum) return schema.enum[0];
    if (/title|name|topic/i.test(key)) return LAW.topics[i % LAW.topics.length];
    if (/front|term|question|prompt/i.test(key)) return `What is ${LAW.terms[i % LAW.terms.length].toLowerCase()}?`;
    if (/back|answer|definition/i.test(key)) return `${LAW.defs[i % LAW.defs.length]} [S1].`;
    if (/option/i.test(key)) return LAW.terms[i % LAW.terms.length];
    if (/date/i.test(key)) return null;
    return `${LAW.defs[i % LAW.defs.length]} — from your lecture [S1].`;
  }
  if (schema.type === "integer" || schema.type === "number") return /index/i.test(key) ? 0 : (schema.minimum ?? 1);
  if (schema.type === "boolean") return false;
  return null;
}
// Syllabus check: quote real schedule lines from the prompt, like a model would.
const MONTH_N = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
function syllabusRows(prompt) {
  const rows = [];
  let part = 1;
  for (const raw of prompt.split("\n")) {
    const pm = /^PART (\d+)/.exec(raw);
    if (pm) part = Number(pm[1]);
    const line = raw.replace(/\|/g, " ").replace(/\s+/g, " ").trim();
    const dm = /\b(jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:,?\s+(\d{4}))?/i.exec(line);
    const wm = /(\d{1,3})\s*%/.exec(line);
    if (!dm && !wm) continue;
    const title = line.split(/\s*[|:–-]\s*|\s+\d/)[0].slice(0, 60) || "Deadline";
    const kind = /exam|midterm|final|quiz|test/i.test(line) ? "exam" : /read|chapter/i.test(line) ? "reading" : "assignment";
    const y = dm?.[3] ?? "2026";
    const date = dm ? `${y}-${String(MONTH_N[dm[1].slice(0, 3).toLowerCase()]).padStart(2, "0")}-${String(dm[2]).padStart(2, "0")}` : null;
    rows.push({ title, kind, raw_date: dm ? dm[0] : "", date, weight: wm ? Number(wm[1]) : null, evidence: raw.trim().slice(0, 200), part, unsure: dm && !dm[3] ? "The year isn't written next to this date." : null });
  }
  return { rows: rows.slice(0, 12) };
}
const structured = (format, prompt = "") => (format?.properties?.questions ? questions() : format?.properties?.rows ? syllabusRows(prompt) : fake(format));
const readBody = (req) => new Promise((ok) => { let s = ""; req.on("data", (d) => (s += d)); req.on("end", () => { try { ok(s ? JSON.parse(s) : {}); } catch { ok({}); } }); });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

http
  .createServer(async (req, res) => {
    const b = req.method === "POST" ? await readBody(req) : {};
    const json = (o) => { res.setHeader("Content-Type", "application/json"); res.end(JSON.stringify(o)); };
    if (req.url === "/api/version") return json({ version: "demo" });
    if (req.url === "/api/tags") return json({ models: MODELS.map((name) => ({ name, size: 2.5e9, modified_at: new Date().toISOString() })) });
    if (req.url === "/api/show") return json({ capabilities: ["completion"] });
    if (req.url === "/api/generate") return json({ done: true });
    if (req.url === "/api/embed") return json({ embeddings: (b.input ?? []).map((t) => Array.from({ length: 32 }, (_, i) => Math.sin(i * 7 + t.length))) });
    if (req.url === "/api/pull") {
      res.setHeader("Content-Type", "application/x-ndjson");
      for (let i = 0; i <= 10; i++) { res.write(JSON.stringify({ status: "pulling", total: 100, completed: i * 10 }) + "\n"); await sleep(150); }
      return res.end(JSON.stringify({ status: "success" }) + "\n");
    }
    if (req.url === "/api/chat") {
      if (!b.stream) {
        const content = b.format ? JSON.stringify(structured(b.format, (b.messages ?? []).map((m) => m.content).join("\n"))) : "Mens rea is the guilty mind that must accompany the guilty act [S1].";
        await sleep(400);
        return json({ model: b.model, message: { content }, done: true, prompt_eval_count: 600, eval_count: 80, eval_duration: 2e9 });
      }
      res.setHeader("Content-Type", "application/x-ndjson");
      await sleep(500); // time to first word
      for (const w of words) {
        if (res.destroyed) return;
        res.write(JSON.stringify({ model: b.model, message: { content: w }, done: false }) + "\n");
        await sleep(DELAY);
      }
      return res.end(JSON.stringify({ model: b.model, message: { content: "" }, done: true, prompt_eval_count: 900, eval_count: words.length, eval_duration: words.length * DELAY * 1e6 }) + "\n");
    }
    res.statusCode = 404;
    res.end("{}");
  })
  .listen(AI_PORT, "127.0.0.1");

// ---------------------------------------------------------------- app
// Offline copies of third-party assets (e.g. sketch pad fonts).
await import("./vendor-assets.mjs");

const app = spawn("npx", ["next", "dev", "-H", "127.0.0.1", "-p", String(APP_PORT)], {
  cwd: ROOT,
  stdio: "inherit",
  shell: process.platform === "win32",
  // NODE_USE_ENV_PROXY: lets one-time model downloads (speech-to-text) work behind an HTTPS proxy.
  env: { ...process.env, LECTURELAB_DATA_DIR: DATA, OLLAMA_URL: `http://127.0.0.1:${AI_PORT}`, ...(process.env.HTTPS_PROXY ? { NODE_USE_ENV_PROXY: "1" } : {}) },
});
const stop = () => { app.kill(); process.exit(0); };
process.on("SIGINT", stop);
process.on("SIGTERM", stop);

async function call(p, init) {
  const r = await fetch(BASE + p, init);
  if (!r.ok) throw new Error(`${p}: ${r.status} ${await r.text()}`);
  return r.json();
}
const jsonInit = (method, body) => ({ method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

async function seed() {
  for (let i = 0; i < 120; i++) {
    try { await call("/api/courses"); break; } catch { await sleep(1000); }
  }
  if (fresh) return console.log(`\n  Demo (fresh install): open ${BASE} and go through setup like a new student.\n`);
  const courses = await call("/api/courses");
  if (courses.length === 0) {
    await call("/api/settings", jsonInit("PATCH", { chatModel: MODELS[0] }));
    await call("/api/setup/complete", jsonInit("POST", { chatModel: MODELS[0], embeddingModel: "nomic-embed-text" })).catch(() => {});
    // Matches the sample files (all Criminal Law), so answers and citations agree.
    const course = await call("/api/courses", jsonInit("POST", { title: "Criminal Law", code: "LAW 101" }));
    const form = new FormData();
    for (const f of ["Reading - Actus Reus.pdf", "Week 3 - Lecture 3 - Mens Rea.pptx", "LAW101 Syllabus.docx"]) {
      const p = path.join(ROOT, "test-fixtures", "files", f);
      if (fs.existsSync(p)) form.append("files", new Blob([fs.readFileSync(p)]), f);
    }
    await call(`/api/courses/${course.id}/documents`, { method: "POST", body: form });
  }
  // A busy semester (5 courses, ~50 topics, notes, decks, history) unless --small.
  if (!process.argv.includes("--small")) {
    const { seedVault } = await import("./demo-vault.mjs");
    seedVault(path.join(DATA, "lecturelab.db"));
  }
  console.log(`\n  Demo ready: ${BASE}  (stand-in AI, sample data in ${DATA})\n`);
}
seed().catch((e) => console.error("Demo seeding failed:", e.message));
