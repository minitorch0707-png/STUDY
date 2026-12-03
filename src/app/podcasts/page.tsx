"use client";

import { useState } from "react";
import Link from "next/link";
import { Download, FileText, Headphones, Loader2, Mic2, Play, RotateCcw, Sparkles, Trash2 } from "lucide-react";
import { Badge, Button, Card, EmptyState, PageHeader, Select, Skeleton, cn } from "@/components/ui";
import { CourseDot } from "@/components/learning";
import { useToast } from "@/components/overlay";
import { api, formatDate, useApi } from "@/lib/client";
import { play } from "@/lib/listen";
import { hostVoices } from "@/lib/voices";

/**
 * Podcast Studio: a ~5-minute, two-host episode in chapters, made from your
 * own course material. Chapter 1 plays while the rest is still being written.
 */
interface Line {
  host: "A" | "B";
  text: string;
  sources: number[];
}
interface Chapter {
  title: string;
  status: "waiting" | "writing" | "ready" | "failed";
  lines: Line[];
  sources: { documentName: string; sectionLabel: string }[];
  error?: string;
  startS?: number;
}
interface Episode {
  id: string;
  title: string;
  status: string;
  focus: string;
  style: "recap" | "walkthrough" | "exam" | null;
  runtime_s: number | null;
  lecture_name: string | null;
  chapters: Chapter[];
  created_at: string;
  course_id: string;
  course_title: string;
  course_code: string | null;
  course_color: string;
}
const STYLES = [
  { id: "recap", label: "Quick recap", hint: "The essentials, a minute or two per lecture" },
  { id: "walkthrough", label: "Full walkthrough", hint: "Every topic explained, with examples" },
  { id: "exam", label: "Exam review", hint: "What examiners look for, traps, a self-test" },
] as const;
const styleLabel = (e: Episode) => (e.style ? STYLES.find((x) => x.id === e.style)!.label : e.focus === "exam" ? "Exam review" : "Topic episode");
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;
const minutes = (cs: Chapter[]) => Math.max(1, Math.round(cs.flatMap((c) => c.lines).reduce((a, l) => a + l.text.split(/\s+/).length, 0) / 150));

function playEpisode(e: Episode, from = 0) {
  const ready = e.chapters.map((c, i) => ({ c, i })).filter(({ c, i }) => c.status === "ready" && i >= from);
  if (!ready.length) return;
  play(
    e.title,
    ready.flatMap(({ c, i }) => [{ text: `Chapter ${i + 1}. ${c.title}.`, voice: hostVoices().A }, ...c.lines.map((l) => ({ text: l.text, voice: hostVoices()[l.host] }))]),
  );
}

function NewEpisode({ onCreated }: { onCreated: () => void }) {
  const toast = useToast();
  const { data: courses } = useApi<{ id: string; title: string; code: string | null }[]>("/api/courses");
  const [course, setCourse] = useState("");
  const cid = course || courses?.[0]?.id || "";
  const { data: lectures } = useApi<{ lectures: { id: string; name: string; chapters: number }[] }>(cid ? `/api/podcasts?lectures=${cid}` : null);
  const [style, setStyle] = useState<"recap" | "walkthrough" | "exam">("walkthrough");
  const [busy, setBusy] = useState(false);
  const n = lectures?.lectures.length ?? 0;
  const make = async () => {
    setBusy(true);
    try {
      const r = await api<{ created: number; skipped: number }>("/api/podcasts", { method: "POST", json: { courseId: cid, mode: "lectures", style } });
      toast(r.created ? `Writing ${r.created} episode${r.created === 1 ? "" : "s"}, one per lecture, in course order.${r.skipped ? ` ${r.skipped} already had one.` : ""}` : "Every lecture already has an episode in this style.");
      onCreated();
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(false);
    }
  };
  if (!courses) return <Skeleton className="h-40" />;
  if (!courses.length) return null;
  return (
    <Card className="podcast-new p-5">
      <div className="flex items-center gap-2 font-semibold">
        <Mic2 className="size-4 text-primary-text" /> New episodes
      </div>
      <p className="mt-1 text-sm text-muted">One episode per lecture, in course order. Each lecture&apos;s topics become chapters you can jump between.</p>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Select value={cid} onChange={(e) => setCourse(e.target.value)} className="!w-auto" aria-label="Course">
          {courses.map((c) => (
            <option key={c.id} value={c.id}>
              {c.code ? `${c.code}: ` : ""}
              {c.title}
            </option>
          ))}
        </Select>
      </div>
      <div role="radiogroup" aria-label="Style" className="mt-4 grid gap-2 sm:grid-cols-3">
        {STYLES.map((x) => (
          <button
            key={x.id}
            role="radio"
            aria-checked={style === x.id}
            onClick={() => setStyle(x.id)}
            className={cn("rounded-inner border px-3 py-2.5 text-left transition-colors", style === x.id ? "border-primary bg-primary-soft" : "border-border hover:border-border-strong")}
          >
            <div className="text-sm font-medium">{x.label}</div>
            <div className="text-xs text-muted">{x.hint}</div>
          </button>
        ))}
      </div>
      <Button className="mt-4" onClick={make} disabled={!cid || busy || !n} icon={busy ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}>
        {n ? `Make ${n} episode${n === 1 ? "" : "s"}, one per lecture` : "No readable lectures in this course yet"}
      </Button>
    </Card>
  );
}

