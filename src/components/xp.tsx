"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Modal } from "./overlay";
import { Button } from "./ui";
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
      <Link href="/play" className="group block rounded-xl border border-white/10 bg-gradient-to-br from-[#2446d8]/35 to-transparent px-2.5 py-2 text-nav-text transition-colors hover:border-white/25" aria-label={`Level ${data.level}, ${data.into} of ${data.need} XP to the next level`}>
        <div className="flex items-center gap-2.5">
          <span className="xp-level grid size-8 shrink-0 place-items-center rounded-lg bg-[#2446d8] text-sm font-extrabold text-white shadow-[0_0_16px_rgba(36,70,216,.7)]">{data.level}</span>
          <div className="min-w-0 flex-1">
            <div className="flex items-baseline justify-between text-xs">
              <span className="font-semibold">
                Level {data.level}
                {data.today > 0 && <span className="ml-1.5 font-normal text-[#5fd39d]">+{data.today} today</span>}
              </span>
              <span className="tabular-nums text-nav-muted">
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
          <Button className="mt-5" onClick={() => setLevelUp(null)}>
            Let&apos;s go
          </Button>
        </div>
      </Modal>
    </>
  );
}
