"use client";

import { useEffect, useState } from "react";
import { ActivityCalendar } from "react-activity-calendar";
import { Card, CardHeader } from "./ui";
import { Emoji } from "./celebrate";

/**
 * GitHub-style study calendar: one square per day, darker = more studying.
 * Uses react-activity-calendar (MIT). Colours follow the app theme.
 */
/** Follows the app's own light/dark switch (the html.dark class), not just the OS setting. */
function useIsDark() {
  const [dark, setDark] = useState(false);
  useEffect(() => {
    const el = document.documentElement;
    const read = () => setDark(el.classList.contains("dark"));
    read();
    const mo = new MutationObserver(read);
    mo.observe(el, { attributes: true, attributeFilter: ["class"] });
    return () => mo.disconnect();
  }, []);
  return dark;
}

export function StudyHeatmap({ days, streak }: { days: { date: string; count: number; level: number }[]; streak: number }) {
  const dark = useIsDark();
  if (!days?.length) return null;
  const active = days.filter((d) => d.count > 0).length;
  return (
    <Card>
      <CardHeader
        title="Your study calendar"
        subtitle={`${active} study day${active === 1 ? "" : "s"} in the last 6 months`}
        icon={<Emoji name="calendar" size={18} />}
        action={
          streak > 0 ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-warning-soft px-2.5 py-1 text-xs font-semibold text-warning">
              <Emoji name="fire" size={14} /> {streak}-day streak
            </span>
          ) : null
        }
      />
      <div className="overflow-x-auto p-5 pt-3 text-text-2">
        <ActivityCalendar
          data={days}
          maxLevel={4}
          blockSize={13}
          blockMargin={3}
          blockRadius={3}
          fontSize={12}
          weekStart={1}
          colorScheme={dark ? "dark" : "light"}
          theme={{
            light: ["var(--surface-3)", "#C9D3F5", "#8FA4EE", "#4F6BE0", "#2446D8"],
            dark: ["var(--surface-3)", "#33447A", "#4D63AE", "#7D93E0", "#ADC1FF"],
          }}
          labels={{ totalCount: "{{count}} study actions in the last 6 months", legend: { less: "Less", more: "More" } }}
        />
      </div>
    </Card>
  );
}
