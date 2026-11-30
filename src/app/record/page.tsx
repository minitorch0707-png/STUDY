"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { FileAudio, Mic, Pause, Play, Square, Trash2 } from "lucide-react";
import { Badge, Button, ButtonLink, Card, CardHeader, EmptyState, ErrorNote, Field, InfoNote, Input, PageHeader, ProgressBar, Select, Skeleton, cn } from "@/components/ui";
import { Margin } from "@/components/margin";
import { Emoji, burst } from "@/components/celebrate";
import { useToast } from "@/components/overlay";
import { api, timeAgo, useApi } from "@/lib/client";
import { importRecording, pauseRecording, resumeRecording, startRecording, stopRecording, subscribeRecorder, type RecorderState } from "@/lib/recorder";
import { playSound } from "@/lib/sounds";

interface Segment {
  idx: number;
  start_s: number;
  end_s: number;
  status: "pending" | "done" | "failed";
  text: string | null;
}
interface Recording {
  id: string;
  course_id: string;
  title: string;
  status: "recording" | "transcribing" | "ready" | "saved" | "failed";
  duration_s: number;
  document_id: string | null;
  error: string | null;
  created_at: string;
  segments: Segment[];
  progress: number;
}
interface ListItem {
  id: string;
  title: string;
  course_title: string;
  status: Recording["status"];
  duration_s: number;
  created_at: string;
  segments: number;
  segments_done: number;
}

const clock = (s: number) => {
  const t = Math.max(0, Math.floor(s));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  return `${h ? `${h}:` : ""}${String(m).padStart(h ? 2 : 1, "0")}:${String(t % 60).padStart(2, "0")}`;
};
const defaultTitle = () => `Lecture · ${new Date().toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })}`;

function useRecorder() {
  const [s, setS] = useState<RecorderState | null>(null);
  useEffect(() => subscribeRecorder(setS), []);
  return s;
}

/** One-time download of the speech-to-text model. */
function TranscriberSetup() {
  const { data, reload } = useApi<{ installed: boolean; phase: string; progress: number; error: string | null; sizeMB: number }>("/api/transcriber", {
    poll: (d) => (d?.phase === "downloading" ? 1000 : false),
  });
  if (!data || data.installed) return null;
  return (
    <InfoNote tone="primary" className="mb-5" icon={<Emoji name="mic" size={20} />}>
      <div className="font-semibold">One-time setup: speech-to-text ({data.sizeMB} MB)</div>
      <p className="mt-0.5">Transcription runs on this computer with OpenAI&apos;s free Whisper model, so recordings never leave it. It needs a one-time download.</p>
      {data.phase === "downloading" ? (
        <div className="mt-2 max-w-sm">
          <ProgressBar value={data.progress} label="Download progress" />
          <div className="mt-1 text-xs">{Math.round(data.progress * 100)}% downloaded</div>
        </div>
      ) : (
        <Button
          size="sm"
          className="mt-2"
          onClick={async () => {
            await api("/api/transcriber", { method: "POST" });
            reload();
          }}
        >
          {data.phase === "error" ? "Try again" : "Download now"}
        </Button>
      )}
      {data.error && <p className="mt-1 text-xs text-danger">{data.error}</p>}
      <p className="mt-1 text-xs text-muted">You can also just start recording: the download begins automatically.</p>
    </InfoNote>
  );
}

function LevelMeter({ level, active }: { level: number; active: boolean }) {
  return (
    <div className="flex h-10 items-end gap-1" aria-hidden>
      {Array.from({ length: 24 }, (_, i) => {
        const h = active ? Math.max(0.08, Math.min(1, level * (0.55 + 0.45 * Math.sin(i * 1.7 + level * 9)))) : 0.08;
        return <span key={i} className={cn("w-1.5 rounded-full transition-[height] duration-100", active ? "bg-primary" : "bg-surface-3")} style={{ height: `${h * 100}%` }} />;
      })}
    </div>
  );
}

