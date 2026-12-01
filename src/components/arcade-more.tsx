"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Skull } from "lucide-react";
import { Button, Skeleton, cn } from "./ui";
import { Margin } from "./margin";
import { burst } from "./celebrate";
import { GameOver, shuffle, strip, useMisses, useScoreSaver, type GameCard } from "./arcade-kit";
import { api, useApi } from "@/lib/client";
import { playSound } from "@/lib/sounds";

function useKeys(handler: (key: string) => void) {
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === "INPUT") return;
      handler(e.key);
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  });
}

function optionsFor(card: GameCard, deck: GameCard[]) {
  const others = shuffle(deck.filter((c) => c.id !== card.id && strip(c.back) !== strip(card.back))).slice(0, 3);
  return shuffle([card, ...others]);
}

function Header({ onExit, children }: { onExit: () => void; children?: React.ReactNode }) {
  return (
    <div className="flex items-center gap-4">
      <button onClick={onExit} className="rounded-lg px-2 py-1 text-sm text-white/60 hover:bg-white/10 hover:text-white">
        ← Arcade
      </button>
      {children}
    </div>
  );
}

// ---------------------------------------------------------------- Boss Round

const BOSS_HP = 8;
/**
 * Boss Round: your exam as a boss with 8 HP. Each right answer deals a hit;
 * a miss comes back later as a rematch (up to twice). Untimed, and a miss
 * never costs XP, so it's fine for anyone who needs more time.
 */
export function BossRound({ cards, deckId, onExit }: { cards: GameCard[]; deckId: string; onExit: () => void }) {
  const save = useScoreSaver("boss", deckId);
  const [run, setRun] = useState(0);
  const start = useMemo(() => shuffle(cards).slice(0, BOSS_HP), [cards, run]); // eslint-disable-line react-hooks/exhaustive-deps
  const [queue, setQueue] = useState<{ card: GameCard; tries: number }[]>(() => start.map((card) => ({ card, tries: 0 })));
  const [hp, setHp] = useState(BOSS_HP);
  const [turns, setTurns] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const [hit, setHit] = useState(false);
  const [over, setOver] = useState<{ won: boolean; best: boolean } | null>(null);
  const misses = useMisses();
  const cur = queue[0];
  const options = useMemo(() => (cur ? optionsFor(cur.card, cards) : []), [cur, cards]);

  async function end(won: boolean, finalHp: number) {
    const score = (BOSS_HP - finalHp) * 150 + (won ? 600 : 0) - misses.missed.length * 20;
    const r = await save(Math.max(0, score), won ? `Boss defeated in ${turns + 1} turns` : `Boss left with ${finalHp} HP`);
    if (won) burst({ x: 0.5, y: 0.3 }, 1.3);
    setOver({ won, best: !!r?.newBest });
  }
  function pick(c: GameCard) {
    if (!cur || picked) return;
    setPicked(c.id);
    const right = c.id === cur.card.id;
    const nextHp = right ? hp - 1 : hp;
    if (right) {
      setHp(nextHp);
      setHit(true);
      playSound("correct");
      setTimeout(() => setHit(false), 450);
    } else {
      misses.add(cur.card);
      playSound("tap");
    }
    setTimeout(() => {
      setPicked(null);
      setTurns((t) => t + 1);
      const rest = queue.slice(1);
      const rematch = !right && cur.tries < 2 ? [{ card: cur.card, tries: cur.tries + 1 }] : [];
      const next = [...rest, ...rematch];
      setQueue(next);
      if (nextHp <= 0) void end(true, 0);
      else if (!next.length) void end(false, nextHp);
    }, right ? 600 : 1300);
  }
  useKeys((k) => {
    const n = Number(k);
    if (n >= 1 && n <= options.length) pick(options[n - 1]);
  });

  if (over)
    return (
      <GameOver
        title={over.won ? "Boss defeated!" : "The boss survived"}
        big={over.won ? "WIN" : `${hp} HP`}
        sub={over.won ? `${turns} turns · ${misses.missed.length} rematches` : "Review the misses and try again."}
        newBest={over.best}
        missed={misses.missed}
        onAgain={() => {
          misses.reset();
          setRun((r) => r + 1);
          setQueue(shuffle(cards).slice(0, BOSS_HP).map((card) => ({ card, tries: 0 })));
          setHp(BOSS_HP);
          setTurns(0);
          setOver(null);
        }}
        onExit={onExit}
      />
    );
  if (!cur) return null;
  return (
    <div className="arcade mx-auto max-w-3xl text-white">
      <Header onExit={onExit}>
        <div className="flex-1">
          <div className="mb-1 flex items-center justify-between text-xs font-semibold uppercase tracking-widest text-[#ff879e]">
            <span className="flex items-center gap-1.5">
              <Skull className="size-4" /> Exam boss
            </span>
            <span>
              {hp}/{BOSS_HP} HP
            </span>
          </div>
          <div className="flex gap-1" aria-label={`Boss has ${hp} of ${BOSS_HP} HP`}>
            {Array.from({ length: BOSS_HP }, (_, i) => (
              <div key={i} className={cn("h-3 flex-1 rounded-sm transition-all duration-300", i < hp ? "boss-hp" : "bg-white/10")} />
            ))}
          </div>
        </div>
      </Header>
      <div className={cn("boss-arena mt-6 flex items-center gap-5 rounded-3xl p-6", hit && "boss-arena--hit")}>
        <div className={cn("boss-face grid size-20 shrink-0 place-items-center rounded-2xl text-4xl", hit && "boss-face--hit")} aria-hidden>
          👾
        </div>
        <div className="min-w-0">
          {cur.tries > 0 && <div className="text-xs font-semibold uppercase tracking-widest text-[#ffd479]">Rematch</div>}
          <div className="font-display text-2xl leading-tight sm:text-3xl">{strip(cur.card.front)}</div>
        </div>
      </div>
      <div className="mt-5 grid gap-3 sm:grid-cols-2">
        {options.map((o, n) => {
          const state = !picked ? "idle" : o.id === cur.card.id ? "right" : picked === o.id ? "wrong" : "dim";
          return (
            <button
              key={o.id}
              onClick={() => pick(o)}
              disabled={!!picked}
              className={cn(
                "flex items-start gap-3 rounded-2xl border px-4 py-3 text-left text-sm transition-all",
                state === "idle" && "border-white/15 bg-white/5 hover:-translate-y-0.5 hover:border-[#ff879e]/70",
                state === "right" && "border-[#4ade80] bg-[#4ade80]/15",
                state === "wrong" && "border-[#ff879e] bg-[#ff879e]/15",
                state === "dim" && "border-white/10 opacity-50",
              )}
            >
              <span className="grid size-6 shrink-0 place-items-center rounded-md bg-white/10 text-xs font-bold">{n + 1}</span>
              {strip(o.back)}
            </button>
          );
        })}
      </div>
      <p className="mt-4 text-center text-xs text-white/50">No timer · keys 1–4 · a miss comes back as a rematch</p>
    </div>
  );
}

