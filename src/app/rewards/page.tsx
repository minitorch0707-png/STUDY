"use client";

import { useEffect, useState } from "react";
import { Lock } from "lucide-react";
import { ButtonLink, Card, PageHeader, Skeleton, cn } from "@/components/ui";
import { Margin } from "@/components/margin";
import { Emoji } from "@/components/celebrate";
import { DailyQuests, type XpSummary } from "@/components/xp";
import { applyLook } from "@/components/shell";
import { useApi } from "@/lib/client";

/**
 * Rewards: what XP and levels are for. Levels unlock looks (themes), arcade
 * games and Margin outfits; daily quests pay bonus XP. Everything is local.
 */
const LOOKS = [
  { id: "classic", name: "Classic", level: 1, swatch: "linear-gradient(135deg,#f5f6fa,#2446d8)" },
  { id: "neon", name: "Neon", level: 2, swatch: "radial-gradient(circle at 30% 30%,#6d8bff,#4f46e5 40%,#05091a 75%)" },
  { id: "aurora", name: "Aurora", level: 4, swatch: "linear-gradient(135deg,#2dd4bf,#6366f1 55%,#f472b6)" },
];

function read(key: string, fallback: string) {
  try {
    return localStorage.getItem(key) || fallback;
  } catch {
    return fallback;
  }
}

export default function RewardsPage() {
  const { data } = useApi<XpSummary>("/api/xp", { poll: 15000 });
  const [look, setLook] = useState("classic");
  const [shades, setShades] = useState(false);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLook(read("ll-look", "classic"));
    setShades(read("ll-shades", "0") === "1");
  }, []);

  function equip(id: string) {
    applyLook(id);
    setLook(id);
  }
  function toggleShades() {
    const on = !shades;
    document.documentElement.classList.toggle("margin-shades", on);
    try {
      localStorage.setItem("ll-shades", on ? "1" : "0");
    } catch {}
    setShades(on);
  }

  if (!data) return <Skeleton className="h-96" />;
  const pct = Math.min(100, Math.round((data.into / data.need) * 100));
  const next = data.rewards.find((r) => !r.unlocked);

  return (
    <div className="animate-rise space-y-6">
      <PageHeader eyebrow="Progress" title="Rewards" subtitle="Study earns XP. XP levels you up. Levels unlock new looks, games and outfits for Margin." />

      <Card className="rewards-hero relative overflow-hidden">
        <div className="flex flex-wrap items-center gap-6">
          <div className="rewards-level grid size-24 shrink-0 place-items-center rounded-3xl text-5xl font-extrabold text-white">{data.level}</div>
          <div className="min-w-[220px] flex-1">
            <div className="text-sm font-semibold uppercase tracking-widest text-primary-text">Level {data.level}</div>
            <div className="font-display mt-1 text-3xl">{data.total.toLocaleString()} XP</div>
            <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-black/10 dark:bg-white/10">
              <div className="xp-fill h-full rounded-full bg-gradient-to-r from-[#7c93d9] via-[#adc1ff] to-white" style={{ width: `${pct}%` }} />
            </div>
            <div className="mt-1.5 text-sm text-muted">
              {data.need - data.into} XP to level {data.level + 1}
              {next && (
                <>
                  {" "}
                  · next unlock: <span className="font-semibold text-text">{next.name}</span> at level {next.level}
                </>
              )}
            </div>
          </div>
          <Margin state="streak" size={88} className="hidden sm:block" />
        </div>
      </Card>

      <section>
        <h2 className="mb-3 text-lg font-semibold">Today&apos;s quests</h2>
        <DailyQuests />
      </section>

      <section>
        <h2 className="mb-3 text-lg font-semibold">Looks</h2>
        <div className="grid gap-3 sm:grid-cols-3">
          {LOOKS.map((l) => {
            const open = data.level >= l.level;
            return (
              <button
                key={l.id}
                disabled={!open}
                onClick={() => equip(l.id)}
                className={cn("look-tile rounded-2xl border p-3 text-left transition-all", look === l.id ? "border-primary ring-2 ring-primary/40" : "border-border hover:-translate-y-0.5", !open && "cursor-not-allowed opacity-60")}
              >
                <div className="relative h-24 rounded-xl" style={{ background: l.swatch }}>
                  {!open && (
                    <div className="absolute inset-0 grid place-items-center rounded-xl bg-black/45 text-white">
                      <Lock className="size-6" />
                    </div>
                  )}
                </div>
                <div className="mt-2 flex items-center justify-between text-sm">
                  <span className="font-semibold">{l.name}</span>
                  <span className="text-xs text-muted">{look === l.id ? "Equipped" : open ? "Tap to wear" : `Level ${l.level}`}</span>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      <section>
        <h2 className="mb-3 text-lg font-semibold">Unlocks</h2>
        <div className="grid gap-3 md:grid-cols-2">
          {data.rewards.map((r) => (
            <Card key={r.id} className={cn("flex items-center gap-4", !r.unlocked && "opacity-70")}>
              <div className={cn("grid size-14 shrink-0 place-items-center rounded-2xl", r.unlocked ? "bg-primary-soft" : "bg-surface-2")}>
                {r.unlocked ? <Emoji name={r.kind === "game" ? "target" : r.kind === "margin" ? "sparkles" : "star"} size={34} /> : <Lock className="size-6 text-muted" />}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="font-semibold">{r.name}</span>
                  <span className="rounded-full bg-surface-2 px-2 py-0.5 text-xs text-muted">Level {r.level}</span>
                </div>
                <div className="text-sm text-muted">{r.blurb}</div>
              </div>
              {r.unlocked && r.kind === "game" && (
                <ButtonLink href={`/play?game=${r.id}`} size="sm">
                  Play
                </ButtonLink>
              )}
              {r.unlocked && r.id === "shades" && (
                <button onClick={toggleShades} className="flex items-center gap-2 rounded-lg border border-border px-2 py-1 text-sm hover:bg-surface-2">
                  <Margin state="ready" size={32} />
                  {shades ? "Take off" : "Put on"}
                </button>
              )}
            </Card>
          ))}
        </div>
      </section>

      <section>
        <h2 className="mb-2 text-lg font-semibold">How to earn XP</h2>
        <Card>
          <ul className="grid gap-x-6 gap-y-1.5 text-sm sm:grid-cols-2">
            {Object.entries(data.rules).map(([k, v]) => (
              <li key={k} className="flex gap-2">
                <span className="text-primary-text">✦</span>
                {v}
              </li>
            ))}
          </ul>
        </Card>
      </section>
    </div>
  );
}
