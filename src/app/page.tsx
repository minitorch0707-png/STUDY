"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect } from "react";
import { ArrowRight, CalendarClock, CheckCircle2, Circle, Layers, Lightbulb, Sparkles, Target, TrendingDown, Upload } from "lucide-react";
import { Badge, ButtonLink, Card, CardHeader, ProgressBar, Skeleton, cn } from "@/components/ui";
import { CourseDot, type Mastery } from "@/components/learning";
import { api, daysUntil, formatDate, useApi } from "@/lib/client";
import { Margin } from "@/components/margin";
import { DailyQuests } from "@/components/xp";

interface Dashboard {
  recommendations: { id: string; kind: string; title: string; reason: string; href: string }[];
  plan: { id: string; kind: string; title: string; minutes: number; done: number; topic_id: string | null; course_id: string; course_title: string; course_color: string }[];
  struggling: { id: string; title: string; course_title: string; course_color: string; mastery: Mastery }[];
  upcoming: { id: string; title: string; kind: string; date: string; course_title: string; course_color: string; weight: number | null }[];
  flashcards: { due: number; fresh: number };
  streak: number;
  resume: { topic_id: string; topic_title: string; course_title: string; last_status: string | null; lesson_status: string | null } | null;
  xp: { total: number; today: number; level: number; into: number; need: number };
  vault: { topics: number; files: number; notes: number; cards: number };
  onboarding: { courses: number; documents: number; lessons: number; quizzes: number; reviews: number; notes: number; courseId: string | null; topicId: string | null };
}

function GettingStarted({ o }: { o: Dashboard["onboarding"] }) {
  const steps = [
    { done: o.courses > 0, title: "Turn your first lecture into a quiz", body: "Try the sample lecture or import your slides: a 5-question quiz in a few minutes.", href: "/start", cta: "Quick start" },
    { done: o.documents > 0, title: "Add your lecture files", body: "Slides, PDFs, Word docs, notes or photos, old or new formats.", href: o.courseId ? `/courses/${o.courseId}` : "/courses", cta: "Upload files" },
    { done: o.lessons > 0, title: "Learn a topic with the AI tutor", body: "It teaches from your slides and cites them.", href: o.topicId ? `/tutor/${o.topicId}` : "/tutor", cta: "Open tutor" },
    { done: o.quizzes > 0, title: "Take a practice quiz", body: "Find out what you really know.", href: o.courseId ? `/exams/new?course=${o.courseId}` : "/exams/new", cta: "Make a quiz" },
    { done: o.reviews > 0, title: "Review flashcards", body: "Five minutes a day beats cramming.", href: "/flashcards", cta: "Flashcards" },
  ];
  const doneCount = steps.filter((s) => s.done).length;
  if (doneCount === steps.length) return null;
  const next = steps.findIndex((s) => !s.done);
  return (
    <Card className="mb-4 overflow-hidden">
      <div className="flex flex-col gap-1 border-b border-border bg-surface-2/50 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-[15px] font-semibold">Getting started</h2>
          <p className="text-[13px] text-muted">Five quick steps to your first study session.</p>
        </div>
        <div className="flex items-center gap-3">
          <ProgressBar value={doneCount / steps.length} className="w-32" label="Getting started progress" />
          <span className="text-xs font-medium tabular-nums text-muted">{doneCount}/{steps.length}</span>
        </div>
      </div>
      <ol className="divide-y divide-border">
        {steps.map((s, i) => (
          <li key={s.title} className={cn("flex items-center gap-4 px-5 py-3", i === next && "bg-surface-2/60")}>
            <div className={cn("grid size-7 shrink-0 place-items-center rounded-full text-xs font-semibold", s.done ? "bg-success text-ink" : i === next ? "bg-primary text-on-primary" : "bg-surface-3 text-muted")}>
              {s.done ? <CheckCircle2 className="size-4" /> : i + 1}
            </div>
            <div className="min-w-0 flex-1">
              <div className={cn("text-sm font-medium", s.done && "text-muted line-through")}>{s.title}</div>
              {!s.done && <div className="text-xs text-muted">{s.body}</div>}
            </div>
            {i === next && (
              <ButtonLink href={s.href} size="sm">
                {s.cta}
              </ButtonLink>
            )}
          </li>
        ))}
      </ol>
    </Card>
  );
}