// ---------------------------------------------------------------- Confidence Check

const CONF = [
  { id: "sure", label: "Sure", key: "s" },
  { id: "think", label: "Think so", key: "t" },
  { id: "guess", label: "Guessing", key: "g" },
] as const;
type Conf = (typeof CONF)[number]["id"];

/**
 * Confidence Check: answer, then say how sure you were. Confidently wrong
 * answers are the dangerous ones: they're scheduled for tomorrow's review.
 */
export function ConfidenceCheck({ cards, deckId, onExit }: { cards: GameCard[]; deckId: string; onExit: () => void }) {
  const save = useScoreSaver("confidence", deckId);
  const [run, setRun] = useState(0);
  const deck = useMemo(() => shuffle(cards).slice(0, 10), [cards, run]); // eslint-disable-line react-hooks/exhaustive-deps
  const [i, setI] = useState(0);
  const [choice, setChoice] = useState<GameCard | null>(null);
  const [log, setLog] = useState<{ card: GameCard; right: boolean; conf: Conf }[]>([]);
  const [over, setOver] = useState<{ best: boolean } | null>(null);
  const card = deck[i];
  const options = useMemo(() => (card ? optionsFor(card, cards) : []), [card, cards]);
  const misses = useMisses();

  async function rate(conf: Conf) {
    if (!choice || !card) return;
    const right = choice.id === card.id;
    playSound(right ? "correct" : "tap");
    if (!right) misses.add(card);
    // Confidently wrong → back tomorrow (counts as a real "Again" review).
    if (!right && conf === "sure") void api(`/api/cards/${card.id}/review`, { method: "POST", json: { rating: 1 } }).catch(() => {});
    const next = [...log, { card, right, conf }];
    setLog(next);
    setChoice(null);
    if (i + 1 < deck.length) setI(i + 1);
    else {
      const score = next.reduce((a, x) => a + (x.right ? (x.conf === "sure" ? 150 : x.conf === "think" ? 110 : 80) : x.conf === "sure" ? 0 : 30), 0);
      const r = await save(score, `${next.filter((x) => x.right).length}/${next.length} right`);
      setOver({ best: !!r?.newBest });
    }
  }
  useKeys((k) => {
    const n = Number(k);
    if (!choice && n >= 1 && n <= options.length) setChoice(options[n - 1]);
    const c = CONF.find((x) => x.key === k.toLowerCase());
    if (choice && c) void rate(c.id);
  });

  if (over) {
    const sureWrong = log.filter((x) => x.conf === "sure" && !x.right).length;
    const guessRight = log.filter((x) => x.conf === "guess" && x.right).length;
    return (
      <GameOver
        title="Confidence check"
        big={`${log.filter((x) => x.right).length}/${log.length}`}
        sub={`${sureWrong} confidently wrong${sureWrong ? " (back tomorrow)" : ""} · ${guessRight} lucky guess${guessRight === 1 ? "" : "es"}`}
        newBest={over.best}
        missed={misses.missed}
        onAgain={() => {
          misses.reset();
          setRun((r) => r + 1);
          setI(0);
          setLog([]);
          setOver(null);
        }}
        onExit={onExit}
      />
    );
  }
  if (!card) return null;
  return (
    <div className="arcade mx-auto max-w-3xl text-white">
      <Header onExit={onExit}>
        <span className="rounded-full border border-white/20 px-3 py-1 text-sm">
          {i + 1} of {deck.length}
        </span>
      </Header>
      <div className="hunt-card mt-6 rounded-3xl p-6 sm:p-8">
        <div className="text-xs font-semibold uppercase tracking-widest text-[#74eefc]">{card.deck}</div>
        <div className="font-display mt-2 text-3xl leading-tight">{strip(card.front)}</div>
        <div className="mt-5 grid gap-2 sm:grid-cols-2">
          {options.map((o, n) => (
            <button
              key={o.id}
              onClick={() => setChoice(o)}
              className={cn("flex items-start gap-3 rounded-2xl border px-4 py-3 text-left text-sm transition-all", choice?.id === o.id ? "border-[#c8a8ff] bg-[#c8a8ff]/15" : "border-white/15 bg-white/5 hover:border-[#74eefc]/60")}
            >
              <span className="grid size-6 shrink-0 place-items-center rounded-md bg-white/10 text-xs font-bold">{n + 1}</span>
              {strip(o.back)}
            </button>
          ))}
        </div>
        {choice && (
          <div className="mt-6">
            <div className="text-sm text-white/75">How sure are you?</div>
            <div className="mt-2 flex flex-wrap gap-2">
              {CONF.map((c) => (
                <Button key={c.id} variant={c.id === "sure" ? "primary" : "secondary"} onClick={() => rate(c.id)} className={c.id === "sure" ? "" : "!border-white/15 !bg-white/5 !text-white hover:!bg-white/10"}>
                  {c.label} <span className="ml-1 text-xs opacity-60">({c.key.toUpperCase()})</span>
                </Button>
              ))}
            </div>
          </div>
        )}
      </div>
      <p className="mt-4 text-center text-xs text-white/50">Pick an answer (1–4), then how sure you are. Being honest scores best.</p>
    </div>
  );
}

