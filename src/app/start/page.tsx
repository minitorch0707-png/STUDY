"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { BookOpen, FileUp, Loader2, RotateCcw } from "lucide-react";
import { Button, Card, ErrorNote, Field, Input, ProgressBar } from "@/components/ui";
import { Margin } from "@/components/margin";
import { api, useApi } from "@/lib/client";

/**
 * Quick start: turn your first lecture into a 5-question quiz.
 * Try the bundled sample lecture, or import your own slides; then the first
 * quiz opens, every question linking back to the slide it came from.
 */
type Phase = { step: "choose" } | { step: "working"; label: string; progress: number; courseId?: string } | { step: "error"; message: string; courseId?: string };
interface Progress { files: number; ready: number; failed: number; failedDetail: string | null; progress: number; detail: string | null; topics: number; done: boolean }

export default function QuickStartPage() {
  const router = useRouter();
  const { data: setup } = useApi<{ ai: { reachable: boolean }; models: { chat: boolean } }>("/api/setup");
  const [phase, setPhase] = useState<Phase>({ step: "choose" });
  const [name, setName] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const input = useRef<HTMLInputElement>(null);
  const aiReady = Boolean(setup?.ai.reachable && setup.models.chat);

  /** Wait for the course's files to be read, then make the 5-question quiz and open it. */
  const finish = async (courseId: string) => {
    for (let i = 0; i < 900; i++) {
      const p = await api<Progress>(`/api/quickstart?course=${courseId}`);
      if (p.done) break;
      if (p.files > 0 && p.failed === p.files) throw Object.assign(new Error(p.failedDetail ?? "LectureLab couldn't read that file."), { courseId });
      setPhase({ step: "working", label: p.detail ?? "Reading your lecture", progress: 0.1 + p.progress * 0.6, courseId });
      await new Promise((r) => setTimeout(r, 1000));
    }
    setPhase({ step: "working", label: "Writing 5 questions from your slides", progress: 0.75, courseId });
    const { id } = await api<{ id: string }>("/api/quizzes", { method: "POST", json: { courseId, title: "Your first quiz", count: 5, difficulty: "easy", types: ["mcq", "true_false"], mode: "practice", immediateFeedback: true } });
    router.push(`/exams/${id}`);
  };

  const run = async (make: () => Promise<string>) => {
    let courseId: string | undefined;
    try {
      setPhase({ step: "working", label: "Getting started", progress: 0.05 });
      courseId = await make();
      await finish(courseId);
    } catch (e) {
      setPhase({ step: "error", message: (e as Error).message, courseId: (e as { courseId?: string }).courseId ?? courseId });
    }
  };

  const sample = () => run(async () => (await api<{ courseId: string }>("/api/quickstart", { method: "POST", json: { mode: "sample" } })).courseId);
  const importSlides = () =>
    run(async () => {
      const course = await api<{ id: string }>("/api/courses", { method: "POST", json: { title: name.trim() || "My first course" } });
      const form = new FormData();
      for (const f of files) form.append("files", f);
      const r = await api<{ results: { ok: boolean; error?: string }[] }>(`/api/courses/${course.id}/documents`, { method: "POST", body: form });
      const bad = r.results.find((x) => !x.ok);
      if (bad && !r.results.some((x) => x.ok)) throw Object.assign(new Error(bad.error ?? "That file couldn't be added."), { courseId: course.id });
      return course.id;
    });

  return (
    <div className="mx-auto max-w-2xl animate-rise py-6">
      <div className="mb-8 text-center">
        <Margin state={phase.step === "working" ? "thinking" : phase.step === "error" ? "interrupted" : "ready"} size={84} className="mx-auto" />
        <h1 className="mx-auto mt-4 text-[34px] leading-tight sm:text-[40px]">Turn your first lecture into a 5-question quiz</h1>
        <p className="mx-auto mt-2 max-w-lg text-[15px] text-muted">Every question links back to the slide it came from. It all runs on this computer, so once setup is done it works without the internet.</p>
      </div>

      {setup && !aiReady && (
        <ErrorNote className="mb-5">
          The AI tutor isn&apos;t set up yet, so LectureLab can&apos;t write questions. <Link href="/setup" className="font-semibold underline">Finish setup</Link> first (a one-time download).
        </ErrorNote>
      )}

      {phase.step === "choose" && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Card className="flex flex-col p-6">
            <BookOpen className="size-6 text-primary-text" aria-hidden />
            <h2 className="mt-3 text-[19px]">Try a sample lecture</h2>
            <p className="mt-1 flex-1 text-sm text-muted">Ten slides on photosynthesis, built in. See how it works in about a minute.</p>
            <Button className="mt-5" onClick={sample} disabled={!aiReady}>
              Try the sample
            </Button>
          </Card>
          <Card className="flex flex-col p-6">
            <FileUp className="size-6 text-primary-text" aria-hidden />
            <h2 className="mt-3 text-[19px]">Import my slides</h2>
            <p className="mt-1 text-sm text-muted">PowerPoint, PDF, Word, notes or photos of the board.</p>
            <div className="mt-4 space-y-3">
              <Field label="Course name" htmlFor="qs-name">
                <Input id="qs-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Biology 101" />
              </Field>
              <input ref={input} type="file" multiple className="sr-only" aria-label="Lecture files" onChange={(e) => setFiles([...(e.target.files ?? [])])} />
              <Button variant="secondary" className="w-full" onClick={() => input.current?.click()}>
                {files.length ? `${files.length} file${files.length === 1 ? "" : "s"} chosen` : "Choose files"}
              </Button>
            </div>
            <Button className="mt-4" onClick={importSlides} disabled={!aiReady || !files.length}>
              Make my quiz
            </Button>
          </Card>
        </div>
      )}

      {phase.step === "working" && (
        <Card className="p-6" aria-live="polite">
          <div className="flex items-center gap-3">
            <Loader2 className="size-5 animate-spin text-primary-text" aria-hidden />
            <div className="font-medium">{phase.label}</div>
          </div>
          <ProgressBar value={phase.progress} className="mt-4" label="Quick start progress" />
          <p className="mt-3 text-xs text-muted">Your local AI is reading the slides and writing questions. You can leave this page; it keeps going.</p>
        </Card>
      )}

      {phase.step === "error" && (
        <Card className="space-y-4 p-6">
          <ErrorNote>{phase.message}</ErrorNote>
          <div className="flex flex-wrap gap-2">
            <Button icon={<RotateCcw className="size-4" />} onClick={() => (phase.courseId ? run(async () => phase.courseId!) : setPhase({ step: "choose" }))}>
              Try again
            </Button>
            <Button variant="secondary" onClick={() => setPhase({ step: "choose" })}>
              Choose something else
            </Button>
            {phase.courseId && (
              <Link href={`/courses/${phase.courseId}`} className="inline-flex h-10 items-center px-3 text-sm font-medium text-primary-text hover:underline">
                Open the course
              </Link>
            )}
          </div>
        </Card>
      )}

      <p className="mt-8 text-center text-xs text-muted">
        <Link href="/" className="underline underline-offset-2 hover:text-text">
          Skip, take me to Home
        </Link>
      </p>
    </div>
  );
}
