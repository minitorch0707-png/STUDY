"use client";

import { useState } from "react";
import Link from "next/link";
import { BookOpen, Check, MessageSquare, RotateCcw, Trash2, X } from "lucide-react";
import { Badge, Button, ButtonLink, Card, EmptyState, PageHeader, Skeleton, Tabs, cn } from "@/components/ui";
import { CourseDot } from "@/components/learning";
import { Margin } from "@/components/margin";
import { api, useApi } from "@/lib/client";
import { playSound } from "@/lib/sounds";
import { burst } from "@/components/celebrate";

/**
 * Mistake Book: every wrong answer from exams, flashcards and the arcade.
 * Redo first (the answer stays hidden until you ask), then see the right
 * answer, the slide it comes from, or ask the tutor why.
 */
interface Mistake {
  id: string;
  course_id: string;
  topic_id: string | null;
  source: "quiz" | "card" | "arcade";
  prompt: string;
  your_answer: string | null;
  correct_answer: string;
  options: string[] | null;
  explanation: string | null;
  document_id: string | null;
  section_idx: number | null;
  status: "open" | "fixed";
  times_wrong: number;
  redo_count: number;
  course_title: string;
  course_code: string | null;
  course_color: string;
  topic_title: string | null;
  document_name: string | null;
}

const SOURCE_LABEL = { quiz: "Practice exam", card: "Flashcards", arcade: "Arcade" };

function MistakeCard({ m, onChange }: { m: Mistake; onChange: () => void }) {
  const [mode, setMode] = useState<"idle" | "redo" | "result">("idle");
  const [picked, setPicked] = useState<number | null>(null);
  const [right, setRight] = useState<boolean | null>(null);
  const [showAnswer, setShowAnswer] = useState(false);
  const options = m.options;

  async function finish(ok: boolean) {
    setRight(ok);
    setMode("result");
    setShowAnswer(true);
    playSound(ok ? "correct" : "tap");
    if (ok) burst({ x: 0.5, y: 0.4 }, 0.5);
    await api(`/api/mistakes/${m.id}`, { method: "POST", json: { right: ok } });
  }
  const sourceHref = m.document_id ? `/documents/${m.document_id}${m.section_idx != null ? `?s=${m.section_idx}` : ""}` : null;
  const ask = m.topic_id
    ? `/tutor/${m.topic_id}?ask=${encodeURIComponent(`I got this wrong: "${m.prompt}"${m.your_answer ? `. I answered "${m.your_answer}"` : ""}. Using my slides, explain what I mixed up and give me one similar question to try.`)}`
    : null;

  return (
    <Card className={cn("p-5", m.status === "fixed" && mode === "idle" && "opacity-75")}>
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
        <CourseDot color={m.course_color} />
        <span className="font-medium text-text-2">{m.course_code || m.course_title}</span>
        {m.topic_title && <span>· {m.topic_title}</span>}
        <span>· {SOURCE_LABEL[m.source]}</span>
        {m.times_wrong > 1 && <Badge tone="warning">missed {m.times_wrong}×</Badge>}
        {m.status === "fixed" && <Badge tone="success">Fixed</Badge>}
        <button onClick={async () => (await api(`/api/mistakes/${m.id}`, { method: "DELETE" }), onChange())} className="ml-auto rounded p-1 hover:bg-surface-2" aria-label="Remove from Mistake Book">
          <Trash2 className="size-3.5" />
        </button>
      </div>
      <div className="mt-2 text-[15px] font-semibold leading-snug">{m.prompt}</div>

      {mode === "idle" && (
        <>
          {m.your_answer && (
            <div className="mt-2 text-sm">
              <span className="text-muted">You answered: </span>
              <span className="text-danger line-through decoration-danger/50">{m.your_answer}</span>
            </div>
          )}
          <div className="mt-4 flex flex-wrap gap-2">
            <Button size="sm" onClick={() => setMode("redo")} icon={<RotateCcw className="size-3.5" />}>
              Redo it
            </Button>
            {!showAnswer && (
              <Button size="sm" variant="secondary" onClick={() => setShowAnswer(true)}>
                Show the answer
              </Button>
            )}
            {sourceHref && (
              <ButtonLink size="sm" variant="secondary" href={sourceHref} icon={<BookOpen className="size-3.5" />}>
                {m.document_name ? `Open ${m.document_name}${m.section_idx != null ? ` · part ${m.section_idx}` : ""}` : "Open the source"}
              </ButtonLink>
            )}
            {ask && (
              <ButtonLink size="sm" variant="soft" href={ask} icon={<MessageSquare className="size-3.5" />}>
                Ask tutor why
              </ButtonLink>
            )}
          </div>
        </>
      )}

      {mode === "redo" &&
        (options ? (
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {options.map((o, i) => (
              <button
                key={i}
                onClick={() => {
                  setPicked(i);
                  void finish(o === m.correct_answer);
                }}
                className="rounded-xl border border-border bg-surface-2 px-3 py-2.5 text-left text-sm hover:border-primary"
              >
                {o}
              </button>
            ))}
          </div>
        ) : (
          <div className="mt-3 rounded-xl border border-border bg-surface-2 p-4 text-sm">
            <p className="text-muted">Answer it in your head (or out loud), then check.</p>
            {!showAnswer ? (
              <Button size="sm" className="mt-3" onClick={() => setShowAnswer(true)}>
                Check my answer
              </Button>
            ) : (
              <>
                <div className="mt-3 whitespace-pre-line font-medium">{m.correct_answer}</div>
                <div className="mt-3 flex gap-2">
                  <Button size="sm" onClick={() => finish(true)} icon={<Check className="size-3.5" />}>
                    I had it
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => finish(false)} icon={<X className="size-3.5" />}>
                    Not yet
                  </Button>
                </div>
              </>
            )}
          </div>
        ))}

      {mode === "result" && (
        <div className={cn("mt-3 rounded-xl border p-4 text-sm", right ? "border-success/40 bg-success-soft/60" : "border-warning/40 bg-warning-soft/50")}>
          <div className="font-semibold">{right ? "Fixed. It moves to your fixed list." : "Not yet. It stays in your book for another go."}</div>
          {options && picked !== null && !right && <div className="mt-1 text-muted">You picked: {options[picked]}</div>}
        </div>
      )}

      {showAnswer && mode !== "redo" && (
        <div className="mt-3 rounded-xl border border-border bg-surface-2 p-4 text-sm">
          <div className="text-xs font-semibold uppercase tracking-wide text-muted">Right answer</div>
          <div className="mt-1 whitespace-pre-line font-medium">{m.correct_answer}</div>
          {m.explanation && <p className="mt-2 text-text-2">{m.explanation}</p>}
          {mode === "result" && (
            <div className="mt-3 flex flex-wrap gap-2">
              {sourceHref && (
                <ButtonLink size="sm" variant="secondary" href={sourceHref} icon={<BookOpen className="size-3.5" />}>
                  See it in your slides
                </ButtonLink>
              )}
              {ask && (
                <ButtonLink size="sm" variant="soft" href={ask} icon={<MessageSquare className="size-3.5" />}>
                  Ask tutor why
                </ButtonLink>
              )}
              <Button size="sm" variant="ghost" onClick={onChange}>
                Done
              </Button>
            </div>
          )}
        </div>
      )}
    </Card>
  );
}

