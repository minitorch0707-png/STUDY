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
 * values. It only listens on 127.0.0.1. Demo data lives in ./.demo-data and
 * never touches a real install.
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const DATA = path.join(ROOT, ".demo-data");
const AI_PORT = Number(process.env.DEMO_AI_PORT || 11998);
const APP_PORT = Number(process.env.PORT || 3000);
const DELAY = Number(process.env.DEMO_AI_DELAY_MS || 60); // per word; raise it to study loading states
const fresh = process.argv.includes("--fresh");
const BASE = `http://127.0.0.1:${APP_PORT}`;

if (fresh) fs.rmSync(DATA, { recursive: true, force: true });
fs.mkdirSync(DATA, { recursive: true });

// ---------------------------------------------------------------- stand-in AI (Ollama-compatible)
const ANSWER = `## In a nutshell

Price elasticity of demand measures how strongly the quantity people buy reacts when the price changes [S1].

## Key concepts

- Elasticity compares **percentage** changes, not absolute ones [S1].
- When the absolute value is greater than 1, demand is **elastic**: a 10% price rise cuts quantity by more than 10% [S1].
- Goods with many close substitutes tend to have more elastic demand than necessities.

## Recap

- Elastic: |E| > 1. Inelastic: |E| < 1 [S1].
- Revenue falls when price rises on elastic demand.`;

const words = ANSWER.split(/(?<=\s)/);
const MODELS = ["qwen3:4b-instruct-2507-q4_K_M", "qwen3:4b", "nomic-embed-text:latest", "gemma3:4b"];
function fake(schema) {
  if (!schema || typeof schema !== "object") return null;
  if (schema.anyOf) return fake(schema.anyOf.find((s) => s.type !== "null") ?? schema.anyOf[0]);
  if (schema.type === "object") return Object.fromEntries(Object.entries(schema.properties ?? {}).map(([k, v]) => [k, fake(v)]));
  if (schema.type === "array") return Array.from({ length: Math.max(schema.minItems ?? 0, 3) }, (_, i) => fakeAt(schema.items, i));
  if (schema.type === "string") return schema.enum ? schema.enum[0] : "Elasticity of demand";
  if (schema.type === "integer" || schema.type === "number") return schema.minimum ?? 1;
  if (schema.type === "boolean") return false;
  return null;
}
const fakeAt = (schema, i) => {
  const v = fake(schema);
  if (v && typeof v === "object" && "title" in v) v.title = ["Elasticity", "Market equilibrium", "Consumer surplus"][i % 3];
  if (v && typeof v === "object" && "options" in v && Array.isArray(v.options)) v.options = ["Elastic", "Inelastic", "Unit elastic", "Perfectly inelastic"];
  return v;
};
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
        const content = b.format ? JSON.stringify(fake(b.format)) : "Elasticity measures responsiveness of quantity to price [S1].";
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
const app = spawn("npx", ["next", "dev", "-H", "127.0.0.1", "-p", String(APP_PORT)], {
  cwd: ROOT,
  stdio: "inherit",
  shell: process.platform === "win32",
  env: { ...process.env, LECTURELAB_DATA_DIR: DATA, OLLAMA_URL: `http://127.0.0.1:${AI_PORT}` },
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
    const course = await call("/api/courses", jsonInit("POST", { title: "Microeconomics", code: "ECON 1006" }));
    await call("/api/courses", jsonInit("POST", { title: "Criminal Law", code: "LAW 101" })).catch(() => {});
    const form = new FormData();
    for (const f of ["Reading - Actus Reus.pdf", "Week 3 - Lecture 3 - Mens Rea.pptx", "LAW101 Syllabus.docx"]) {
      const p = path.join(ROOT, "test-fixtures", "files", f);
      if (fs.existsSync(p)) form.append("files", new Blob([fs.readFileSync(p)]), f);
    }
    await call(`/api/courses/${course.id}/documents`, { method: "POST", body: form });
  }
  console.log(`\n  Demo ready: ${BASE}  (stand-in AI, sample data in .demo-data/)\n`);
}
seed().catch((e) => console.error("Demo seeding failed:", e.message));
