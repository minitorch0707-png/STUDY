"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Modal } from "./overlay";
import { Button, ButtonLink } from "./ui";
import { Margin } from "./margin";
import { Emoji, burst } from "./celebrate";
import { useApi } from "@/lib/client";
import { playSound } from "@/lib/sounds";

export interface XpSummary {
  total: number;
  today: number;
  level: number;
  into: number;
  need: number;
  rules: Record<string, string>;
  quests: { id: string; title: string; goal: number; bonus: number; progress: number; done: boolean }[];
  rewards: { id: string; level: number; kind: string; name: string; blurb: string; unlocked: boolean }[];
}

const SEEN = "ll-level-seen";

/** Level + XP bar for the sidebar; celebrates when you level up. */
export function XpBadge() {
  const { data } = useApi<XpSummary>("/api/xp", { poll: 15000 });
  const [levelUp, setLevelUp] = useState<number | null>(null);
  useEffect(() => {
    if (!data) return;
    let seen = 0;
    try {
      seen = Number(localStorage.getItem(SEEN) || 0);
    } catch {}
    if (seen && data.level > seen) {
      setLevelUp(data.level);
      burst({ x: 0.5, y: 0.35 }, 1.2);
      playSound("celebrate");
    }
    try {
      localStorage.setItem(SEEN, String(data.level));
    } catch {}
  }, [data]);
  if (!data) return null;
  const pct = Math.min(100, Math.round((data.into / data.need) * 100));
  return (
    <>
      <Link href="/rewards" className="group block rounded-xl border border-white/10 bg-gradient-to-br from-[#2446d8]/35 to-transparent px-2.5 py-2 text-nav-text transition-colors hover:border-white/25" aria-label={`Level ${data.level}, ${data.into} of ${data.need} XP to the next level`}>
        <div className="flex items-center gap-2.5">
          <span className="xp-level grid size-8 shrink-0 place-items-center rounded-lg bg-[#2446d8] text-sm font-extrabold text-white shadow-[0_0_16px_rgba(36,70,216,.7)]">{data.level}</span>
          <div className="min-w-0 flex-1">
            <div className="flex items-baseline justify-between gap-2 text-xs">
              <span className="whitespace-nowrap font-semibold">
                Level {data.level}
                {data.today > 0 && <span className="ml-1.5 font-normal text-[#5fd39d]" title={`${data.today} XP earned today`}>+{data.today}</span>}
              </span>
              <span className="shrink-0 tabular-nums text-nav-muted">
                {data.into}/{data.need} XP
              </span>
            </div>
            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/10">
              <div className="xp-fill h-full rounded-full bg-gradient-to-r from-[#7c93d9] via-[#adc1ff] to-white" style={{ width: `${pct}%` }} />
            </div>

          </div>
        </div>
      </Link>
      <Modal open={levelUp !== null} onClose={() => setLevelUp(null)} title="Level up!">
        <div className="flex flex-col items-center py-2 text-center">
          <div className="relative">
            <Margin state="streak" size={96} />
            <Emoji name="trophy" size={44} className="absolute -right-6 -top-2" />
          </div>
          <div className="font-display mt-3 text-5xl">Level {levelUp}</div>
          <p className="mt-2 max-w-xs text-sm text-muted">You&apos;re on a roll. Every lesson, flashcard and exam earns XP. Keep the streak going.</p>
          {data.rewards.filter((r) => r.level === levelUp).map((r) => (
            <div key={r.id} className="mt-4 rounded-xl border border-primary/40 bg-primary-soft px-4 py-3 text-sm">
              <span className="font-semibold text-primary-text">Unlocked: {r.name}</span>
              <div className="text-muted">{r.blurb}</div>
            </div>
          ))}
          <div className="mt-5 flex gap-2">
            <span onClick={() => setLevelUp(null)}>
              <ButtonLink href="/rewards">See my rewards</ButtonLink>
            </span>
            <Button variant="secondary" onClick={() => setLevelUp(null)}>
              Let&apos;s go
            </Button>
          </div>
        </div>
      </Modal>
    </>
  );
}

/** Today's quests with progress bars; each pays bonus XP once a day. */
export function DailyQuests({ compact }: { compact?: boolean }) {
  const { data } = useApi<XpSummary>("/api/xp", { poll: 15000 });
  if (!data) return null;
  return (
    <div className={compact ? "space-y-2.5" : "grid gap-3 sm:grid-cols-3"}>
      {data.quests.map((q) => {
        const pct = Math.min(100, Math.round((q.progress / q.goal) * 100));
        return (
          <div key={q.id} className={`quest rounded-xl border px-3.5 py-3 ${q.done ? "quest--done border-[#5fd39d]/50 bg-[#5fd39d]/10" : "border-border bg-surface-2"}`}>
            <div className="flex items-center justify-between gap-2 text-sm">
              <span className="font-semibold">{q.done ? "✓ " : ""}{q.title}</span>
              <span className="shrink-0 text-xs font-semibold text-primary-text">+{q.bonus} XP</span>
            </div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-black/10 dark:bg-white/10">
              <div className={`h-full rounded-full ${q.done ? "bg-[#5fd39d]" : "bg-primary"}`} style={{ width: `${pct}%` }} />
            </div>
            <div className="mt-1 text-xs tabular-nums text-muted">
              {Math.min(q.progress, q.goal)}/{q.goal}
            </div>
          </div>
        );
      })}
    </div>
  );
}
