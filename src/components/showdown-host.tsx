"use client";

import { useEffect, useState } from "react";
import { Users, Wifi, X } from "lucide-react";
import { Button, cn } from "./ui";
import { api, useApi } from "@/lib/client";

interface HostRoom {
  phase: "lobby" | "question" | "reveal" | "final";
  title: string;
  links: string[];
  total: number;
  index: number;
  question: { prompt: string; options: string[]; correct: number; msLeft: number; answered: number; counts: number[] } | null;
  players: { id: string; name: string; score: number; online: boolean }[];
  now: number;
  qr: string | null;
}

/**
 * Study Showdown host: open a quiz room on this Wi-Fi, friends join from a
 * browser with the link or QR code, you run the questions from here.
 */
export function ShowdownHost({ deckId, onExit }: { deckId: string; onExit: () => void }) {
  const { data, reload } = useApi<{ room: HostRoom | null }>("/api/showdown", { poll: 1000 });
  const [count, setCount] = useState(10);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, []);
  const act = async (action: string, extra: Record<string, unknown> = {}) => {
    setBusy(true);
    setErr(null);
    try {
      await api("/api/showdown", { method: "POST", json: { action, ...extra } });
      reload();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const room = data?.room;
  // The deadline is on the host's clock; count down from when we last heard.
  const [heardAt, setHeardAt] = useState(0);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setHeardAt(Date.now());
  }, [data]);

  if (!room)
    return (
      <div className="arcade mx-auto max-w-xl py-10 text-white">
        <button onClick={onExit} className="rounded-lg px-2 py-1 text-sm text-white/60 hover:bg-white/10 hover:text-white">
          ← Arcade
        </button>
        <div className="showdown-card mt-4 rounded-3xl p-7">
          <div className="flex items-center gap-3">
            <Users className="size-8 text-[#74eefc]" />
            <div className="font-display text-4xl">Study Showdown</div>
          </div>
          <p className="mt-3 text-white/75">Host a quiz from your flashcards. Friends on the same Wi-Fi join from their own laptop or phone browser, with no account and no app.</p>
          <ul className="mt-4 space-y-1.5 text-sm text-white/70">
            <li>• Only this quiz is shared. Your files, notes and tutor stay private on this computer.</li>
            <li>• The answers stay on your computer until each question is revealed.</li>
            <li>• The room closes when you end the game.</li>
          </ul>
          <label className="mt-5 flex items-center gap-3 text-sm">
            Questions
            <select value={count} onChange={(e) => setCount(Number(e.target.value))} className="rounded-lg border border-white/20 bg-[#101a31] px-2 py-1">
              {[5, 10, 15, 20].map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
          </label>
          {err && <p className="mt-3 text-sm text-[#ff879e]">{err}</p>}
          <button disabled={busy} onClick={() => act("start", { deckId: deckId || null, count })} className="showdown-cta mt-5 flex w-full items-center justify-center gap-2 rounded-2xl px-4 py-3 font-bold">
            <Wifi className="size-5" /> {busy ? "Opening the room…" : "Host on Wi-Fi"}
          </button>
        </div>
      </div>
    );

  const q = room.question;
  const left = q ? Math.max(0, q.msLeft - Math.max(0, now - heardAt)) : 0;
  return (
    <div className="arcade mx-auto grid max-w-5xl gap-6 text-white lg:grid-cols-[1fr_300px]">
      <div>
        <div className="flex items-center justify-between">
          <div className="text-sm text-white/60">
            {room.title} · {room.phase === "lobby" ? "Waiting for players" : room.phase === "final" ? "Finished" : `Question ${room.index + 1} of ${room.total}`}
          </div>
          <button onClick={() => act("end").then(onExit)} className="flex items-center gap-1 rounded-lg px-2 py-1 text-sm text-white/60 hover:bg-white/10 hover:text-white">
            <X className="size-4" /> End and close room
          </button>
        </div>

        {room.phase === "lobby" && (
          <div className="showdown-card mt-4 flex flex-col items-center gap-5 rounded-3xl p-7 text-center sm:flex-row sm:text-left">
            {room.qr && <div className="size-44 shrink-0 overflow-hidden rounded-2xl bg-white p-1" dangerouslySetInnerHTML={{ __html: room.qr }} aria-label="QR code to join" />}
            <div className="min-w-0">
              <div className="text-sm font-semibold uppercase tracking-widest text-[#74eefc]">Join on the same Wi-Fi</div>
              {room.links.length ? (
                room.links.map((l) => (
                  <div key={l} className="mt-2 break-all font-mono text-lg">
                    {l}
                  </div>
                ))
              ) : (
                <p className="mt-2 text-[#ff879e]">This computer isn&apos;t on a network right now. Connect to Wi-Fi and open the room again.</p>
              )}
              <p className="mt-3 text-sm text-white/60">Players scan the code or type the link into a browser. If nobody can connect, the network may block devices from seeing each other (common on school and café Wi-Fi), or your firewall may ask to allow LectureLab.</p>
              <Button className="mt-4" disabled={busy || room.players.length === 0} onClick={() => act("begin")}>
                Start the quiz ({room.players.length} player{room.players.length === 1 ? "" : "s"})
              </Button>
            </div>
          </div>
        )}

        {q && (room.phase === "question" || room.phase === "reveal") && (
          <div className="showdown-card mt-4 rounded-3xl p-7">
            <div className="font-display text-3xl leading-tight">{q.prompt}</div>
            {room.phase === "question" && (
              <div className="mt-4 h-2 overflow-hidden rounded-full bg-white/10">
                <div className="hunt-progress h-full rounded-full" style={{ width: `${(left / 20000) * 100}%` }} />
              </div>
            )}
            <div className="mt-5 grid gap-2 sm:grid-cols-2">
              {q.options.map((o, i) => (
                <div key={i} className={cn("rounded-2xl border px-4 py-3 text-sm", room.phase === "reveal" && i === q.correct ? "border-[#4ade80] bg-[#4ade80]/15" : "border-white/15 bg-white/5")}>
                  <span className="mr-2 font-bold">{i + 1}</span>
                  {o}
                  {room.phase === "reveal" && <span className="float-right text-white/70">{q.counts[i]}</span>}
                </div>
              ))}
            </div>
            <div className="mt-5 flex items-center justify-between">
              <span className="text-sm text-white/70">
                {q.answered}/{room.players.length} answered{room.phase === "question" ? ` · ${Math.ceil(left / 1000)} s` : ""}
              </span>
              {room.phase === "question" ? (
                <Button onClick={() => act("reveal")} disabled={busy}>
                  Reveal now
                </Button>
              ) : (
                <Button onClick={() => act("next")} disabled={busy}>
                  {room.index + 1 >= room.total ? "Final scores" : "Next question →"}
                </Button>
              )}
            </div>
          </div>
        )}

        {room.phase === "final" && (
          <div className="showdown-card mt-4 rounded-3xl p-7 text-center">
            <div className="text-sm font-semibold uppercase tracking-widest text-[#74eefc]">Winner</div>
            <div className="font-display mt-1 text-6xl">{room.players[0]?.name ?? "Nobody"}</div>
            <div className="mt-1 text-white/70">{room.players[0]?.score ?? 0} points</div>
            <Button className="mt-5" onClick={() => act("end").then(onExit)}>
              Close the room
            </Button>
          </div>
        )}
        {err && <p className="mt-3 text-sm text-[#ff879e]">{err}</p>}
      </div>

      <aside className="showdown-card h-fit rounded-3xl p-5">
        <div className="mb-2 flex items-center gap-2 font-semibold">
          <Users className="size-4" /> Players · {room.players.length}
        </div>
        {room.players.length === 0 && <p className="text-sm text-white/60">Nobody yet.</p>}
        <ol className="space-y-1.5 text-sm">
          {room.players.map((p, i) => (
            <li key={p.id} className="group flex items-center gap-2 rounded-lg bg-white/5 px-3 py-1.5">
              <span className="w-5 text-white/50">{i + 1}</span>
              <span className={cn("size-2 rounded-full", p.online ? "bg-[#4ade80]" : "bg-white/30")} title={p.online ? "Connected" : "Reconnecting"} />
              <span className="min-w-0 flex-1 truncate">{p.name}</span>
              <b className="tabular-nums">{p.score}</b>
              <button onClick={() => act("kick", { playerId: p.id })} className="hidden text-white/50 hover:text-[#ff879e] group-hover:block" aria-label={`Remove ${p.name}`}>
                <X className="size-3.5" />
              </button>
            </li>
          ))}
        </ol>
      </aside>
    </div>
  );
}