// ---------------------------------------------------------------- Timeline Shuffle

interface TimelineRound {
  course: string;
  items: { id: string; title: string; ord: number }[];
}

/**
 * Timeline Shuffle: put five topics back in the order your course teaches
 * them. Move with the arrows (or keyboard), then check.
 */
export function TimelineShuffle({ onExit }: { onExit: () => void }) {
  const save = useScoreSaver("timeline", "");
  const [run, setRun] = useState(0);
  const { data } = useApi<{ round: TimelineRound | null }>(`/api/play/timeline?run=${run}`);
  const [order, setOrder] = useState<TimelineRound["items"]>([]);
  const [focus, setFocus] = useState(0);
  const [checked, setChecked] = useState<{ right: number; best: boolean } | null>(null);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (data?.round) setOrder(shuffle(data.round.items));
  }, [data]);
  const correct = useMemo(() => [...order].sort((a, b) => a.ord - b.ord), [order]);

  function move(k: number, d: -1 | 1) {
    const j = k + d;
    if (checked || j < 0 || j >= order.length) return;
    const next = [...order];
    [next[k], next[j]] = [next[j], next[k]];
    setOrder(next);
    setFocus(j);
    playSound("tap");
  }
  async function check() {
    const right = order.filter((x, k) => x.id === correct[k].id).length;
    if (right === order.length) {
      burst({ x: 0.5, y: 0.3 }, 1);
      playSound("celebrate");
    }
    const r = await save(right * 200, `${right}/${order.length} in place`);
    setChecked({ right, best: !!r?.newBest });
  }
  useKeys((k) => {
    if (k === "ArrowUp") move(focus, -1);
    if (k === "ArrowDown") move(focus, 1);
    if (k === "Enter" && !checked) void check();
  });

  if (!data) return <Skeleton className="mx-auto h-80 max-w-2xl" />;
  if (!data.round)
    return (
      <div className="arcade mx-auto max-w-lg py-16 text-center text-white">
        <div className="font-display text-3xl">Not enough topics yet</div>
        <p className="mt-2 text-white/70">Timeline Shuffle needs a course with at least 4 topics. Upload a few lectures and it&apos;s ready.</p>
        <Button className="mt-6" onClick={onExit}>
          Back to arcade
        </Button>
      </div>
    );
  return (
    <div className="arcade mx-auto max-w-2xl text-white">
      <Header onExit={onExit} />
      <div className="hunt-card mt-6 rounded-3xl p-6 sm:p-8">
        <div className="flex items-start gap-4">
          <Margin state={checked ? (checked.right === order.length ? "streak" : "confused") : "thinking"} size={56} className="hidden shrink-0 sm:block" />
          <div>
            <div className="text-xs font-semibold uppercase tracking-widest text-[#74eefc]">{data.round.course}</div>
            <div className="mt-1 text-xl font-semibold">Put these in the order your course covers them.</div>
          </div>
        </div>
        <ol className="mt-5 space-y-2">
          {order.map((x, k) => {
            const ok = checked && x.id === correct[k].id;
            return (
              <li
                key={x.id}
                tabIndex={0}
                onFocus={() => setFocus(k)}
                className={cn(
                  "flex items-center gap-3 rounded-2xl border px-4 py-3 outline-none transition-all",
                  focus === k && !checked ? "border-[#74eefc] bg-[#74eefc]/10" : "border-white/15 bg-white/5",
                  checked && (ok ? "border-[#4ade80] bg-[#4ade80]/10" : "border-[#ff879e] bg-[#ff879e]/10"),
                )}
              >
                <span className="grid size-7 place-items-center rounded-lg bg-white/10 text-sm font-bold">{k + 1}</span>
                <span className="flex-1">{x.title}</span>
                {checked && !ok && <span className="text-xs text-white/60">should be #{correct.findIndex((c) => c.id === x.id) + 1}</span>}
                {!checked && (
                  <span className="flex gap-1">
                    <button onClick={() => move(k, -1)} disabled={k === 0} aria-label={`Move ${x.title} up`} className="rounded-md p-1 hover:bg-white/10 disabled:opacity-30">
                      <ArrowUp className="size-4" />
                    </button>
                    <button onClick={() => move(k, 1)} disabled={k === order.length - 1} aria-label={`Move ${x.title} down`} className="rounded-md p-1 hover:bg-white/10 disabled:opacity-30">
                      <ArrowDown className="size-4" />
                    </button>
                  </span>
                )}
              </li>
            );
          })}
        </ol>
        <div className="mt-5 flex items-center justify-between">
          <span className="text-sm text-white/70">{checked ? `${checked.right}/${order.length} in the right place${checked.best ? " · new best!" : ""}` : "Arrow keys move the highlighted topic"}</span>
          {checked ? (
            <Button
              onClick={() => {
                setChecked(null);
                setRun((r) => r + 1);
              }}
            >
              Another course →
            </Button>
          ) : (
            <Button onClick={() => void check()}>Check order</Button>
          )}
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- Two Truths and a Trap

/**
 * Two Truths and a Trap: three statements built from your own cards; two
 * pair a term with its real meaning, one quietly swaps in another card's
 * meaning. Find the trap; the reveal shows exactly what was swapped.
 */
export function TwoTruths({ cards, deckId, onExit }: { cards: GameCard[]; deckId: string; onExit: () => void }) {
  const save = useScoreSaver("truths", deckId);
  const [run, setRun] = useState(0);
  const rounds = useMemo(() => {
    const pool = shuffle(cards);
    const out: { claims: { card: GameCard; shown: string; trap: boolean }[] }[] = [];
    for (let i = 0; i + 3 <= pool.length && out.length < 6; i += 3) {
      const [a, b, c] = pool.slice(i, i + 3);
      const swap = shuffle(cards.filter((x) => x.id !== c.id && strip(x.back) !== strip(c.back)))[0];
      if (!swap) break;
      out.push({ claims: shuffle([{ card: a, shown: strip(a.back), trap: false }, { card: b, shown: strip(b.back), trap: false }, { card: c, shown: strip(swap.back), trap: true }]) });
    }
    return out;
  }, [cards, run]); // eslint-disable-line react-hooks/exhaustive-deps
  const [k, setK] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [score, setScore] = useState(0);
  const [over, setOver] = useState<{ best: boolean } | null>(null);
  const misses = useMisses();
  const round = rounds[k];

  function pick(n: number) {
    if (picked !== null || !round) return;
    setPicked(n);
    const trap = round.claims.findIndex((c) => c.trap);
    if (n === trap) {
      playSound("correct");
      setScore((s) => s + 150);
    } else {
      playSound("tap");
      misses.add(round.claims[trap].card);
    }
  }
  async function next() {
    if (k + 1 < rounds.length) {
      setK(k + 1);
      setPicked(null);
      return;
    }
    const r = await save(score, `${score / 150}/${rounds.length} traps found`);
    setOver({ best: !!r?.newBest });
  }
  useKeys((key) => {
    const n = Number(key);
    if (n >= 1 && n <= 3) pick(n - 1);
    if (picked !== null && (key === "Enter" || key === " ")) void next();
  });

  if (rounds.length < 2)
    return (
      <div className="arcade mx-auto max-w-lg py-16 text-center text-white">
        <div className="font-display text-3xl">Needs a few more cards</div>
        <p className="mt-2 text-white/70">Two Truths and a Trap needs at least 6 flashcards.</p>
        <Button className="mt-6" onClick={onExit}>
          Back to arcade
        </Button>
      </div>
    );
  if (over)
    return (
      <GameOver
        title="Traps found"
        big={`${score / 150}/${rounds.length}`}
        sub="Each trap paired a term with another card's meaning."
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
  const trap = round.claims.findIndex((c) => c.trap);
  return (
    <div className="arcade mx-auto max-w-3xl text-white">
      <Header onExit={onExit}>
        <span className="rounded-full border border-white/20 px-3 py-1 text-sm">
          {k + 1} of {rounds.length}
        </span>
        <span className="font-display ml-auto text-2xl tabular-nums">{score}</span>
      </Header>
      <div className="hunt-card mt-6 rounded-3xl p-6 sm:p-8">
        <div className="text-xs font-semibold uppercase tracking-widest text-[#ff879e]">Two truths and a trap</div>
        <div className="mt-1 text-xl font-semibold">Which statement gets it wrong?</div>
        <div className="mt-5 space-y-3">
          {round.claims.map((c, n) => {
            const state = picked === null ? "idle" : n === trap ? "trap" : picked === n ? "wrong" : "ok";
            return (
              <button
                key={n}
                onClick={() => pick(n)}
                disabled={picked !== null}
                className={cn(
                  "block w-full rounded-2xl border px-4 py-3 text-left transition-all",
                  state === "idle" && "border-white/15 bg-white/5 hover:-translate-y-0.5 hover:border-[#ff879e]/70",
                  state === "trap" && "border-[#ff879e] bg-[#ff879e]/15",
                  state === "wrong" && "border-white/30 bg-white/10",
                  state === "ok" && "border-[#4ade80]/50 bg-[#4ade80]/10",
                )}
              >
                <div className="flex gap-3">
                  <span className="grid size-6 shrink-0 place-items-center rounded-md bg-white/10 text-xs font-bold">{n + 1}</span>
                  <span>
                    <b>{strip(c.card.front)}</b> <span className="text-white/60">→</span> {c.shown}
                  </span>
                </div>
                {picked !== null && n === trap && (
                  <div className="mt-2 pl-9 text-sm text-white/80">
                    The trap. It really means: <b className="text-[#4ade80]">{strip(c.card.back)}</b>
                  </div>
                )}
              </button>
            );
          })}
        </div>
        {picked !== null && (
          <div className="mt-5 flex items-center justify-between">
            <span className="text-sm text-white/75">{picked === trap ? "You spotted it." : "Not that one: the pink one swapped meanings."}</span>
            <Button onClick={() => void next()}>{k + 1 < rounds.length ? "Next →" : "Finish"}</Button>
          </div>
        )}
      </div>
      <p className="mt-4 text-center text-xs text-white/50">Keys 1–3 · Enter for the next one · no timer</p>
    </div>
  );
}
