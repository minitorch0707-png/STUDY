"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Heart, Lock, Timer, Trophy, Zap } from "lucide-react";
import { Button, ButtonLink, Card, EmptyState, Select, Skeleton, cn } from "@/components/ui";
import { Margin } from "@/components/margin";
import { Emoji, burst } from "@/components/celebrate";
import { useApi } from "@/lib/client";
import { playSound } from "@/lib/sounds";
import { unlocked } from "@/lib/rewards";
import type { XpSummary } from "@/components/xp";
import { ShowdownHost } from "@/components/showdown-host";
import { BossRound, ConfidenceCheck, TimelineShuffle, TwoTruths } from "@/components/arcade-more";

/**
 * Arcade: quick games made from the student's own flashcards (no AI needed).
 *  Blitz: pick the right answer before the timer runs out. 3 lives, combos multiply points.
 *  Match: pair every term with its meaning as fast as you can.
 *  Source Hunt: pick the slide excerpt that supports a claim, then open it.
 *  Gravity (unlocks at level 3): questions fall; pick the answer before they land.
 */
import { GameOver, shuffle, strip, useMisses, useScoreSaver, type Game, type GameCard } from "@/components/arcade-kit";

// ---------------------------------------------------------------- Blitz

const ROUND_MS = 12000;
function Blitz({ cards, deckId, onExit }: { cards: GameCard[]; deckId: string; onExit: () => void }) {
  const save = useScoreSaver("blitz", deckId);
  const deck = useMemo(() => shuffle(cards), [cards]);
  const misses = useMisses();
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
        misses.add(card);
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
    [picked, over, options, lives, left, mult, combo, finish, score, misses, card],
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
        missed={misses.missed}
        onAgain={() => {
          misses.reset();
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
  const misses = useMisses();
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
      misses.add(cards.find((c) => c.id === first.pair), cards.find((c) => c.id === t.pair));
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
        missed={misses.missed}
        onAgain={() => {
          misses.reset();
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

// ---------------------------------------------------------------- Gravity

/** A question falls like a meteor; pick its answer (click or keys 1–4) before it hits the ground. It speeds up as you go. */
function Gravity({ cards, deckId, onExit }: { cards: GameCard[]; deckId: string; onExit: () => void }) {
  const save = useScoreSaver("gravity", deckId);
  const [run, setRun] = useState(0);
  const deck = useMemo(() => shuffle(cards), [cards, run]); // eslint-disable-line react-hooks/exhaustive-deps
  const [i, setI] = useState(0);
  const [y, setY] = useState(0);
  const [lives, setLives] = useState(3);
  const [score, setScore] = useState(0);
  const [flash, setFlash] = useState<"hit" | "boom" | null>(null);
  const misses = useMisses();
  const [over, setOver] = useState<{ best: boolean } | null>(null);
  const card = deck[i % deck.length];
  const options = useMemo(() => {
    const others = shuffle(deck.filter((c) => c.id !== card.id && strip(c.back) !== strip(card.back))).slice(0, 3);
    return shuffle([card, ...others]);
  }, [card, deck]);
  const speed = 9 + Math.min(16, i * 0.9); // % of the sky per second

  function next(hit: boolean) {
    setFlash(hit ? "hit" : "boom");
    setTimeout(() => setFlash(null), 350);
    setI((n) => n + 1);
    setY(0);
  }

  // The fall.
  useEffect(() => {
    if (over || flash) return;
    let last = performance.now();
    let raf = 0;
    const tick = (t: number) => {
      const dt = (t - last) / 1000;
      last = t;
      setY((v) => v + dt * speed);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [over, flash, speed]);

  async function finish() {
    setFlash("boom"); // stops the fall while the score saves
    const r = await save(score, `${i} meteors`);
    setOver({ best: !!r?.newBest });
    setFlash(null);
    if (r?.newBest) burst({ x: 0.5, y: 0.35 }, 1.2);
  }

  // Landed: lose a shield.
  useEffect(() => {
    if (y < 100 || over || flash) return;
    playSound("tap");
    misses.add(card);
    const left = lives - 1;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLives(left);
    if (left <= 0) finish();
    else next(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [y]);

  function pick(c: GameCard) {
    if (over || flash) return;
    if (c.id === card.id) {
      playSound("correct");
      // Higher up = more points.
      setScore((s) => s + 100 + Math.round((100 - Math.min(99, y)) * 3));
      next(true);
    } else {
      playSound("tap");
      misses.add(card);
      setY((v) => Math.min(99, v + 18)); // a wrong pick pulls it down faster
    }
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const k = Number(e.key);
      if (k >= 1 && k <= options.length) pick(options[k - 1]);
      if (e.key === "Escape") onExit();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (over)
    return (
      <GameOver
        title="Gravity over"
        big={score.toLocaleString()}
        sub={`${i} meteors · top speed ${Math.round(speed)}`}
        newBest={over.best}
        missed={misses.missed}
        onAgain={() => {
          misses.reset();
          setRun((r) => r + 1);
          setI(0);
          setY(0);
          setLives(3);
          setScore(0);
          setOver(null);
        }}
        onExit={onExit}
      />
    );

  return (
    <div className="arcade mx-auto flex h-full max-w-3xl flex-col text-white">
      <div className="flex items-center justify-between text-sm">
        <button onClick={onExit} className="rounded-lg px-2 py-1 text-white/60 hover:bg-white/10 hover:text-white">
          ← Arcade
        </button>
        <div className="flex items-center gap-4">
          <span className="flex gap-1" aria-label={`${lives} shields left`}>
            {[0, 1, 2].map((k) => (
              <Heart key={k} className={cn("size-4", k < lives ? "fill-[#f43f5e] text-[#f43f5e]" : "text-white/20")} />
            ))}
          </span>
          <span className="font-display text-2xl tabular-nums">{score.toLocaleString()}</span>
        </div>
      </div>
      <div className={cn("gravity-sky relative mt-4 h-[46vh] min-h-[280px] overflow-hidden rounded-3xl border border-white/10", flash === "boom" && "arcade-shake")}>
        <div
          className={cn("gravity-meteor absolute left-1/2 w-[min(90%,520px)] -translate-x-1/2 rounded-2xl px-5 py-4 text-center text-lg font-semibold", flash === "hit" && "gravity-meteor--hit")}
          style={{ top: `calc(${Math.min(100, y)}% - ${Math.min(100, y) * 0.9}px)` }}
        >
          {strip(card.front)}
        </div>
        <div className="gravity-ground absolute inset-x-0 bottom-0 h-3" />
      </div>
      <div className="mt-4 grid gap-2 sm:grid-cols-2">
        {options.map((o, k) => (
          <button key={o.id} onClick={() => pick(o)} className="flex items-start gap-3 rounded-2xl border border-white/15 bg-white/5 px-4 py-3 text-left text-sm transition-all hover:-translate-y-0.5 hover:bg-white/10">
            <span className="grid size-6 shrink-0 place-items-center rounded-md bg-white/10 text-xs font-bold">{k + 1}</span>
            {strip(o.back).length > 110 ? strip(o.back).slice(0, 108) + "…" : strip(o.back)}
          </button>
        ))}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- Source Hunt

interface HuntRound {
  cardId: string;
  claim: string;
  deck: string;
  options: { id: string; where: string; text: string; href: string; right: boolean }[];
}

/** Pick the slide excerpt that supports a claim, then open the real source. 8 rounds, keys 1–3, no timer. */
function SourceHunt({ deckId, onExit }: { deckId: string; onExit: () => void }) {
  const save = useScoreSaver("source", deckId);
  const [run, setRun] = useState(0);
  const { data } = useApi<{ rounds: HuntRound[] }>(`/api/play/source-hunt?run=${run}${deckId ? `&deck=${deckId}` : ""}`);
  const rounds = useMemo(() => (data?.rounds ?? []).map((r) => ({ ...r, options: shuffle(r.options) })), [data]);
  const misses = useMisses();
  const [k, setK] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [score, setScore] = useState(0);
  const [over, setOver] = useState<{ best: boolean } | null>(null);
  const round = rounds[k];

  function pick(n: number) {
    if (picked !== null || !round) return;
    setPicked(n);
    if (round.options[n].right) {
      playSound("correct");
      setScore((x) => x + 150);
    } else {
      playSound("tap");
      misses.add({ id: round.cardId, front: round.claim, back: round.options.find((o) => o.right)!.where, deck: round.deck });
    }
  }
  async function next() {
    if (k + 1 < rounds.length) {
      setK(k + 1);
      setPicked(null);
      return;
    }
    const r = await save(score, `${rounds.length - misses.missed.length}/${rounds.length} sources found`);
    setOver({ best: !!r?.newBest });
    if (score > 0) burst({ x: 0.5, y: 0.3 }, 1);
  }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const n = Number(e.key);
      if (round && n >= 1 && n <= round.options.length) pick(n - 1);
      if (picked !== null && (e.key === "Enter" || e.key === " ")) void next();
      if (e.key === "Escape") onExit();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (!data) return <Skeleton className="mx-auto h-80 max-w-3xl" />;
  if (rounds.length < 3)
    return (
      <div className="arcade mx-auto max-w-lg py-16 text-center text-white">
        <div className="font-display text-3xl">Not enough linked cards yet</div>
        <p className="mt-2 text-white/70">Source Hunt needs flashcards made from your slides (generate a deck from a topic). Then each claim can point back to the slide it came from.</p>
        <Button className="mt-6" onClick={onExit}>
          Back to arcade
        </Button>
      </div>
    );
  if (over)
    return (
      <GameOver
        title="Hunt complete"
        big={`${rounds.length - misses.missed.length}/${rounds.length}`}
        sub={`sources found · ${score} points`}
        newBest={over.best}
        missed={misses.missed}
        onAgain={() => {
          misses.reset();
          setRun((r) => r + 1);
          setK(0);
          setPicked(null);
          setScore(0);
          setOver(null);
        }}
        onExit={onExit}
      />
    );

  return (
    <div className="arcade mx-auto max-w-3xl text-white">
      <div className="flex items-center gap-4">
        <button onClick={onExit} className="rounded-lg px-2 py-1 text-sm text-white/60 hover:bg-white/10 hover:text-white">
          ← Arcade
        </button>
        <span className="rounded-full border border-white/20 px-3 py-1 text-sm tabular-nums">
          {k + 1} of {rounds.length}
        </span>
        <div className="h-2 flex-1 overflow-hidden rounded-full bg-white/10">
          <div className="hunt-progress h-full rounded-full transition-[width] duration-200" style={{ width: `${((k + (picked !== null ? 1 : 0)) / rounds.length) * 100}%` }} />
        </div>
        <span className="font-display text-2xl tabular-nums">{score}</span>
      </div>
      <div className="hunt-card mt-6 rounded-3xl p-6 sm:p-8">
        <div className="flex items-start gap-4">
          <Margin state={picked === null ? "thinking" : round.options[picked].right ? "streak" : "confused"} size={64} className="hidden shrink-0 sm:block" />
          <div>
            <div className="text-xs font-semibold uppercase tracking-widest text-[#74eefc]">Which slide supports this claim?</div>
            <div className="mt-2 text-xl font-semibold leading-snug">“{round.claim}”</div>
          </div>
        </div>
        <div className="mt-6 space-y-3">
          {round.options.map((o, n) => {
            const state = picked === null ? "idle" : o.right ? "right" : picked === n ? "wrong" : "dim";
            return (
              <button
                key={o.id}
                onClick={() => pick(n)}
                disabled={picked !== null}
                className={cn(
                  "block w-full rounded-2xl border px-4 py-3 text-left transition-all",
                  state === "idle" && "border-white/15 bg-white/5 hover:-translate-y-0.5 hover:border-[#74eefc]/70",
                  state === "right" && "border-[#4ade80] bg-[#4ade80]/15",
                  state === "wrong" && "border-[#ff879e] bg-[#ff879e]/15",
                  state === "dim" && "border-white/10 opacity-50",
                )}
              >
                <div className="flex items-center gap-2 text-sm font-semibold">
                  <span className="grid size-6 place-items-center rounded-md bg-white/10 text-xs">{n + 1}</span>
                  {picked !== null ? o.where : `Excerpt ${n + 1}`}
                </div>
                <div className="mt-1.5 text-sm text-white/80">{o.text}</div>
              </button>
            );
          })}
        </div>
        {picked !== null && (
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
            <span className="text-sm text-white/75">{round.options[picked].right ? "Found it." : "Not quite. The green one is the real source."}</span>
            <div className="flex gap-2">
              <a href={round.options.find((o) => o.right)!.href} target="_blank" rel="noreferrer" className="rounded-xl border border-white/20 px-3 py-2 text-sm hover:bg-white/10">
                Open the source
              </a>
              <Button onClick={() => void next()}>{k + 1 < rounds.length ? "Next →" : "Finish"}</Button>
            </div>
          </div>
        )}
      </div>
      <p className="mt-4 text-center text-xs text-white/50">Keys 1–3 to pick · Enter for the next claim · no timer</p>
    </div>
  );
}

// ---------------------------------------------------------------- Hub

export default function ArcadePage() {
  const [deckId, setDeckId] = useState("");
  const [game, setGame] = useState<Game | null>(null);
  const { data } = useApi<{ cards: GameCard[]; decks: { id: string; title: string; n: number }[] }>(`/api/play/cards${deckId ? `?deck=${deckId}` : ""}`);
  const enough = (data?.cards.length ?? 0) >= 4;
  const xp = useApi<XpSummary>("/api/xp").data;
  const level = xp?.level ?? 1;
  useEffect(() => {
    const want = new URLSearchParams(window.location.search).get("game");
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if ((want === "gravity" || want === "boss") && xp && unlocked(xp.level, want)) setGame(want);
  }, [xp]);

  if (game && data && enough)
    return (
      <div className="arcade-stage fixed inset-x-0 bottom-0 top-14 z-20 overflow-y-auto px-4 py-8 sm:px-8 lg:left-[232px] lg:top-0 lg:px-14 lg:py-12">
        {game === "truths" ? (
          <TwoTruths cards={data.cards} deckId={deckId} onExit={() => setGame(null)} />
        ) : game === "boss" ? (
          <BossRound cards={data.cards} deckId={deckId} onExit={() => setGame(null)} />
        ) : game === "confidence" ? (
          <ConfidenceCheck cards={data.cards} deckId={deckId} onExit={() => setGame(null)} />
        ) : game === "timeline" ? (
          <TimelineShuffle onExit={() => setGame(null)} />
        ) : game === "showdown" ? (
          <ShowdownHost deckId={deckId} onExit={() => setGame(null)} />
        ) : game === "blitz" ? (
          <Blitz cards={data.cards} deckId={deckId} onExit={() => setGame(null)} />
        ) : game === "source" ? (
          <SourceHunt deckId={deckId} onExit={() => setGame(null)} />
        ) : game === "gravity" ? (
          <Gravity cards={data.cards} deckId={deckId} onExit={() => setGame(null)} />
        ) : (
          <Match cards={data.cards} deckId={deckId} onExit={() => setGame(null)} />
        )}
      </div>
    );

  return (
    <div className="animate-rise">
      <section className="arcade-hero mb-6 rounded-[28px] px-6 pb-16 pt-7 sm:px-9">
        <div className="relative z-10 flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="text-xs font-semibold uppercase tracking-[0.2em] text-[#74eefc]">Practice</div>
            <h1 className="font-display mt-1 text-5xl">
              LectureLab <span className="text-[#ff879e]">Arcade</span>
            </h1>
            <p className="mt-2 max-w-xl text-sm text-white/80">Games made from your own flashcards and slides. Every round ends with the cards you missed, so practice turns into real review.</p>
          </div>
          {data && data.decks.length > 0 && (
            <Select value={deckId} onChange={(e) => setDeckId(e.target.value)} aria-label="Cards to play with" className="!w-auto min-w-[220px] !border-white/20 !bg-[#101a31]/85 !text-white backdrop-blur">
              <option value="">Mix from all my decks</option>
              {data.decks.map((d) => (
                <option key={d.id} value={d.id} disabled={d.n < 4}>
                  {d.title} ({d.n})
                </option>
              ))}
            </Select>
          )}
        </div>
      </section>
      {!data ? (
        <Skeleton className="h-64" />
      ) : !enough ? (
        <Card>
          <EmptyState art="no-decks" title="Make a few flashcards first" body="Add at least four cards to start. You can write them yourself or generate a deck from a course topic." action={<ButtonLink href="/flashcards">Go to flashcards</ButtonLink>} />
        </Card>
      ) : (
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {(
            [
              { id: "blitz", title: "Blitz", emoji: "fire", blurb: "Pick the right answer before time runs out. 3 lives. Streaks multiply your points up to x5.", tag: "12 s per card" },
              { id: "match", title: "Match", emoji: "target", blurb: "Pair every term with its meaning as fast as you can. Wrong picks cost a second.", tag: "6 pairs" },
              { id: "source", title: "Source Hunt", emoji: "target", blurb: "Read a claim, find the slide that backs it up, then open the real source. 8 rounds, no timer.", tag: "Find the evidence" },
              { id: "truths", title: "Two Truths and a Trap", emoji: "idea", blurb: "Three statements from your cards. One quietly swaps in the wrong meaning. Spot the trap.", tag: "6 rounds · no timer" },
              { id: "confidence", title: "Confidence Check", emoji: "brain", blurb: "Answer, then say how sure you were. Confidently wrong answers come back tomorrow.", tag: "10 cards · honest scoring" },
              { id: "timeline", title: "Timeline Shuffle", emoji: "calendar", blurb: "Put five topics back in the order your course teaches them. Arrow keys work too.", tag: "Course order" },
              { id: "boss", title: "Boss Round", emoji: "fire", blurb: "Your exam as a boss with 8 HP. Right answers hit; misses come back as rematches. No timer.", tag: "Unlocks at level 7" },
              { id: "showdown", title: "Study Showdown", emoji: "trophy", blurb: "Host a live quiz on your Wi-Fi. Friends join from their own browser with a link or QR code.", tag: "Play with friends" },
              { id: "gravity", title: "Gravity", emoji: "rocket", blurb: "Questions fall from the sky. Pick the answer (keys 1–4) before they land. It gets faster.", tag: "Unlocks at level 3" },
            ] as const
          ).map((g) => {
            const locked = (g.id === "gravity" && !unlocked(level, "gravity")) || (g.id === "boss" && !unlocked(level, "boss"));
            return (
            <button key={g.id} disabled={locked} onClick={() => setGame(g.id)} className={cn("arcade-card group relative overflow-hidden rounded-3xl p-7 text-left text-white transition-transform", locked ? "cursor-not-allowed opacity-60 grayscale-[.4]" : "hover:-translate-y-1")}>
              <div className="relative flex items-start justify-between">
                <div>
                  <div className="text-xs font-semibold uppercase tracking-widest text-[#adc1ff]">{g.tag}</div>
                  <div className="font-display mt-1 text-5xl">{g.title}</div>
                </div>
                <Emoji name={g.emoji} size={64} className="transition-transform duration-300 group-hover:rotate-6 group-hover:scale-110" />
              </div>
              <p className="relative mt-4 max-w-sm text-sm text-white/75">{g.blurb}</p>
              <div className="relative mt-6 inline-flex items-center gap-2 rounded-full bg-white px-4 py-2 text-sm font-semibold text-[#131c33]">
                {locked ? (
                  <>
                    <Lock className="size-4" /> Reach level {g.id === "boss" ? 7 : 3}
                  </>
                ) : (
                  <>
                    <Trophy className="size-4" /> Play
                  </>
                )}
              </div>
            </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
