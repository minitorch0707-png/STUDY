"use client";

import { useEffect, useRef } from "react";
import { AlarmClock, Award, BookOpen, Brain, CalendarDays, Flame, GraduationCap, Layers, Lightbulb, Mic, PartyPopper, Rocket, Sparkles, Star, Target, Trophy, type LucideIcon } from "lucide-react";
import confetti from "canvas-confetti";
import { Margin } from "./margin";
import { playSound } from "@/lib/sounds";

/**
 * A quick celebration: a confetti burst from Margin in brand colours, a 3D
 * badge and (if turned on) a little chime. Only shown after the result is
 * stored. canvas-confetti skips the animation when reduced motion is on.
 * Design: design/assets/celebrations.
 */
// Dusk signals: periwinkle, its light and deep steps, apricot, and the bone ink (canvas needs literal colours).
const COLORS = ["#a0b0f4", "#b9c7ff", "#3e4999", "#f4ba87", "#f4f1ed"];
export type Badge = "trophy" | "party" | "fire" | "star" | "medal" | "hundred" | "rocket" | "sparkles";

export function burst(origin?: { x: number; y: number }, power = 1) {
  void confetti({
    particleCount: Math.round(70 * power),
    spread: 75,
    startVelocity: 38,
    ticks: 160,
    scalar: 0.9,
    origin: origin ?? { x: 0.5, y: 0.45 },
    colors: COLORS,
    disableForReducedMotion: true,
  });
}

export function Celebrate({ label, badge = "party", size = 56 }: { label: string; badge?: Badge; size?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const r = ref.current?.getBoundingClientRect();
    burst(r ? { x: (r.left + r.width / 2) / window.innerWidth, y: (r.top + r.height / 2) / window.innerHeight } : undefined);
    playSound("celebrate");
  }, []);
  return (
    <div ref={ref} className="celebrate relative mx-auto flex items-end justify-center gap-1" style={{ height: size * 1.25 }}>
      <span className="sr-only">{label}</span>
      <Margin state="streak" size={size} />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={`/brand/emoji/${badge}.png`} alt="" className="celebrate__badge" style={{ width: size * 0.8, height: size * 0.8 }} />
    </div>
  );
}

/** A small 3D emoji (Microsoft Fluent Emoji, MIT), decorative. */
type EmojiName = Badge | "books" | "brain" | "target" | "alarm" | "mic" | "idea" | "cards" | "calendar" | "grad";
const GLYPH: Record<EmojiName, LucideIcon> = { trophy: Trophy, party: PartyPopper, fire: Flame, star: Star, medal: Award, hundred: Award, rocket: Rocket, sparkles: Sparkles, books: BookOpen, brain: Brain, target: Target, alarm: AlarmClock, mic: Mic, idea: Lightbulb, cards: Layers, calendar: CalendarDays, grad: GraduationCap };
// Open items (streaks, alarms) take the apricot signal; everything else the periwinkle.
const OPEN = new Set<EmojiName>(["fire", "alarm"]);

/** A line icon in the Dusk signals (the name keeps the old emoji vocabulary, so callers stay the same). */
export function Emoji({ name, size = 20, className }: { name: EmojiName; size?: number; className?: string }) {
  const G = GLYPH[name] ?? Star;
  return <G aria-hidden width={size} height={size} strokeWidth={1.6} className={`${OPEN.has(name) ? "text-accent-2" : "text-accent"} ${className ?? ""}`} style={{ width: size, height: size }} />;
}
