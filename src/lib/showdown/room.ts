import crypto from "node:crypto";
import http from "node:http";
import os from "node:os";
import { GUEST_HTML } from "./guest-page";

/**
 * Study Showdown: a quiz room on the local Wi-Fi.
 *
 * The host's LectureLab stays on 127.0.0.1 (private). This is a SEPARATE tiny
 * web server that only knows about the one quiz being played: it serves the
 * player page, a live event stream, join and answer. No files, notes, tutor or
 * any other part of the vault are reachable through it.
 *
 * - Every request needs the room key from the invite link.
 * - The answer key stays on the host until each question is revealed.
 * - Deadlines use the host's clock; one answer per player per question;
 *   answers to an old question are ignored.
 * - Small request bodies only, at most 30 players, closes itself when the game
 *   ends or after two idle hours.
 */

export interface ShowdownCard {
  front: string;
  back: string;
}
interface Player {
  id: string;
  token: string;
  name: string;
  score: number;
  streams: Set<http.ServerResponse>;
  lastSeen: number;
}
interface Question {
  n: number;
  prompt: string;
  options: string[];
  correct: number;
  endsAt: number;
  answers: Map<string, { choice: number; at: number }>;
}
type Phase = "lobby" | "question" | "reveal" | "final";

const MAX_PLAYERS = 30;
const QUESTION_MS = 20_000;
const IDLE_MS = 2 * 60 * 60 * 1000;

const g = globalThis as unknown as { __showdown?: Room | null };

function lanAddresses() {
  const out: string[] = [];
  for (const list of Object.values(os.networkInterfaces()))
    for (const a of list ?? []) if (a.family === "IPv4" && !a.internal && !a.address.startsWith("169.254.")) out.push(a.address);
  return out;
}
const shuffle = <T,>(a: T[]) => {
  const x = [...a];
  for (let i = x.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [x[i], x[j]] = [x[j], x[i]];
  }
  return x;
};

export class Room {
  key = crypto.randomBytes(9).toString("base64url");
  phase: Phase = "lobby";
  players = new Map<string, Player>();
  questions: Question[];
  current = -1;
  server: http.Server;
  port = 0;
  lastActivity = Date.now();
  title: string;
  private timer: NodeJS.Timeout | null = null;
  private idle: NodeJS.Timeout;

  constructor(title: string, cards: ShowdownCard[], count: number) {
    this.title = title;
    const pool = shuffle(cards.filter((c) => c.front.trim() && c.back.trim()));
    this.questions = pool.slice(0, count).map((c, n) => {
      const decoys = shuffle(pool.filter((x) => x.back !== c.back)).slice(0, 3).map((x) => x.back);
      const options = shuffle([c.back, ...decoys]);
      return { n, prompt: c.front, options, correct: options.indexOf(c.back), endsAt: 0, answers: new Map() };
    });
    this.server = http.createServer((req, res) => this.handle(req, res));
    this.idle = setInterval(() => {
      if (Date.now() - this.lastActivity > IDLE_MS) stopRoom();
      for (const p of this.players.values()) for (const s of p.streams) s.write(": ping\n\n");
    }, 15_000);
  }

  async listen(preferred = 4321) {
    for (let port = preferred; port < preferred + 20; port++) {
      const ok = await new Promise<boolean>((resolve) => {
        this.server.once("error", () => resolve(false));
        this.server.listen(port, "0.0.0.0", () => resolve(true));
      });
      if (ok) {
        this.port = (this.server.address() as import("node:net").AddressInfo).port;
        return;
      }
    }
    throw new Error("Couldn't open a port for the room. Another app may be using them.");
  }

  links() {
    return lanAddresses().map((ip) => `http://${ip}:${this.port}/?k=${this.key}`);
  }

  // ------------------------------------------------------------ host actions

  start() {
    if (this.phase !== "lobby" && this.phase !== "reveal") return;
    this.next();
  }
  next() {
    if (this.current + 1 >= this.questions.length) return this.finish();
    this.current++;
    const q = this.questions[this.current];
    q.endsAt = Date.now() + QUESTION_MS;
    this.phase = "question";
    this.clearTimer();
    this.timer = setTimeout(() => this.reveal(), QUESTION_MS + 300);
    this.broadcast();
  }
  reveal() {
    if (this.phase !== "question") return;
    this.clearTimer();
    const q = this.questions[this.current];
    for (const [pid, a] of q.answers) {
      if (a.choice !== q.correct) continue;
      const p = this.players.get(pid);
      // Faster right answers score more (500–1000).
      if (p) p.score += 500 + Math.round(500 * Math.max(0, (q.endsAt - a.at) / QUESTION_MS));
    }
    this.phase = "reveal";
    this.broadcast();
  }
  finish() {
    this.clearTimer();
    this.phase = "final";
    this.broadcast();
  }
  kick(playerId: string) {
    const p = this.players.get(playerId);
    if (!p) return;
    for (const s of p.streams) s.end();
    this.players.delete(playerId);
    this.broadcast();
  }
  close() {
    this.clearTimer();
    clearInterval(this.idle);
    for (const p of this.players.values()) for (const s of p.streams) s.end();
    this.server.close();
    this.server.closeAllConnections?.();
  }
  private clearTimer() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  // ------------------------------------------------------------ views

