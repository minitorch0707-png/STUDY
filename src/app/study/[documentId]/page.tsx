"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, BookOpen, Check, ClipboardCheck, Headphones, Layers, Loader2, Sparkles } from "lucide-react";
import { Badge, Button, ButtonLink, Card, ErrorNote, Skeleton, cn } from "@/components/ui";
import { ListenButton } from "@/components/listen";
import { Margin } from "@/components/margin";
import { api, useApi } from "@/lib/client";

/**
 * Study this lecture: one place for a file. Each step has its own ready
 * state, so the text is usable straight away while topics and extras finish.
 *   1. Read it (text)  2. Key takeaways (topics)  3. First check  4. Listen
 */
interface StudyData {
  doc: { id: string; course_id: string; display_name: string; status: string; status_detail: string | null; section_count: number };
  topics: { id: string; title: string; summary: string | null; importance: number; has_lesson: boolean; has_recap: boolean }[];
  cards: number;
  text: string;
}

function Step({ n, title, state, children }: { n: number; title: string; state: "ready" | "working" | "waiting"; children: React.ReactNode }) {
  return (
    <Card className={cn("p-5", state === "waiting" && "opacity-70")}>
      <div className="flex items-center gap-3">
        <span className={cn("grid size-8 place-items-center rounded-xl text-sm font-bold", state === "ready" ? "bg-success text-white" : state === "working" ? "bg-primary-soft text-primary-text" : "bg-surface-2 text-muted")}>
          {state === "ready" ? <Check className="size-4" /> : state === "working" ? <Loader2 className="size-4 animate-spin" /> : n}
        </span>
        <h2 className="text-[15px] font-semibold">{title}</h2>
        <span className="ml-auto text-xs text-muted">{state === "ready" ? "Ready" : state === "working" ? "Getting ready…" : "Waiting"}</span>
      </div>
      <div className="mt-3 text-sm">{children}</div>
    </Card>
  );
}

export default function StudyLecturePage() {
  const { documentId } = useParams<{ documentId: string }>();
  const { data, error, reload } = useApi<StudyData>(`/api/documents/${documentId}/study`, { poll: (d) => (d && ["ready", "failed"].includes(d.doc.status) ? false : 1500) });
  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!data) return <Skeleton className="h-96" />;
  const { doc, topics } = data;
  const textReady = doc.section_count > 0;
  const topicsReady = topics.length > 0;
  const busy = !["ready", "failed"].includes(doc.status);
  const first = [...topics].sort((a, b) => b.importance - a.importance)[0];

  return (
    <div className="animate-rise mx-auto max-w-3xl">
      <Link href={`/courses/${doc.course_id}`} className="inline-flex items-center gap-1 text-[13px] text-muted hover:text-text">
        <ArrowLeft className="size-3.5" /> Back to course
      </Link>
      <div className="mt-2 flex items-center gap-4">
        <Margin state={busy ? "thinking" : "ready"} size={56} />
        <div className="min-w-0">
          <div className="text-xs font-semibold uppercase tracking-widest text-primary-text">Study this lecture</div>
          <h1 className="truncate text-2xl font-semibold tracking-tight">{doc.display_name}</h1>
          {busy && <p className="text-sm text-muted">{doc.status_detail ?? "Processing…"} You can start reading now.</p>}
          {doc.status === "failed" && <p className="text-sm text-danger">{doc.status_detail}</p>}
        </div>
      </div>

      <div className="mt-6 space-y-3">
        <Step n={1} title="Read it" state={textReady ? "ready" : busy ? "working" : "waiting"}>
          {textReady ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-muted">{doc.section_count} parts of text, straight from your file.</span>
              <ButtonLink size="sm" href={`/documents/${doc.id}`} icon={<BookOpen className="size-3.5" />} className="ml-auto">
                Open the text
              </ButtonLink>
            </div>
          ) : (
            <span className="text-muted">{busy ? "Reading the file…" : "No readable text was found in this file."}</span>
          )}
        </Step>

        <Step n={2} title="Key takeaways" state={topicsReady ? "ready" : busy ? "working" : "waiting"}>
          {topicsReady ? (
            <ul className="space-y-2">
              {topics.map((t) => (
                <li key={t.id} className="flex items-start gap-3 rounded-xl bg-surface-2 px-3 py-2.5">
                  <div className="min-w-0 flex-1">
                    <div className="font-medium">
                      {t.title} {t.importance >= 3 && <Badge tone="primary">Emphasised</Badge>}
                    </div>
                    {t.summary && <p className="mt-0.5 text-muted">{t.summary.replace(/\s*\[S\d+(?:\s*,\s*S?\d+)*\]/g, "")}</p>}
                  </div>
                  <ButtonLink size="sm" variant="soft" href={`/tutor/${t.id}`} icon={<Sparkles className="size-3.5" />}>
                    {t.has_lesson ? "Continue" : "Learn"}
                  </ButtonLink>
                </li>
              ))}
            </ul>
          ) : (
            busy ? (
              <span className="text-muted">Finding the main ideas… the text above is already readable.</span>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-muted">No topics were found in this file yet.</span>
                <Button size="sm" variant="secondary" className="ml-auto" onClick={() => api(`/api/documents/${doc.id}/reanalyze`, { method: "POST" }).then(reload)}>
                  Find topics again
                </Button>
              </div>
            )
          )}
        </Step>

        <Step n={3} title="First check" state={topicsReady ? "ready" : "waiting"}>
          {first ? (
            <div className="flex flex-wrap gap-2">
              <span className="w-full text-muted">Test yourself early: wrong answers go to your Mistake Book with the exact slide.</span>
              <ButtonLink size="sm" href={`/exams/new?course=${doc.course_id}&topic=${first.id}`} icon={<ClipboardCheck className="size-3.5" />}>
                5-minute check on “{first.title}”
              </ButtonLink>
              <ButtonLink size="sm" variant="secondary" href={data.cards > 0 ? "/flashcards" : `/flashcards?topic=${first.id}`} icon={<Layers className="size-3.5" />}>
                {data.cards > 0 ? `Review ${data.cards} flashcards` : "Make flashcards"}
              </ButtonLink>
            </div>
          ) : (
            <span className="text-muted">Available once the takeaways are ready.</span>
          )}
        </Step>

        <Step n={4} title="Listen" state={textReady ? "ready" : "waiting"}>
          {textReady ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-muted">Hear the start of the lecture read aloud, or a two-voice recap once you&apos;ve opened a topic&apos;s lesson.</span>
              <ListenButton title={doc.display_name} markdown={data.text} />
              {topics.some((t) => t.has_recap) && (
                <ButtonLink size="sm" variant="secondary" href="/recaps" icon={<Headphones className="size-3.5" />}>
                  Recaps in your library
                </ButtonLink>
              )}
            </div>
          ) : (
            <span className="text-muted">Available once the text is ready.</span>
          )}
        </Step>
      </div>
    </div>
  );
}