const REC_ICON: Record<string, typeof Sparkles> = { relearn: TrendingDown, flashcards: Layers, quiz: Target, start: Sparkles, plan: CalendarClock, upload: Upload, exam: CalendarClock };

/** The big hero: Margin, where you left off, and your stats, on a glowing navy backdrop. */
function HomeHero({ data, nextExam }: { data?: Dashboard; nextExam?: Dashboard["upcoming"][number] }) {
  const r = data?.resume;
  const onboarding = data?.onboarding;
  const next = r
    ? { href: `/tutor/${r.topic_id}`, label: `Resume ${r.topic_title.length > 28 ? "lesson" : r.topic_title}` }
    : onboarding && onboarding.courses === 0
      ? { href: "/start", label: "Quick start: your first quiz" }
      : onboarding?.topicId
        ? { href: `/tutor/${onboarding.topicId}`, label: "Start a lesson" }
        : onboarding?.courseId
          ? { href: `/courses/${onboarding.courseId}`, label: onboarding.documents ? "Open your course" : "Add course files" }
          : null;
  const days = nextExam ? daysUntil(nextExam.date) : null;
  // Today's run as a ruled list: the figures sit in rows, never in tiles.
  const rows = data
    ? [
        { label: `Level ${data.xp.level}`, detail: "XP toward the next level", value: `${data.xp.into}`, unit: ` / ${data.xp.need}`, open: false },
        { label: "Study streak", detail: data.streak === 1 ? "1 day in a row" : `${data.streak} days in a row`, value: `${data.streak}`, unit: data.streak === 1 ? " day" : " days", open: false },
        { label: "Flashcards", detail: data.flashcards.due ? "due for review now" : "nothing due right now", value: `${data.flashcards.due}`, unit: " due", open: data.flashcards.due > 0 },
        nextExam && days !== null
          ? { label: nextExam.title, detail: nextExam.course_title, value: days <= 0 ? "Today" : `${days}`, unit: days <= 0 ? "" : days === 1 ? " day" : " days", open: true }
          : { label: "Your vault", detail: "topics across your courses", value: `${data.vault.topics}`, unit: " topics", open: false },
      ]
    : [];
  return (
    <section className="home-hero relative mb-8 pt-2 sm:pt-4">
      <div className="relative grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,420px)] lg:items-center">
        <div className="min-w-0">
          <p className="text-sm text-muted">{new Date().toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}</p>
          <h1 className="mt-2 text-[40px] leading-[1.04] sm:text-[52px]">{r ? "Pick up where you left off." : `${greeting()}.`}</h1>
          {r ? (
            <p className="mt-3 max-w-xl text-[16px] text-text-2">
              {r.topic_title}, {r.course_title}
              {r.last_status === "interrupted" ? ". Your last answer was interrupted." : ""}
            </p>
          ) : onboarding && (
            <p className="mt-3 max-w-xl text-[16px] text-text-2">
              {onboarding.topicId ? "Your course material is ready to study." : "Add your slides to build lessons, flashcards and a map of your topics."}
            </p>
          )}
          <form
            className="mt-6 flex max-w-xl items-center gap-2 rounded-full border border-field bg-surface p-1.5 pl-5 focus-within:border-primary"
            onSubmit={(e) => {
              e.preventDefault();
              const q = new FormData(e.currentTarget).get("q")?.toString().trim();
              window.location.href = q ? `/chat?q=${encodeURIComponent(q)}` : "/chat";
            }}
          >
            <input name="q" placeholder="Ask anything about your courses" aria-label="Ask anything" className="min-w-0 flex-1 bg-transparent text-[15px] text-text outline-none placeholder:text-muted" />
            <button className="h-10 rounded-full bg-primary px-5 text-sm font-semibold text-on-primary transition-colors hover:bg-primary-hover active:translate-y-px">Ask</button>
          </form>
          {next && (
            <ButtonLink href={next.href} size="sm" variant="ghost" className="mt-3">
              {next.label}
            </ButtonLink>
          )}
        </div>
        {data && (
          <div className="glass-panel min-w-0 rounded-card p-5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="font-display text-[17px]">Today</div>
                <div className="text-[13px] text-muted">{data.xp.today ? `${data.xp.today} XP earned so far` : "Nothing studied yet today"}</div>
              </div>
              <Margin state="ready" size={52} className="hero-margin" />
            </div>
            <ul className="mt-3 divide-y divide-border">
              {rows.map((row) => (
                <li key={row.label} className="flex items-center gap-3 py-3">
                  <span className={cn("grid size-8 shrink-0 place-items-center rounded-full text-[13px] font-semibold", row.open ? "bg-warning-soft text-warning" : "bg-surface-2 text-text-2")}>{row.label.charAt(0)}</span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[14.5px] font-medium">{row.label}</div>
                    <div className="truncate text-[12.5px] text-muted">{row.detail}</div>
                  </div>
                  <div className="shrink-0 text-right text-[15px] tabular-nums">
                    {row.value}
                    <span className="text-muted">{row.unit}</span>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </section>
  );
}

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

function planHref(i: Dashboard["plan"][number]) {
  if (i.kind === "flashcards") return `/flashcards/review?course=${i.course_id}`;
  if (i.kind === "mock_exam") return `/exams/new?course=${i.course_id}&mode=exam`;
  if (i.kind === "review" && i.topic_id) return `/exams/new?course=${i.course_id}&topic=${i.topic_id}`;
  return i.topic_id ? `/tutor/${i.topic_id}` : `/courses/${i.course_id}`;
}

export default function DashboardPage() {
  return (
    <Suspense>
      <DashboardInner />
    </Suspense>
  );
}

function DashboardInner() {
  const router = useRouter();
  const params = useSearchParams();
  const { data, loading, reload } = useApi<Dashboard>("/api/dashboard");
  // First run: send new students to the one-click AI setup.
  useEffect(() => {
    api<{ setupComplete: boolean; ai: { reachable: boolean }; models: { chat: boolean } }>("/api/setup")
      .then((s) => {
        if (!s.setupComplete && !(s.ai.reachable && s.models.chat)) router.replace("/setup");
      })
      .catch(() => {});
  }, [router]);
  const nextExam = data?.upcoming.find((e) => e.kind === "exam");

  const toggle = async (id: string, done: boolean) => {
    await api(`/api/plan-items/${id}`, { method: "PATCH", json: { done } });
    reload();
  };

  return (
    <div className="animate-rise">
      <HomeHero data={data} nextExam={nextExam} />

      {data && params.get("welcome") && (
        <Card className="mb-4 flex items-center gap-4 border-success/30 bg-success-soft/60 p-4">
          <CheckCircle2 className="size-6 shrink-0 text-success" />
          <div className="text-sm">
            <b>Your private AI tutor is ready.</b> Everything runs on this computer, free and offline.
          </div>
        </Card>
      )}
      {data && data.onboarding.courses > 0 && data.onboarding.lessons === 0 && (
        <details className="mb-4">
          <summary className="mb-2 cursor-pointer text-sm font-medium text-muted">Setup checklist</summary>
          <GettingStarted o={data.onboarding} />
        </details>
      )}

      {/* The three questions: what today, what am I struggling with, when is my exam */}
      <div className="grid gap-4 md:grid-cols-3">
        <Card className="md:col-span-2 overflow-hidden">
          <CardHeader title="What to study today" subtitle={data?.plan.length ? "From your study plan" : "Suggested from your progress"} icon={<Sparkles className="size-4" />} />
          <div className="p-3 pt-3">
            {loading && !data ? (
              <div className="space-y-2 p-2">
                <Skeleton className="h-14" />
                <Skeleton className="h-14" />
                <Skeleton className="h-14" />
              </div>
            ) : data?.plan.length ? (
              <ul className="divide-y divide-border" data-animate>
                {data.plan.map((i) => (
                  <li key={i.id} className="flex items-center gap-3 px-2 py-2.5">
                    <button onClick={() => toggle(i.id, !i.done)} aria-label={i.done ? "Mark not done" : "Mark done"} className="text-muted hover:text-primary">
                      {i.done ? <CheckCircle2 className="size-5 text-success" /> : <Circle className="size-5" />}
                    </button>
                    <Link href={planHref(i)} className={cn("min-w-0 flex-1 rounded-lg px-1 hover:text-primary-text", i.done && "text-muted line-through")}>
                      <div className="truncate text-sm font-medium">{i.title}</div>
                      <div className="flex items-center gap-1.5 text-xs text-muted">
                        <CourseDot color={i.course_color} className="size-2" /> {i.course_title} · {i.minutes} min
                      </div>
                    </Link>
                    <ArrowRight className="size-4 text-muted" />
                  </li>
                ))}
              </ul>
            ) : (
              <ul className="space-y-1.5" data-animate>
                {data?.recommendations.map((r) => {
                  const Icon = REC_ICON[r.kind] ?? Lightbulb;
                  return (
                    <li key={r.id}>
                      <Link href={r.href} className="group flex items-start gap-3 rounded-xl px-3 py-3 hover:bg-surface-2 transition-colors">
                        <div className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg bg-primary-soft text-primary-text">
                          <Icon className="size-4" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-medium">{r.title}</div>
                          <div className="text-[13px] text-muted leading-snug">{r.reason}</div>
                        </div>
                        <ArrowRight className="mt-2 size-4 text-muted opacity-0 transition-opacity group-hover:opacity-100" />
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </Card>

        <Card className="flex flex-col">
          <CardHeader title="Next exam" icon={<CalendarClock className="size-4" />} />
          {nextExam ? (
            <div className="flex flex-1 flex-col justify-between p-5 pt-4">
              <div>
                <div className="flex items-center gap-2 text-xs text-muted">
                  <CourseDot color={nextExam.course_color} /> {nextExam.course_title}
                </div>
                <div className="mt-1.5 text-lg font-semibold leading-snug">{nextExam.title}</div>
                <div className="text-sm text-muted">
                  {formatDate(nextExam.date, { weekday: "short", month: "long", day: "numeric" })}
                  {nextExam.weight ? ` · ${nextExam.weight}% of grade` : ""}
                </div>
              </div>
              <div className="mt-5 flex items-end justify-between">
                <div>
                  <div className="text-4xl font-semibold tracking-tight tabular-nums">{Math.max(0, daysUntil(nextExam.date))}</div>
                  <div className="text-xs text-muted">{daysUntil(nextExam.date) === 1 ? "day to go" : "days to go"}</div>
                </div>
                <ButtonLink href={`/planner?exam=${nextExam.id}`} variant="soft" size="sm">
                  Study plan
                </ButtonLink>
              </div>
            </div>
          ) : (
            <div className="flex flex-1 flex-col items-start justify-center gap-3 p-5 text-sm text-muted">
              No upcoming exams yet. Upload a syllabus and LectureLab will find the dates, or add one yourself.
              <ButtonLink href="/planner" variant="secondary" size="sm">
                Add an exam date
              </ButtonLink>
            </div>
          )}
        </Card>
      </div>
      {data && data.onboarding.courses > 0 && (
        <section className="mt-6">
          <div className="mb-2 flex items-baseline justify-between">
            <h2 className="text-[15px] font-semibold">Today&apos;s quests</h2>
            <Link href="/rewards" className="text-sm text-primary-text hover:underline">
              Rewards
            </Link>
          </div>
          <DailyQuests />
        </section>
      )}


      {data && data.upcoming.length > 1 && (
        <Card className="mt-4">
          <CardHeader title="Coming up" icon={<CalendarClock className="size-4" />} action={<Link href="/planner" className="text-[13px] text-primary-text hover:underline">Calendar</Link>} />
          <ul className="grid gap-2 p-5 pt-4 sm:grid-cols-2 lg:grid-cols-4">
            {data.upcoming.map((e) => (
              <li key={e.id} className="rounded-xl border border-border p-3">
                <div className="flex items-center gap-2 text-xs text-muted">
                  <CourseDot color={e.course_color} className="size-2" />
                  <span className="truncate">{e.course_title}</span>
                </div>
                <div className="mt-1 truncate text-sm font-medium">{e.title}</div>
                <div className="mt-1 flex items-center gap-2 text-xs text-muted">
                  {formatDate(e.date)} <Badge tone={e.kind === "exam" ? "danger" : "neutral"}>{e.kind}</Badge>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}

    </div>
  );
}
