"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui";
import { Margin } from "@/components/margin";
import { Emoji } from "@/components/celebrate";
import { useToast } from "@/components/overlay";
import { api } from "@/lib/client";
import { playSound } from "@/lib/sounds";

/** Shared pieces for the arcade games. */
export interface GameCard {
  id: string;
  front: string;
  back: string;
  deck: string;
}
export type Game = "blitz" | "match" | "gravity" | "source" | "showdown" | "boss" | "confidence" | "timeline" | "truths";

export const uid = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `g-${Date.now()}-${Math.random().toString(36).slice(2)}`);
export function shuffle<T>(a: T[]): T[] {
  const x = [...a];
  for (let i = x.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [x[i], x[j]] = [x[j], x[i]];
  }
  return x;
}
export const strip = (s: string) => s.replace(/\*\*/g, "").replace(/\s*\[S\d+(?:\s*,\s*S?\d+)*\]/g, "").trim();

export function useScoreSaver(game: Game, deckId: string) {
  const toast = useToast();
  return useCallback(
    async (score: number, detail: string) => {
      try {
        const r = await api<{ best: number; newBest: boolean; xp: number }>("/api/play/score", { method: "POST", json: { id: uid(), game, deckId: deckId || null, score, detail } });
        if (r.xp) toast(`+${r.xp} XP${r.newBest ? " · new best!" : ""}`);
        return r;
      } catch {
        return null;
      }
    },
    [game, deckId, toast],
  );
}

/** Cards missed during a round (each once), for the "Review missed cards" step. */
export function useMisses() {
  const [missed, setMissed] = useState<GameCard[]>([]);
  const add = useCallback((...cs: (GameCard | undefined)[]) => setMissed((m) => [...m, ...cs.filter((c): c is GameCard => !!c && !m.some((x) => x.id === c.id))]), []);
  return { missed, add, reset: () => setMissed([]) };
}


export function GameOver({ title, big, sub, newBest, missed = [], onAgain, onExit }: { title: string; big: string; sub: string; newBest?: boolean; missed?: GameCard[]; onAgain: () => void; onExit: () => void }) {
  const [reviewing, setReviewing] = useState(false);
  // Misses go into the Mistake Book (once per round).
  const reported = useRef(false);
  useEffect(() => {
    if (reported.current || !missed.length) return;
    reported.current = true;
    void api("/api/mistakes", { method: "POST", json: { cardIds: missed.map((c) => c.id) } }).catch(() => {});
  }, [missed]);
  if (reviewing) return <MissedReview cards={missed} onDone={() => setReviewing(false)} />;
  return (
    <div className="arcade mx-auto grid max-w-4xl items-start gap-6 py-10 text-white md:grid-cols-[1fr_320px]">
      <div className="flex flex-col items-center text-center">
        <div className="relative">
          <Margin state="streak" size={88} />
          <Emoji name={newBest ? "trophy" : "star"} size={40} className="absolute -right-6 -top-2" />
        </div>
        <div className="mt-3 text-sm font-semibold uppercase tracking-widest text-[#adc1ff]">{newBest ? "New best!" : title}</div>
        <div className="font-display mt-1 text-7xl tabular-nums">{big}</div>
        <div className="mt-2 text-sm text-white/60">{sub}</div>
        <div className="mt-6 flex gap-2">
          <Button onClick={onAgain}>Play again</Button>
          <Button variant="secondary" onClick={onExit} className="!border-white/15 !bg-white/5 !text-white hover:!bg-white/10">
            Back to arcade
          </Button>
        </div>
      </div>
      <div className="after-round rounded-3xl p-5">
        <div className="text-lg font-semibold">After the round</div>
        {missed.length === 0 ? (
          <p className="mt-2 text-sm text-white/70">No misses. Every card you saw, you got right.</p>
        ) : (
          <>
            <p className="mt-1 text-sm text-white/70">
              Review <b className="text-[#ff879e]">{missed.length}</b> missed card{missed.length === 1 ? "" : "s"}
            </p>
            <ul className="mt-3 space-y-1.5 text-sm">
              {missed.slice(0, 4).map((c) => (
                <li key={c.id} className="truncate rounded-lg bg-white/5 px-3 py-1.5 text-white/85">
                  {strip(c.front)}
                </li>
              ))}
              {missed.length > 4 && <li className="px-3 text-xs text-white/50">and {missed.length - 4} more</li>}
            </ul>
            <button onClick={() => setReviewing(true)} className="after-round__cta mt-4 w-full rounded-xl px-4 py-2.5 text-sm font-bold text-[#1a0b1f]">
              Review now →
            </button>
            <a href="/mistakes" className="mt-2 block text-center text-xs text-white/60 hover:text-white">
              Saved to your Mistake Book
            </a>
          </>
        )}
      </div>
    </div>
  );
}

/** Flip through the round's misses; each rating counts as a real flashcard review. */
export function MissedReview({ cards, onDone }: { cards: GameCard[]; onDone: () => void }) {
  const [k, setK] = useState(0);
  const [shown, setShown] = useState(false);
  const card = cards[k];
  async function rate(rating: 1 | 3) {
    try {
      await api(`/api/cards/${card.id}/review`, { method: "POST", json: { rating } });
    } catch {}
    playSound(rating === 3 ? "correct" : "tap");
    setShown(false);
    if (k + 1 >= cards.length) onDone();
    else setK(k + 1);
  }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === " " || e.key === "Enter") setShown(true);
      if (shown && e.key === "1") void rate(1);
      if (shown && (e.key === "2" || e.key === "3")) void rate(3);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  if (!card) return null;
  return (
    <div className="arcade mx-auto max-w-2xl py-8 text-white">
      <div className="flex items-center justify-between text-sm text-white/60">
        <span>
          Missed card {k + 1} of {cards.length}
        </span>
        <button onClick={onDone} className="rounded-lg px-2 py-1 hover:bg-white/10 hover:text-white">
          Done
        </button>
      </div>
      <div className="mt-4 rounded-3xl border border-white/10 bg-white/5 p-8 text-center">
        <div className="text-xs font-semibold uppercase tracking-widest text-[#adc1ff]">{card.deck}</div>
        <div className="font-display mt-3 text-3xl leading-tight">{strip(card.front)}</div>
        {shown && <div className="mt-6 border-t border-white/10 pt-6 text-lg text-white/90">{strip(card.back)}</div>}
      </div>
      <div className="mt-5 flex justify-center gap-3">
        {!shown ? (
          <Button onClick={() => setShown(true)}>Show answer</Button>
        ) : (
          <>
            <Button variant="secondary" onClick={() => rate(1)} className="!border-white/15 !bg-white/5 !text-white hover:!bg-white/10">
              1 · Again tomorrow
            </Button>
            <Button onClick={() => rate(3)}>2 · Got it now</Button>
          </>
        )}
      </div>
    </div>
  );
}

