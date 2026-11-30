"use client";

import { useEffect, useRef } from "react";
import confetti from "canvas-confetti";
import { Margin } from "./margin";
import { playSound } from "@/lib/sounds";

/**
 * A quick celebration: a confetti burst from Margin in brand colours, a 3D
 * badge and (if turned on) a little chime. Only shown after the result is
 * stored. canvas-confetti skips the animation when reduced motion is on.
 * Design: design/assets/celebrations.
 */
const COLORS = ["#2446D8", "#ADC1FF", "#207354", "#F2B84B", "#E8590C", "#7FD3AD"];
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
export function Emoji({ name, size = 20, className }: { name: Badge | "books" | "brain" | "target" | "alarm" | "mic" | "idea" | "cards" | "calendar" | "grad"; size?: number; className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={`/brand/emoji/${name}.png`} alt="" aria-hidden width={size} height={size} className={className} style={{ width: size, height: size }} />;
}