export default function PodcastsPage() {
  const toast = useToast();
  const { data, reload } = useApi<{ podcasts: Episode[] }>("/api/podcasts", { poll: (d) => (d?.podcasts.some((p) => p.status === "writing") ? 3000 : false) });
  return (
    <div className="animate-rise space-y-6">
      <PageHeader
        eyebrow="Learn"
        title="Podcasts"
        subtitle="Two hosts talk you through each lecture, with its topics as chapters. Play it here or download it to listen anywhere."
        actions={
          <Link href="/recaps" className="text-sm font-medium text-primary-text hover:underline">
            Short topic recaps
          </Link>
        }
      />
      <NewEpisode onCreated={reload} />
      {!data ? (
        <Skeleton className="h-40" />
      ) : data.podcasts.length === 0 ? (
        <Card>
          <EmptyState art="no-topics" title="No episodes yet" body="Pick a course and a style above to make one episode per lecture." />
        </Card>
      ) : (
        <div className="space-y-3">
          {data.podcasts.map((e) => {
            const ready = e.chapters.filter((c) => c.status === "ready").length;
            return (
              <Card key={e.id} className="overflow-hidden">
                <div className="flex flex-wrap items-center gap-3 px-5 py-4">
                  <div className="podcast-art grid size-12 shrink-0 place-items-center rounded-xl text-ink">
                    <Mic2 className="size-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 font-semibold">
                      {e.title}
                      <Badge tone={e.style === "exam" || e.focus === "exam" ? "warning" : "neutral"}>{styleLabel(e)}</Badge>
                      {e.status === "writing" && (
                        <Badge tone="primary">
                          <Loader2 className="size-3 animate-spin" /> Writing chapter {Math.min(ready + 1, e.chapters.length)} of {e.chapters.length}
                        </Badge>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 text-xs text-muted">
                      <CourseDot color={e.course_color} /> {e.course_code || e.course_title}, {e.runtime_s ? <span className="tabular-nums text-text-2">{clock(e.runtime_s)} long</span> : ready ? `about ${minutes(e.chapters)} min (estimated until the audio is made)` : "getting ready"}
                    </div>
                  </div>
                  <Button onClick={() => playEpisode(e)} disabled={!ready} icon={<Play className="size-4" />}>
                    Play
                  </Button>
                  <a href={`/api/podcasts/${e.id}/audio`} download className={cn("rounded-lg p-2 text-muted hover:bg-surface-2 hover:text-text", !ready && "pointer-events-none opacity-40")} title="Download audio" aria-label="Download audio">
                    <Download className="size-4" />
                  </a>
                  <a href={`/api/podcasts/${e.id}?format=txt`} download className="rounded-lg p-2 text-muted hover:bg-surface-2 hover:text-text" title="Download transcript with sources" aria-label="Download transcript">
                    <FileText className="size-4" />
                  </a>
                  <button
                    onClick={async () => {
                      await api(`/api/podcasts/${e.id}`, { method: "DELETE" });
                      reload();
                    }}
                    className="rounded-lg p-2 text-muted hover:text-danger"
                    aria-label={`Delete ${e.title}`}
                  >
                    <Trash2 className="size-4" />
                  </button>
                </div>
                <ol className="divide-y divide-border border-t border-border bg-surface-2/40 text-sm">
                  {e.chapters.map((c, i) => (
                    <li key={i} className="flex items-center gap-3 px-5 py-2.5">
                      <span className="w-10 text-xs tabular-nums text-muted">{c.startS != null ? clock(c.startS) : i + 1}</span>
                      <span className="min-w-0 flex-1 truncate">{c.title}</span>
                      {c.status === "ready" ? (
                        <>
                          <span className="hidden text-xs text-muted sm:inline">{c.sources.length ? `from ${[...new Set(c.sources.map((s) => s.documentName))].slice(0, 2).join(", ")}` : ""}</span>
                          <button onClick={() => playEpisode(e, i)} className="rounded-md px-2 py-1 text-xs font-medium text-primary-text hover:bg-primary-soft">
                            Play from here
                          </button>
                        </>
                      ) : c.status === "failed" ? (
                        <button
                          onClick={async () => {
                            await api(`/api/podcasts/${e.id}`, { method: "POST" });
                            toast("Trying again…");
                            reload();
                          }}
                          className="flex items-center gap-1 text-xs text-danger hover:underline"
                          title={c.error}
                        >
                          <RotateCcw className="size-3" /> Failed, retry
                        </button>
                      ) : (
                        <span className="flex items-center gap-1 text-xs text-muted">{c.status === "writing" ? <><Loader2 className="size-3 animate-spin" /> Writing…</> : "Waiting"}</span>
                      )}
                    </li>
                  ))}
                </ol>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
