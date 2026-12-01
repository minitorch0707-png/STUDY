"use client";

import { useState } from "react";
import { Download, FileText, Headphones, Loader2, Play, RefreshCw } from "lucide-react";
import { Badge, Button, Card, EmptyState, PageHeader, Skeleton } from "@/components/ui";
import { CourseDot } from "@/components/learning";
import { useToast } from "@/components/overlay";
import { api, useApi } from "@/lib/client";
import { play } from "@/lib/listen";

/**
 * Recap Library: every saved audio recap, by course. Play one, play a whole
 * course as a series (each topic is a chapter), or download the audio and the
 * transcript. Everything is made and played on this computer.
 */
interface Recap {
  id: string;
  topic_id: string;
  title: string;
  lines: { host: "A" | "B"; text: string }[];
  minutes: number;
  stale: boolean;
  course_id: string;
  course_title: string;
  course_code: string | null;
  course_color: string;
}
const VOICE = { A: "af_heart", B: "am_michael" } as const;
const toLines = (r: Recap) => r.lines.map((l) => ({ text: l.text, voice: VOICE[l.host] }));

export default function RecapsPage() {
  const toast = useToast();
  const { data, reload } = useApi<{ recaps: Recap[]; ready: { topic_id: string; title: string; course_id: string }[] }>("/api/recaps");
  const [busy, setBusy] = useState<string | null>(null);
  const make = async (topicId: string, fresh = false) => {
    setBusy(topicId);
    try {
      await api(`/api/topics/${topicId}/recap${fresh ? "?fresh=1" : ""}`, { method: "POST" });
      toast(fresh ? "Recap rebuilt" : "Recap added to your library");
      reload();
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(null);
    }
  };
  const courses = new Map<string, Recap[]>();
  for (const r of data?.recaps ?? []) courses.set(r.course_id, [...(courses.get(r.course_id) ?? []), r]);

  return (
    <div className="animate-rise">
      <PageHeader eyebrow="Learn" title="Recap Library" subtitle="Short two-voice audio recaps of your topics, made from your own lessons. Play them anywhere in the app, even offline." />
      {!data ? (
        <Skeleton className="h-64" />
      ) : (
        <div className="space-y-6">
          {data.recaps.length === 0 && (
            <Card>
              <EmptyState art="no-topics" title="No recaps yet" body="Open a topic's lesson in the Tutor, then choose Audio recap. Recaps you make are saved here." />
            </Card>
          )}
          {[...courses.entries()].map(([cid, list]) => {
            const total = list.reduce((a, r) => a + r.minutes, 0);
            return (
              <section key={cid}>
                <div className="mb-2 flex flex-wrap items-center gap-3">
                  <CourseDot color={list[0].course_color} />
                  <h2 className="text-[15px] font-semibold">
                    {list[0].course_code ? `${list[0].course_code} · ` : ""}
                    {list[0].course_title}
                  </h2>
                  <span className="text-sm text-muted">
                    {list.length} chapter{list.length === 1 ? "" : "s"} · about {total} min
                  </span>
                  <Button
                    size="sm"
                    variant="soft"
                    className="ml-auto"
                    icon={<Headphones className="size-3.5" />}
                    onClick={() =>
                      play(
                        `${list[0].course_code || list[0].course_title} · recap series`,
                        list.flatMap((r, i) => [{ text: `Chapter ${i + 1}: ${r.title}.`, voice: VOICE.A }, ...toLines(r)]),
                      )
                    }
                  >
                    Play the whole course
                  </Button>
                </div>
                <Card className="divide-y divide-border">
                  {list.map((r, i) => (
                    <div key={r.id} className="flex flex-wrap items-center gap-3 px-5 py-3.5">
                      <span className="grid size-7 place-items-center rounded-lg bg-surface-2 text-xs font-bold text-muted">{i + 1}</span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 text-sm font-medium">
                          {r.title}
                          {r.stale && <Badge tone="warning">Lesson changed</Badge>}
                        </div>
                        <div className="text-xs text-muted">
                          about {r.minutes} min · {r.lines.length} lines
                        </div>
                      </div>
                      <Button size="sm" onClick={() => play(`Audio recap · ${r.title}`, toLines(r))} icon={<Play className="size-3.5" />}>
                        Play
                      </Button>
                      {r.stale && (
                        <Button size="sm" variant="secondary" disabled={busy === r.topic_id} onClick={() => make(r.topic_id, true)} icon={busy === r.topic_id ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />}>
                          Rebuild
                        </Button>
                      )}
                      <a href={`/api/recaps/${r.topic_id}/download?format=wav`} download className="rounded-lg p-2 text-muted hover:bg-surface-2 hover:text-text" title="Download audio (.wav)" aria-label={`Download audio for ${r.title}`}>
                        <Download className="size-4" />
                      </a>
                      <a href={`/api/recaps/${r.topic_id}/download?format=txt`} download className="rounded-lg p-2 text-muted hover:bg-surface-2 hover:text-text" title="Download transcript (.txt)" aria-label={`Download transcript for ${r.title}`}>
                        <FileText className="size-4" />
                      </a>
                    </div>
                  ))}
                </Card>
              </section>
            );
          })}
          {data.ready.length > 0 && (
            <section>
              <h2 className="mb-2 text-[15px] font-semibold">Ready to make</h2>
              <p className="mb-2 text-sm text-muted">These topics have a finished lesson. A recap takes about a minute to write.</p>
              <Card className="divide-y divide-border">
                {data.ready.map((t) => (
                  <div key={t.topic_id} className="flex items-center gap-3 px-5 py-3">
                    <span className="flex-1 text-sm">{t.title}</span>
                    <Button size="sm" variant="secondary" disabled={busy !== null} onClick={() => make(t.topic_id)} icon={busy === t.topic_id ? <Loader2 className="size-3.5 animate-spin" /> : <Headphones className="size-3.5" />}>
                      Make recap
                    </Button>
                  </div>
                ))}
              </Card>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
