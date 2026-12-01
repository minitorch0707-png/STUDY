"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Heart, Timer, Trophy, Zap } from "lucide-react";
import { Button, ButtonLink, Card, EmptyState, PageHeader, Select, Skeleton, cn } from "@/components/ui";
import { Margin } from "@/components/margin";
import { Emoji, burst } from "@/components/celebrate";
import { useToast } from "@/components/overlay";
import { api, useApi } from "@/lib/client";
import { playSound } from "@/lib/sounds";

/**
 * Arcade: quick games made from the student's own flashcards (no AI needed).
 *  Blitz: pick the right answer before the timer runs out. 3 lives, combos multiply points.
 *  Match: pair every term with its meaning as fast as you can.
 */
interface GameCard {
  id: string;
  front: string;
  back: string;
  deck: string;
}
type Game = "blitz" | "match";

const uid = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `g-${Date.now()}-${Math.random().toString(36).slice(2)}`);
function shuffle<T>(a: T[]): T[] {
  const x = [...a];
  for (let i = x.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [x[i], x[j]] = [x[j], x[i]];
  }
  return x;
}
const strip = (s: string) => s.replace(/\*\*/g, "").replace(/\s*\[S\d+(?:\s*,\s*S?\d+)*\]/g, "").trim();

function useScoreSaver(game: Game, deckId: string) {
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

// ---------------------------------------------------------------- Blitz

const ROUND_MS = 12000;
function Blitz({ cards, deckId, onExit }: { cards: GameCard[]; deckId: string; onExit: () => void }) {
  const save = useScoreSaver("blitz", deckId);
  const deck = useMemo(() => shuffle(cards), [cards]);
  const [i, setI] = useState(0);
  const [lives, setLives] = useState(3);
  const [score, setScore] = useState(0);
  const [combo, setCombo] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [left, setLeft] = useState(ROUND_MS);
  const [over, setOver] = useState(false);
  const [result, setResult] = useState<{ best: number; newBest: boolean } | null>(null);
  const [shake, setShake] = useState(false);
  const advanceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (advanceTimer.current !== null) clearTimeout(advanceTimer.current);
  }, []);
  const card = deck[i % deck.length];
  const options = useMemo(() => {
    const others = shuffle(deck.filter((c) => c.id !== card.id && strip(c.back) !== strip(card.back))).slice(0, 3);
    return shuffle([card, ...others]).map((c) => ({ text: strip(c.back), right: c.id === card.id }));
  }, [card, deck]);
  const mult = Math.min(5, 1 + Math.floor(combo / 3));

  const finish = useCallback(
    async (final: number) => {
      setOver(true);
      if (final > 0) burst({ x: 0.5, y: 0.3 }, 1);
      playSound("celebrate");
      setResult(await save(final, `${i} answered`));
    },
    [save, i],
  );

  const answer = useCallback(
    (k: number | null) => {
      if (picked !== null || over || advanceTimer.current !== null) return;
      setPicked(k ?? -1);
      const right = k !== null && options[k]?.right;
      let nextLives = lives;
      if (right) {
        const gained = Math.round((100 + Math.floor(left / 100)) * mult);
        setScore((s) => s + gained);
        setCombo((c) => c + 1);
        playSound("correct");
        if ((combo + 1) % 5 === 0) burst({ x: 0.5, y: 0.25 }, 0.5);
      } else {
        nextLives = lives - 1;
        setLives(nextLives);
        setCombo(0);
        setShake(true);
        playSound("tap");
        setTimeout(() => setShake(false), 400);
      }
      advanceTimer.current = setTimeout(() => {
        advanceTimer.current = null;
        if (nextLives <= 0) {
          void finish(score);
          return;
        }
        setI((x) => x + 1);
        setPicked(null);
        setLeft(ROUND_MS);
      }, right ? 550 : 1100);
    },
    [picked, over, options, lives, left, mult, combo, finish, score],
  );

  useEffect(() => {
    if (picked !== null || over) return;
    const t = setInterval(() => setLeft((l) => Math.max(0, l - 100)), 100);
    return () => clearInterval(t);
  }, [picked, over, i]);
  useEffect(() => {
    if (left === 0 && picked === null && !over) answer(null);
  }, [left, picked, over, answer]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const n = Number(e.key);
      if (n >= 1 && n <= options.length) answer(n - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [answer, options.length]);

  if (over)
    return (
      <GameOver
        title="Blitz over"
        big={score.toLocaleString()}
        sub={`${i} cards answered · best ${result?.best?.toLocaleString() ?? "…"}`}
        newBest={result?.newBest}
        onAgain={() => {
          setI(0);
          setLives(3);
          setScore(0);
          setCombo(0);
          setPicked(null);
          setLeft(ROUND_MS);
          setOver(false);
          setResult(null);
        }}
        onExit={onExit}
      />
    );

  return (
    <div className="arcade mx-auto max-w-3xl">
      <div className="mb-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-1" aria-label={`${lives} lives left`}>
          {[0, 1, 2].map((k) => (
            <Heart key={k} className={cn("size-6 transition-all", k < lives ? "fill-[#f43f5e] text-[#f43f5e]" : "scale-75 text-white/20")} />
          ))}
        </div>
        <div className={cn("flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-bold transition-colors", mult > 1 ? "bg-[#f59e0b] text-[#131c33]" : "bg-white/10 text-white/70")}>
          <Zap className="size-4" /> x{mult} combo
        </div>
        <div className="font-display text-3xl tabular-nums text-white" aria-live="polite">
          {score.toLocaleString()}
        </div>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
        <div className={cn("h-full rounded-full transition-[width] duration-100 ease-linear", left < 3000 ? "bg-[#f43f5e]" : "bg-[#adc1ff]")} style={{ width: `${(left / ROUND_MS) * 100}%` }} />
      </div>
      <div className={cn("mt-6 rounded-3xl border border-white/10 bg-white/5 p-8 text-center backdrop-blur", shake && "arcade-shake")}>
        <div className="text-xs font-semibold uppercase tracking-widest text-[#adc1ff]">{card.deck}</div>
        <div className="font-display mt-3 text-3xl leading-tight text-white sm:text-4xl">{strip(card.front)}</div>
      </div>
      <div className="mt-5 grid gap-3 sm:grid-cols-2">
        {options.map((o, k) => {
          const state = picked === null ? "idle" : o.right ? "right" : picked === k ? "wrong" : "dim";
          return (
            <button
              key={k}
              onClick={() => answer(k)}
              disabled={picked !== null}
              className={cn(
                "flex min-h-[64px] items-center gap-3 rounded-2xl border px-4 py-3 text-left text-[15px] font-medium transition-all",
                state === "idle" && "border-white/15 bg-white/5 text-white hover:-translate-y-0.5 hover:border-[#adc1ff] hover:bg-white/10",
                state === "right" && "scale-[1.02] border-[#4ade80] bg-[#4ade80]/20 text-white",
                state === "wrong" && "border-[#f43f5e] bg-[#f43f5e]/20 text-white",
                state === "dim" && "border-white/10 bg-white/5 text-white/40",
              )}
            >
              <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-white/10 text-xs font-bold">{k + 1}</span>
              <span>{o.text}</span>
            </button>
          );
        })}
      </div>
      <p className="mt-4 text-center text-xs text-white/50">Keys 1–4 to answer · every 3 in a row raises your combo</p>
    </div>
  );
}

