"use client";

import { Margin } from "./margin";

/**
 * A quick (about 1 second) celebration: a confetti burst in brand colours with
 * Margin cheering. Only shown after the result is stored. With reduced motion
 * the confetti is hidden and Margin simply appears in its celebrating pose.
 * Design: design/assets/celebrations.
 */
const COLORS = ["var(--primary)", "var(--success)", "#F2B84B", "#E8590C", "var(--primary)", "#7FD3AD"];

export function Celebrate({ label, size = 56 }: { label: string; size?: number }) {
  return (
    <div className="celebrate relative mx-auto grid place-items-center" style={{ width: size * 2.2, height: size * 1.6 }}>
      <span className="sr-only">{label}</span>
      <div className="celebrate__burst" aria-hidden>
        {Array.from({ length: 14 }, (_, i) => {
          const angle = (i / 14) * Math.PI * 2;
          const dist = size * (0.75 + (i % 3) * 0.18);
          return (
            <i
              key={i}
              style={
                {
                  "--dx": `${Math.cos(angle) * dist}px`,
                  "--dy": `${Math.sin(angle) * dist * 0.8}px`,
                  "--r": `${(i * 47) % 360}deg`,
                  background: COLORS[i % COLORS.length],
                  borderRadius: i % 3 === 0 ? "999px" : "2px",
                  animationDelay: `${(i % 4) * 25}ms`,
                } as React.CSSProperties
              }
            />
          );
        })}
      </div>
      <Margin state="streak" size={size} />
    </div>
  );
}
