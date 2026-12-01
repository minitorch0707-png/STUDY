"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { CalendarPlus, ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { Badge, Button, Card, EmptyState, PageHeader, Select, Skeleton, Tabs, cn } from "@/components/ui";
import { CourseDot } from "@/components/learning";
import { Modal } from "@/components/overlay";
import { EventEditor } from "@/components/event-editor";
import { daysUntil, formatDate, useApi } from "@/lib/client";
import { courseColor } from "@/lib/colors";

/**
 * Calendar: every confirmed exam, deadline and reading across all courses,
 * as a month grid or a list. Dates are calendar days (no time zone shifts).
 * Suggestions from syllabi wait in each course's Dates tab until confirmed.
 */
interface Ev {
  id: string;
  course_id: string;
  title: string;
  kind: string;
  date: string;
  weight: number | null;
  confirmed: number;
  course_title: string;
  course_color: string;
  source_document: string | null;
}

const pad = (n: number) => String(n).padStart(2, "0");
const ymd = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`;
const todayYmd = () => {
  const t = new Date();
  return ymd(t.getFullYear(), t.getMonth(), t.getDate());
};
const KIND_TONE: Record<string, "danger" | "warning" | "neutral" | "primary"> = { exam: "danger", assignment: "warning", reading: "neutral", other: "primary" };

export default function CalendarPage() {
  const { data, reload } = useApi<Ev[]>("/api/calendar?all=1");
  const { data: courses } = useApi<{ id: string; title: string; code: string | null }[]>("/api/courses");
  const [view, setView] = useState<"month" | "list">("month");
  const [cursor, setCursor] = useState(() => {
    const t = new Date();
    return { y: t.getFullYear(), m: t.getMonth() };
  });
  const [course, setCourse] = useState("");
  const [picked, setPicked] = useState<Ev | null>(null);
  const [adding, setAdding] = useState<string | null>(null); // course id for the add form

  const confirmed = useMemo(() => (data ?? []).filter((e) => e.confirmed && (!course || e.course_id === course)), [data, course]);
  const pending = (data ?? []).filter((e) => !e.confirmed);
  const byDay = useMemo(() => {
    const m = new Map<string, Ev[]>();
    for (const e of confirmed) m.set(e.date, [...(m.get(e.date) ?? []), e]);
    return m;
  }, [confirmed]);

  // Month grid, weeks starting Monday.
  const first = new Date(cursor.y, cursor.m, 1);
  const lead = (first.getDay() + 6) % 7;
  const daysIn = new Date(cursor.y, cursor.m + 1, 0).getDate();
  const cells = Array.from({ length: Math.ceil((lead + daysIn) / 7) * 7 }, (_, i) => {
    const d = i - lead + 1;
    return d >= 1 && d <= daysIn ? ymd(cursor.y, cursor.m, d) : null;
  });
  const today = todayYmd();
  const move = (delta: number) => setCursor((c) => ({ y: c.m + delta < 0 ? c.y - 1 : c.m + delta > 11 ? c.y + 1 : c.y, m: (c.m + delta + 12) % 12 }));
  const upcoming = confirmed.filter((e) => e.date >= today);
  const past = confirmed.filter((e) => e.date < today).reverse();

  return (
    <div className="animate-rise">
      <PageHeader
        eyebrow="Plan"
        title="Calendar"
        subtitle="Exams, deadlines and readings from all your courses."
        actions={
          <div className="flex flex-wrap gap-2">
            <a href={`/api/calendar/ics${course ? `?course=${course}` : ""}`} download className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-surface px-3 text-sm font-medium hover:bg-surface-2" title="For Apple Calendar, Google Calendar or Outlook">
              <CalendarPlus className="size-4" /> Add to my calendar
            </a>
            <Button onClick={() => setAdding(course || courses?.[0]?.id || null)} disabled={!courses?.length} icon={<Plus className="size-4" />}>
              Add date
            </Button>
          </div>
        }
      />

      {pending.length > 0 && (
        <Card className="mb-4 flex flex-wrap items-center gap-3 border-warning/40 bg-warning-soft/50 p-4 text-sm">
          <b>{pending.length} date{pending.length === 1 ? "" : "s"} from your syllabi to check.</b>
          <span className="text-muted">They appear here once you confirm them.</span>
          <span className="ml-auto flex flex-wrap gap-2">
            {[...new Set(pending.map((p) => p.course_id))].map((cid) => {
              const e = pending.find((p) => p.course_id === cid)!;
              return (
                <Link key={cid} href={`/courses/${cid}?tab=dates`} className="rounded-lg bg-surface px-2.5 py-1 font-medium text-primary-text hover:underline">
                  Check {e.course_title} →
                </Link>
              );
            })}
          </span>
        </Card>
      )}

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Tabs
          value={view}
          onChange={setView}
          tabs={[
            { id: "month", label: "Month" },
            { id: "list", label: "List" },
          ]}
        />
        <Select value={course} onChange={(e) => setCourse(e.target.value)} className="!w-auto" aria-label="Course">
          <option value="">All courses</option>
          {courses?.map((c) => (
            <option key={c.id} value={c.id}>
              {c.code ? `${c.code} · ` : ""}
              {c.title}
            </option>
          ))}
        </Select>
        {view === "month" && (
          <div className="ml-auto flex items-center gap-1">
            <Button size="sm" variant="ghost" onClick={() => move(-1)} aria-label="Previous month">
              <ChevronLeft className="size-4" />
            </Button>
            <div className="min-w-[150px] text-center font-semibold">{first.toLocaleDateString(undefined, { month: "long", year: "numeric" })}</div>
            <Button size="sm" variant="ghost" onClick={() => move(1)} aria-label="Next month">
              <ChevronRight className="size-4" />
            </Button>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                const t = new Date();
                setCursor({ y: t.getFullYear(), m: t.getMonth() });
              }}
            >
              Today
            </Button>
          </div>
        )}
      </div>

      {!data ? (
        <Skeleton className="h-96" />
      ) : view === "month" ? (
        <Card className="overflow-hidden">
          <div className="grid grid-cols-7 border-b border-border bg-surface-2 text-center text-xs font-semibold uppercase tracking-wide text-muted">
            {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
              <div key={d} className="py-2">
                {d}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7">
            {cells.map((d, i) => {
              const evs = d ? (byDay.get(d) ?? []) : [];
              return (
                <div key={i} className={cn("min-h-[104px] border-b border-r border-border p-1.5 text-xs", !d && "bg-surface-2/50", (i + 1) % 7 === 0 && "border-r-0")}>
                  {d && (
                    <>
                      <div className={cn("mb-1 grid size-6 place-items-center rounded-full text-[12px]", d === today ? "bg-primary font-bold text-on-primary" : "text-muted")}>{Number(d.slice(8))}</div>
                      <div className="space-y-1">
                        {evs.slice(0, 3).map((e) => (
                          <button
                            key={e.id}
                            onClick={() => setPicked(e)}
                            className={cn("block w-full truncate rounded-md px-1.5 py-0.5 text-left font-medium", courseColor(e.course_color).soft, e.kind === "exam" && "ring-1 ring-danger/50")}
                            title={`${e.course_title}: ${e.title}`}
                          >
                            {e.kind === "exam" ? "★ " : ""}
                            {e.title}
                          </button>
                        ))}
                        {evs.length > 3 && <div className="px-1 text-muted">+{evs.length - 3} more</div>}
                      </div>
                    </>
                  )}
                </div>
              );
            })}
          </div>
        </Card>
      ) : confirmed.length === 0 ? (
        <Card>
          <EmptyState art="no-events" title="No dates yet" body="Upload a syllabus to find exam dates and deadlines automatically, or add them yourself." />
        </Card>
      ) : (
        <div className="space-y-6">
          {[
            ["Coming up", upcoming],
            ["Earlier", past],
          ].map(([label, list]) =>
            (list as Ev[]).length ? (
              <section key={label as string}>
                <h2 className="mb-2 text-[15px] font-semibold">{label as string}</h2>
                <Card className="divide-y divide-border">
                  {(list as Ev[]).map((e) => {
                    const n = daysUntil(e.date);
                    return (
                      <button key={e.id} onClick={() => setPicked(e)} className="flex w-full items-center gap-4 px-5 py-3 text-left hover:bg-surface-2">
                        <div className="w-12 text-center">
                          <div className="text-[11px] uppercase text-muted">{formatDate(e.date, { month: "short" })}</div>
                          <div className="text-lg font-semibold leading-none">{formatDate(e.date, { day: "numeric" })}</div>
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 text-sm font-medium">
                            {e.title} <Badge tone={KIND_TONE[e.kind] ?? "neutral"}>{e.kind}</Badge>
                            {e.weight != null && <Badge>{e.weight}%</Badge>}
                          </div>
                          <div className="flex items-center gap-1.5 text-xs text-muted">
                            <CourseDot color={e.course_color} /> {e.course_title}
                          </div>
                        </div>
                        <span className={cn("shrink-0 text-xs", n >= 0 && n <= 7 ? "font-semibold text-danger" : "text-muted")}>{n === 0 ? "Today" : n === 1 ? "Tomorrow" : n > 0 ? `in ${n} days` : `${-n} days ago`}</span>
                      </button>
                    );
                  })}
                </Card>
              </section>
            ) : null,
          )}
        </div>
      )}

      <Modal open={Boolean(picked)} onClose={() => setPicked(null)} title={picked?.title ?? ""}>
        {picked && (
          <div className="space-y-3 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={KIND_TONE[picked.kind] ?? "neutral"}>{picked.kind}</Badge>
              {picked.weight != null && <Badge>{picked.weight}% of the grade</Badge>}
            </div>
            <div>{formatDate(picked.date, { weekday: "long", year: "numeric", month: "long", day: "numeric" })}</div>
            <div className="flex items-center gap-1.5 text-muted">
              <CourseDot color={picked.course_color} /> {picked.course_title}
              {picked.source_document && <span>· from {picked.source_document}</span>}
            </div>
            <div className="flex gap-2 pt-2">
              <Link href={`/courses/${picked.course_id}?tab=dates`} className="rounded-lg border border-border px-3 py-1.5 font-medium hover:bg-surface-2">
                Edit in course
              </Link>
              {picked.kind === "exam" && (
                <Link href={`/exams/new?course=${picked.course_id}`} className="rounded-lg bg-primary px-3 py-1.5 font-medium text-on-primary">
                  Practise for it
                </Link>
              )}
            </div>
          </div>
        )}
      </Modal>
      <Modal open={adding !== null} onClose={() => setAdding(null)} title="Add a date">
        {adding && (
          <div className="space-y-3">
            <Select value={adding} onChange={(e) => setAdding(e.target.value)} aria-label="Course">
              {courses?.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code ? `${c.code} · ` : ""}
                  {c.title}
                </option>
              ))}
            </Select>
            <EventEditor
              key={adding}
              courseId={adding}
              onDone={() => {
                setAdding(null);
                reload();
              }}
            />
          </div>
        )}
      </Modal>
    </div>
  );
}