// ---------------------------------------------------------------- Match

function Match({ cards, deckId, onExit }: { cards: GameCard[]; deckId: string; onExit: () => void }) {
  const save = useScoreSaver("match", deckId);
  const [round, setRound] = useState(0);
  const tiles = useMemo(() => {
    const pick = shuffle(cards).slice(0, 6);
    return shuffle(pick.flatMap((c) => [{ key: `${c.id}-f`, pair: c.id, text: strip(c.front) }, { key: `${c.id}-b`, pair: c.id, text: strip(c.back) }]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cards, round]);
  const [sel, setSel] = useState<string | null>(null);
  const [done, setDone] = useState<Set<string>>(new Set());
  const [miss, setMiss] = useState<string | null>(null);
  const [startAt, setStartAt] = useState(() => Date.now());
  const [now, setNow] = useState(() => Date.now());
  const [finished, setFinished] = useState<{ ms: number; best: number | null; newBest?: boolean } | null>(null);
  const pairs = tiles.length / 2;

  useEffect(() => {
    if (finished) return;
    const t = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(t);
  }, [finished]);

  const click = async (t: (typeof tiles)[number]) => {
    if (done.has(t.pair) || finished) return;
    if (!sel) return setSel(t.key);
    if (sel === t.key) return setSel(null);
    const first = tiles.find((x) => x.key === sel)!;
    if (first.pair === t.pair) {
      const next = new Set(done).add(t.pair);
      setDone(next);
      setSel(null);
      playSound("correct");
      if (next.size === pairs) {
        const ms = Math.max(0, now - startAt);
        burst({ x: 0.5, y: 0.35 }, 1);
        playSound("celebrate");
        // Faster = more points (stored so higher is better).
        const points = Math.max(0, Math.round(60000 - ms) + pairs * 500);
        setFinished({ ms, best: null });
        const r = await save(points, `${(ms / 1000).toFixed(1)} s`);
        setFinished({ ms, best: r?.best ?? null, newBest: r?.newBest });
      }
    } else {
      setMiss(t.key);
      setStartAt((t) => t - 1000); // one-second penalty
      playSound("tap");
      setTimeout(() => {
        setMiss(null);
        setSel(null);
      }, 450);
    }
  };

  if (finished)
    return (
      <GameOver
        title="All matched!"
        big={`${(finished.ms / 1000).toFixed(1)}s`}
        sub={`${pairs} pairs · wrong picks add a second`}
        newBest={finished.newBest}
        onAgain={() => {
          setRound((r) => r + 1);
          setDone(new Set());
          setSel(null);
          setFinished(null);
          setStartAt(Date.now());
        }}
        onExit={onExit}
      />
    );

  return (
    <div className="arcade mx-auto max-w-4xl">
      <div className="mb-4 flex items-center justify-between">
        <div className="text-sm font-semibold text-white/70">
          {done.size}/{pairs} pairs
        </div>
        <div className="font-display flex items-center gap-2 text-3xl tabular-nums text-white">
          <Timer className="size-6 text-[#adc1ff]" /> {(Math.max(0, now - startAt) / 1000).toFixed(1)}s
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
        {tiles.map((t) => {
          const isDone = done.has(t.pair);
          return (
            <button
              key={t.key}
              onClick={() => click(t)}
              disabled={isDone}
              className={cn(
                "flex min-h-[104px] items-center justify-center rounded-2xl border p-3 text-center text-sm font-medium transition-all duration-200",
                isDone && "scale-90 border-transparent bg-[#4ade80]/10 text-white/0 opacity-0",
                !isDone && sel === t.key && "-translate-y-1 border-[#adc1ff] bg-[#2446d8]/40 text-white shadow-[0_0_24px_rgba(173,193,255,.35)]",
                !isDone && miss === t.key && "arcade-shake border-[#f43f5e] bg-[#f43f5e]/20 text-white",
                !isDone && sel !== t.key && miss !== t.key && "border-white/15 bg-white/5 text-white hover:-translate-y-0.5 hover:bg-white/10",
              )}
            >
              {t.text.length > 90 ? t.text.slice(0, 88) + "…" : t.text}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function GameOver({ title, big, sub, newBest, onAgain, onExit }: { title: string; big: string; sub: string; newBest?: boolean; onAgain: () => void; onExit: () => void }) {
  return (
    <div className="arcade mx-auto flex max-w-md flex-col items-center py-10 text-center text-white">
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
  );
}

// ---------------------------------------------------------------- Hub

export default function ArcadePage() {
  const [deckId, setDeckId] = useState("");
  const [game, setGame] = useState<Game | null>(null);
  const { data } = useApi<{ cards: GameCard[]; decks: { id: string; title: string; n: number }[] }>(`/api/play/cards${deckId ? `?deck=${deckId}` : ""}`);
  const enough = (data?.cards.length ?? 0) >= 4;

  if (game && data && enough)
    return (
      <div className="arcade-stage fixed inset-x-0 bottom-0 top-14 z-20 overflow-y-auto px-4 py-8 sm:px-8 lg:left-[232px] lg:top-0 lg:px-14 lg:py-12">
        {game === "blitz" ? <Blitz cards={data.cards} deckId={deckId} onExit={() => setGame(null)} /> : <Match cards={data.cards} deckId={deckId} onExit={() => setGame(null)} />}
      </div>
    );

  return (
    <div className="animate-rise">
      <PageHeader
        eyebrow="Practice"
        title="Arcade"
        subtitle="Practice recalling the cards you’ve made for class. Try Blitz for quick answers or Match for terms that are easy to mix up."
        actions={
          data && data.decks.length > 0 ? (
            <Select value={deckId} onChange={(e) => setDeckId(e.target.value)} aria-label="Cards to play with" className="min-w-[220px]">
              <option value="">Mix from all my decks</option>
              {data.decks.map((d) => (
                <option key={d.id} value={d.id} disabled={d.n < 4}>
                  {d.title} ({d.n})
                </option>
              ))}
            </Select>
          ) : null
        }
      />
      {!data ? (
        <Skeleton className="h-64" />
      ) : !enough ? (
        <Card>
          <EmptyState art="no-decks" title="Make a few flashcards first" body="Add at least four cards to start. You can write them yourself or generate a deck from a course topic." action={<ButtonLink href="/flashcards">Go to flashcards</ButtonLink>} />
        </Card>
      ) : (
        <div className="grid gap-5 md:grid-cols-2">
          {(
            [
              { id: "blitz", title: "Blitz", emoji: "fire", blurb: "Pick the right answer before time runs out. 3 lives. Streaks multiply your points up to x5.", tag: "12 s per card" },
              { id: "match", title: "Match", emoji: "target", blurb: "Pair every term with its meaning as fast as you can. Wrong picks cost a second.", tag: "6 pairs" },
            ] as const
          ).map((g) => (
            <button key={g.id} onClick={() => setGame(g.id)} className="arcade-card group relative overflow-hidden rounded-3xl p-7 text-left text-white transition-transform hover:-translate-y-1">
              <div className="relative flex items-start justify-between">
                <div>
                  <div className="text-xs font-semibold uppercase tracking-widest text-[#adc1ff]">{g.tag}</div>
                  <div className="font-display mt-1 text-5xl">{g.title}</div>
                </div>
                <Emoji name={g.emoji} size={64} className="transition-transform duration-300 group-hover:rotate-6 group-hover:scale-110" />
              </div>
              <p className="relative mt-4 max-w-sm text-sm text-white/75">{g.blurb}</p>
              <div className="relative mt-6 inline-flex items-center gap-2 rounded-full bg-white px-4 py-2 text-sm font-semibold text-[#131c33]">
                <Trophy className="size-4" /> Play
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