export default function MistakesPage() {
  const [tab, setTab] = useState<"open" | "fixed">("open");
  const { data, reload } = useApi<{ mistakes: Mistake[]; open: number; fixed: number }>(`/api/mistakes?status=${tab}`);
  return (
    <div className="animate-rise">
      <PageHeader eyebrow="Practice" title="Mistake Book" subtitle="Every question you got wrong, in one place. Redo it, see where the answer comes from, or ask the tutor what you mixed up." />
      <div className="mb-5">
        <Tabs
          value={tab}
          onChange={setTab}
          tabs={[
            { id: "open", label: "To fix", count: data?.open },
            { id: "fixed", label: "Fixed", count: data?.fixed },
          ]}
        />
      </div>
      {!data ? (
        <Skeleton className="h-64" />
      ) : data.mistakes.length === 0 ? (
        <Card>
          <EmptyState
            art="no-cards-due"
            title={tab === "open" ? "Nothing to fix right now" : "No fixed mistakes yet"}
            body={tab === "open" ? "Wrong answers from practice exams, flashcards you mark Again, and arcade misses land here automatically." : "Redo a mistake correctly and it moves here."}
            action={
              tab === "open" ? (
                <Link href="/play" className="text-sm font-medium text-primary-text hover:underline">
                  Play a quick round in the Arcade →
                </Link>
              ) : undefined
            }
          />
        </Card>
      ) : (
        <div className="grid gap-3 lg:grid-cols-2" data-animate>
          {tab === "open" && (
            <Card className="flex items-center gap-4 p-5 lg:col-span-2">
              <Margin state="ready" size={52} />
              <p className="text-sm text-text-2">
                <b>{data.open}</b> to fix. Start with the ones you&apos;ve missed most. One correct redo marks it fixed; miss it again later and it comes back.
              </p>
            </Card>
          )}
          {data.mistakes.map((m) => (
            <MistakeCard key={m.id} m={m} onChange={reload} />
          ))}
        </div>
      )}
    </div>
  );
}