  leaderboard() {
    return [...this.players.values()].sort((a, b) => b.score - a.score).map((p) => ({ id: p.id, name: p.name, score: p.score, online: p.streams.size > 0 }));
  }
  /** What the host sees (includes the answer key and who answered). */
  hostView() {
    const q = this.questions[this.current];
    return {
      phase: this.phase,
      title: this.title,
      links: this.links(),
      total: this.questions.length,
      index: this.current,
      question: q ? { prompt: q.prompt, options: q.options, correct: q.correct, msLeft: Math.max(0, q.endsAt - Date.now()), answered: q.answers.size, counts: q.options.map((_, i) => [...q.answers.values()].filter((a) => a.choice === i).length) } : null,
      players: this.leaderboard(),
      now: Date.now(),
    };
  }
  /** What a player's browser sees: never the answer before the reveal. */
  playerView(p: Player) {
    const q = this.questions[this.current];
    const mine = q?.answers.get(p.id);
    return {
      phase: this.phase,
      title: this.title,
      you: { name: p.name, score: p.score },
      total: this.questions.length,
      index: this.current,
      question: q && this.phase !== "lobby" ? { n: q.n, prompt: q.prompt, options: q.options, msLeft: Math.max(0, q.endsAt - Date.now()), yourChoice: mine?.choice ?? null, correct: this.phase === "reveal" || this.phase === "final" ? q.correct : null } : null,
      top: this.phase === "reveal" || this.phase === "final" || this.phase === "lobby" ? this.leaderboard().slice(0, 10).map(({ name, score }) => ({ name, score })) : [],
      players: this.players.size,
    };
  }
  broadcast() {
    this.lastActivity = Date.now();
    for (const p of this.players.values()) for (const s of p.streams) s.write(`data: ${JSON.stringify(this.playerView(p))}\n\n`);
  }

  // ------------------------------------------------------------ HTTP (guests)

  private handle(req: http.IncomingMessage, res: http.ServerResponse) {
    const url = new URL(req.url ?? "/", "http://room");
    const send = (status: number, body: unknown, type = "application/json") => {
      res.writeHead(status, { "Content-Type": type, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer" });
      res.end(typeof body === "string" ? body : JSON.stringify(body));
    };
    const given = Buffer.from(url.searchParams.get("k") ?? "");
    const keyOk = given.length === this.key.length && crypto.timingSafeEqual(given, Buffer.from(this.key));
    if (req.method === "GET" && url.pathname === "/") {
      if (!keyOk) return send(403, "<p style='font-family:system-ui'>This invite has expired or is incomplete. Ask the host for the link again.</p>", "text/html; charset=utf-8");
      return send(200, GUEST_HTML, "text/html; charset=utf-8");
    }
    if (!keyOk) return send(403, { error: "Invite expired" });
    const player = this.players.get(url.searchParams.get("p") ?? "");
    const authed = player && url.searchParams.get("t") === player.token ? player : null;

    if (req.method === "GET" && url.pathname === "/events") {
      if (!authed) return send(401, { error: "Join first" });
      res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-store", Connection: "keep-alive" });
      authed.streams.add(res);
      authed.lastSeen = Date.now();
      res.write(`data: ${JSON.stringify(this.playerView(authed))}\n\n`);
      req.on("close", () => authed.streams.delete(res));
      return;
    }
    if (req.method !== "POST") return send(404, { error: "Not found" });
    let body = "";
    req.on("data", (d: Buffer) => {
      body += d;
      if (body.length > 2048) req.destroy();
    });
    req.on("end", () => {
      let data: Record<string, unknown> = {};
      try {
        data = JSON.parse(body || "{}");
      } catch {
        return send(400, { error: "Bad request" });
      }
      if (url.pathname === "/join") {
        if (this.players.size >= MAX_PLAYERS) return send(409, { error: "The room is full." });
        if (this.phase === "final") return send(409, { error: "This game has finished." });
        let name = String(data.name ?? "").replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, 20) || "Player";
        const taken = new Set([...this.players.values()].map((p) => p.name.toLowerCase()));
        for (let i = 2; taken.has(name.toLowerCase()); i++) name = `${name.replace(/ \d+$/, "")} ${i}`;
        const p: Player = { id: crypto.randomUUID(), token: crypto.randomBytes(12).toString("base64url"), name, score: 0, streams: new Set(), lastSeen: Date.now() };
        this.players.set(p.id, p);
        this.broadcast();
        return send(200, { id: p.id, token: p.token, name });
      }
      if (url.pathname === "/answer") {
        if (!authed) return send(401, { error: "Join first" });
        const q = this.questions[this.current];
        if (this.phase !== "question" || !q || data.n !== q.n) return send(409, { error: "That question has finished." });
        if (Date.now() > q.endsAt) return send(409, { error: "Time's up." });
        if (q.answers.has(authed.id)) return send(409, { error: "You already answered." });
        const choice = Number(data.choice);
        if (!Number.isInteger(choice) || choice < 0 || choice >= q.options.length) return send(400, { error: "Bad answer" });
        q.answers.set(authed.id, { choice, at: Date.now() });
        authed.lastSeen = Date.now();
        // Everyone answered: reveal straight away.
        if (q.answers.size >= this.players.size) setTimeout(() => this.reveal(), 400);
        this.lastActivity = Date.now();
        return send(200, { ok: true });
      }
      send(404, { error: "Not found" });
    });
  }
}

export function currentRoom() {
  return g.__showdown ?? null;
}
export async function startRoom(title: string, cards: ShowdownCard[], count = 10) {
  stopRoom();
  if (cards.length < 4) throw new Error("A Showdown needs at least 4 flashcards.");
  const room = new Room(title, cards, Math.min(count, cards.length));
  await room.listen(process.env.LECTURELAB_SHOWDOWN_PORT ? Number(process.env.LECTURELAB_SHOWDOWN_PORT) : 4321);
  g.__showdown = room;
  return room;
}
export function stopRoom() {
  g.__showdown?.close();
  g.__showdown = null;
}