function Transcript({ rec }: { rec: Recording }) {
  const done = rec.segments.filter((s) => s.status === "done" && s.text);
  if (!done.length)
    return <p className="text-sm text-muted">{rec.segments.length ? "The first words appear here about half a minute after you start…" : "Nothing transcribed yet."}</p>;
  return (
    <ol className="space-y-3" data-animate>
      {done.map((s) => (
        <li key={s.idx} className="flex gap-3 text-[15px] leading-relaxed">
          <span className="mt-0.5 w-12 shrink-0 text-right text-xs tabular-nums text-muted">{clock(s.start_s)}</span>
          <span>{s.text}</span>
        </li>
      ))}
    </ol>
  );
}

function RecordInner() {
  const router = useRouter();
  const params = useSearchParams();
  const toast = useToast();
  const recState = useRecorder();
  const { data: courses } = useApi<{ id: string; title: string; code: string | null }[]>("/api/courses");
  const [courseId, setCourseId] = useState(params.get("course") ?? "");
  const [title, setTitle] = useState(defaultTitle);
  const fileRef = useRef<HTMLInputElement>(null);
  const liveId = recState?.recordingId ?? null;
  const viewId = liveId ?? params.get("id");
  const { data: fetched, reload } = useApi<Recording>(viewId ? `/api/recordings/${viewId}` : null, {
    poll: (d) => (d && (d.status === "recording" || d.status === "transcribing") ? 2500 : false),
  });
  // Only show the recording that's selected now (not one left over from before "New recording").
  const rec = viewId && fetched?.id === viewId ? fetched : undefined;
  const { data: list, reload: reloadList } = useApi<ListItem[]>("/api/recordings");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!courseId && courses?.length) setCourseId(courses[0].id);
  }, [courses, courseId]);
  // Celebrate once a transcript is ready.
  const prevStatus = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (prevStatus.current === "transcribing" && rec?.status === "ready") {
      playSound("saved");
      reloadList();
    }
    prevStatus.current = rec?.status;
  }, [rec?.status, reloadList]);

  const busy = recState && recState.phase !== "idle" && recState.phase !== "error";
  const recording = recState?.phase === "recording" || recState?.phase === "paused";

  const begin = async () => {
    if (!courseId) return;
    void api("/api/transcriber", { method: "POST" }).catch(() => {});
    const id = await startRecording(courseId, title);
    if (id) router.replace(`/record?id=${id}`);
  };
  const stop = async () => {
    const id = await stopRecording();
    if (id) {
      router.replace(`/record?id=${id}`);
      reload();
      reloadList();
    }
  };
  const onFile = async (f: File | undefined) => {
    if (!f || !courseId) return;
    void api("/api/transcriber", { method: "POST" }).catch(() => {});
    const id = await importRecording(courseId, f.name.replace(/\.[^.]+$/, "") || title, f);
    if (id) {
      router.replace(`/record?id=${id}`);
      reloadList();
    }
  };
  const save = async () => {
    if (!rec) return;
    setSaving(true);
    try {
      await api(`/api/recordings/${rec.id}/save`, { method: "POST", json: { title: rec.title } });
      burst({ x: 0.5, y: 0.3 }, 0.7);
      playSound("celebrate");
      toast("Added to your course. Topics and notes are being made now.");
      reload();
      reloadList();
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setSaving(false);
    }
  };

  if (courses && !courses.length)
    return (
      <>
        <PageHeader title="Record a lecture" subtitle="Record or import a lecture and LectureLab turns it into notes, topics and flashcards." />
        <Card>
          <EmptyState art="no-courses" title="Add a course first" body="Recordings are saved into a course, next to your slides." action={<ButtonLink href="/courses?new=1">Create a course</ButtonLink>} />
        </Card>
      </>
    );

  const courseTitle = courses?.find((c) => c.id === (rec?.course_id ?? courseId))?.title;
  const pieces = rec?.segments.length ?? 0;
  const piecesDone = rec?.segments.filter((s) => s.status !== "pending").length ?? 0;

  return (
    <div className="animate-rise">
      <PageHeader
        eyebrow="Learn"
        title="Record a lecture"
        subtitle="Transcribed privately on this computer, then turned into topics, notes and flashcards."
        actions={
          rec && !recording ? (
            <Button variant="secondary" onClick={() => router.replace("/record")} icon={<Mic className="size-4" />}>
              New recording
            </Button>
          ) : null
        }
      />
      <TranscriberSetup />

      <div className="grid gap-5 lg:grid-cols-[1fr_320px]">
        <div className="min-w-0 space-y-5">
          {/* Recorder */}
          {(!rec || recording || recState?.phase === "importing") && (
            <Card className="p-6">
              {recording ? (
                <div className="flex flex-col items-center text-center">
                  <Margin state={recState?.phase === "paused" ? "sleepy" : "writing"} size={72} />
                  <div className="mt-3 flex items-center gap-2 text-sm font-medium" role="status" aria-live="polite">
                    <span className={cn("size-2.5 rounded-full", recState?.phase === "paused" ? "bg-warning" : "animate-pulse bg-danger")} aria-hidden />
                    {recState?.phase === "paused" ? "Paused" : "Recording"} · {courseTitle}
                  </div>
                  <div className="font-display mt-2 text-6xl tabular-nums">{clock(recState?.elapsed ?? 0)}</div>
                  <div className="mt-4">
                    <LevelMeter level={recState?.level ?? 0} active={recState?.phase === "recording"} />
                  </div>
                  <div className="mt-6 flex gap-2">
                    {recState?.phase === "paused" ? (
                      <Button variant="secondary" size="lg" onClick={() => resumeRecording()} icon={<Play className="size-4" />}>
                        Resume
                      </Button>
                    ) : (
                      <Button variant="secondary" size="lg" onClick={() => pauseRecording()} icon={<Pause className="size-4" />}>
                        Pause
                      </Button>
                    )}
                    <Button size="lg" onClick={stop} icon={<Square className="size-4" />}>
                      Stop and finish
                    </Button>
                  </div>
                  <p className="mt-4 max-w-md text-xs text-muted">You can switch screens; recording keeps going. Keep this computer awake and the app open until you stop.</p>
                </div>
              ) : recState?.phase === "importing" ? (
                <div className="flex flex-col items-center py-4 text-center">
                  <Margin state="thinking" size={64} />
                  <div className="mt-3 font-medium">Reading your recording…</div>
                  <div className="mt-3 w-full max-w-sm">
                    <ProgressBar value={recState.importProgress} label="Import progress" />
                  </div>
                  <p className="mt-2 text-xs text-muted">{Math.round(recState.importProgress * 100)}% · transcription starts as pieces arrive</p>
                </div>
              ) : (
                <div className="grid gap-5 sm:grid-cols-2">
                  <Field label="Course" htmlFor="rec-course">
                    <Select id="rec-course" value={courseId} onChange={(e) => setCourseId(e.target.value)}>
                      {courses?.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.code ? `${c.code} · ` : ""}
                          {c.title}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label="Name" htmlFor="rec-title">
                    <Input id="rec-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} />
                  </Field>
                  <button
                    onClick={begin}
                    disabled={!courseId || Boolean(busy)}
                    className="group flex flex-col items-center gap-3 rounded-2xl border-2 border-dashed border-primary/40 bg-primary-soft/50 p-6 text-center transition-colors hover:border-primary hover:bg-primary-soft disabled:opacity-50 sm:col-span-1"
                  >
                    <span className="grid size-16 place-items-center rounded-full bg-primary text-on-primary shadow-pop transition-transform group-hover:scale-105">
                      <Mic className="size-7" />
                    </span>
                    <span className="font-semibold">Start recording</span>
                    <span className="text-xs text-muted">Uses this computer&apos;s microphone</span>
                  </button>
                  <button
                    onClick={() => fileRef.current?.click()}
                    disabled={!courseId || Boolean(busy)}
                    className="group flex flex-col items-center gap-3 rounded-2xl border-2 border-dashed border-border p-6 text-center transition-colors hover:border-primary/50 hover:bg-surface-2 disabled:opacity-50"
                  >
                    <span className="grid size-16 place-items-center rounded-full bg-surface-2 text-primary-text transition-transform group-hover:scale-105">
                      <FileAudio className="size-7" />
                    </span>
                    <span className="font-semibold">Import a recording</span>
                    <span className="text-xs text-muted">MP3, M4A, WAV, or a lecture video</span>
                  </button>
                  <input ref={fileRef} type="file" accept="audio/*,video/*,.m4a,.mp3,.wav,.mp4,.mov,.webm,.ogg" className="hidden" onChange={(e) => onFile(e.target.files?.[0] ?? undefined)} />
                </div>
              )}
              {recState?.error && <ErrorNote className="mt-4">{recState.error}</ErrorNote>}
            </Card>
          )}

          {/* Transcript */}
          {viewId && !rec && <Skeleton className="h-48" />}
          {rec && (
            <Card>
              <CardHeader
                title={rec.title}
                subtitle={rec.status === "recording" ? `${courseTitle ?? ""} · live transcript, updated every 30 seconds` : `${courseTitle ?? ""} · ${clock(rec.duration_s)} recorded`}
                action={
                  rec.status === "saved" ? (
                    <Badge tone="success">Added to course</Badge>
                  ) : rec.status === "ready" ? (
                    <Badge tone="primary">Transcript ready</Badge>
                  ) : rec.status === "failed" ? (
                    <Badge tone="danger">Couldn&apos;t transcribe</Badge>
                  ) : rec.status === "recording" ? (
                    <Badge tone="danger">Listening</Badge>
                  ) : (
                    <Badge>Transcribing {piecesDone}/{pieces}</Badge>
                  )
                }
              />
              <div className="space-y-4 p-5 pt-4">
                {(rec.status === "transcribing" || rec.status === "recording") && pieces > 0 && <ProgressBar value={piecesDone / pieces} label="Transcription progress" />}
                {rec.error && <ErrorNote>{rec.error}</ErrorNote>}
                <Transcript rec={rec} />
                {rec.status === "ready" && (
                  <div className="flex flex-wrap items-center gap-3 border-t border-border pt-4">
                    <Button onClick={save} loading={saving} icon={<Emoji name="sparkles" size={16} />}>
                      Add to course
                    </Button>
                    <p className="text-xs text-muted">Becomes a course file: topics, tutor answers that cite the minute, notes and flashcards.</p>
                  </div>
                )}
                {rec.status === "saved" && (
                  <div className="flex flex-wrap gap-2 border-t border-border pt-4">
                    <ButtonLink href={`/courses/${rec.course_id}`}>Open course</ButtonLink>
                    {rec.document_id && (
                      <ButtonLink href={`/documents/${rec.document_id}`} variant="secondary">
                        Open transcript
                      </ButtonLink>
                    )}
                  </div>
                )}
              </div>
            </Card>
          )}
        </div>

        {/* Recent recordings */}
        <aside className="space-y-4">
          <Card>
            <CardHeader title="Your recordings" subtitle="Audio is deleted once it's transcribed" />
            <div className="p-3 pt-2">
              {!list ? (
                <Skeleton className="h-24" />
              ) : !list.length ? (
                <p className="px-2 py-3 text-sm text-muted">Nothing yet. Your first recording will show up here.</p>
              ) : (
                <ul className="space-y-1" data-animate>
                  {list.map((r) => (
                    <li key={r.id} className={cn("group flex items-center gap-2 rounded-xl px-2 py-2 hover:bg-surface-2", r.id === viewId && "bg-surface-2")}>
                      <Link href={`/record?id=${r.id}`} className="min-w-0 flex-1">
                        <div className="truncate text-sm font-medium">{r.title}</div>
                        <div className="truncate text-xs text-muted">
                          {clock(r.duration_s)} · {r.status === "saved" ? "in course" : r.status === "ready" ? "ready to add" : r.status === "failed" ? "failed" : r.status === "recording" ? "recording" : `transcribing ${r.segments_done}/${r.segments}`} · {timeAgo(r.created_at)}
                        </div>
                      </Link>
                      <button
                        onClick={async () => {
                          if (!confirm("Delete this recording? Anything already added to the course stays there.")) return;
                          await api(`/api/recordings/${r.id}`, { method: "DELETE" });
                          if (r.id === viewId) router.replace("/record");
                          reloadList();
                        }}
                        className="rounded-md p-1.5 text-muted opacity-0 hover:bg-surface-3 hover:text-danger focus:opacity-100 group-hover:opacity-100"
                        aria-label={`Delete ${r.title}`}
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </Card>
          <InfoNote className="text-xs">
            <b>Private by design.</b> Speech is turned into text on this computer. Raw audio is deleted as soon as each piece is transcribed; only the text is kept.
          </InfoNote>
        </aside>
      </div>
    </div>
  );
}

export default function RecordPage() {
  return (
    <Suspense>
      <RecordInner />
    </Suspense>
  );
}
