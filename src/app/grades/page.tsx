"use client";

import { useState } from "react";
import { FileText, Plus, Trash2, Wand2 } from "lucide-react";
import { Badge, Button, Card, EmptyState, Input, PageHeader, Select, Skeleton, cn } from "@/components/ui";
import { CourseDot } from "@/components/learning";
import { Modal, useToast } from "@/components/overlay";
import { api, formatDate, useApi } from "@/lib/client";

/**
 * Grades: enter your marks, see where you stand. All numbers are worked out
 * exactly (no AI): current average, how much of the final grade you've
 * secured, and what you need on the rest to reach your target.
 */
interface Item {
  id: string;
  title: string;
  kind: string;
  weight: number | null;
  score: number | null;
  out_of: number | null;
  due_date: string | null;
  feedback: { strengths: string[]; improve: string[]; quotes: string[] } | null;
  document_id: string | null;
}
interface Summary {
  average: number | null;
  secured: number;
  markedWeight: number;
  remaining: number;
  totalWeight: number;
  target: number;
  needed: number | null;
  weightsIncomplete: boolean;
  unweighted: number;
}
interface CourseGrades {
  course: { id: string; title: string; code: string | null; color: string };
  items: Item[];
  summary: Summary;
}

function letter(p: number) {
  return p >= 90 ? "A+" : p >= 85 ? "A" : p >= 80 ? "A−" : p >= 77 ? "B+" : p >= 73 ? "B" : p >= 70 ? "B−" : p >= 67 ? "C+" : p >= 63 ? "C" : p >= 60 ? "C−" : p >= 50 ? "D" : "F";
}

function ItemRow({ it, onChange, courseId }: { it: Item; onChange: () => void; courseId: string }) {
  const toast = useToast();
  const [score, setScore] = useState(it.score?.toString() ?? "");
  const [outOf, setOutOf] = useState(it.out_of?.toString() ?? "100");
  const [returned, setReturned] = useState(false);
  const [show, setShow] = useState(false);
  const save = async () => {
    const s = score.trim() === "" ? null : Number(score);
    const o = Number(outOf) || 100;
    if (s != null && (isNaN(s) || s > o)) return toast("The mark can't be more than the total.", "error");
    await api(`/api/grades/${it.id}`, { method: "PATCH", json: { score: s, out_of: s == null ? null : o } });
    onChange();
  };
  const p = it.score != null && it.out_of ? Math.round((it.score / it.out_of) * 1000) / 10 : null;
  return (
    <li className="px-5 py-3">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 text-sm font-medium">
            {it.title} {it.weight != null ? <Badge>{it.weight}%</Badge> : <Badge tone="warning">no weight</Badge>}
          </div>
          <div className="text-xs text-muted">{it.due_date ? formatDate(it.due_date, { month: "short", day: "numeric", year: "numeric" }) : it.kind}</div>
        </div>
        <div className="flex items-center gap-1.5 text-sm">
          <Input value={score} onChange={(e) => setScore(e.target.value)} onBlur={save} inputMode="decimal" placeholder="mark" className="h-8 !w-20 text-right" aria-label={`Mark for ${it.title}`} />
          <span className="text-muted">/</span>
          <Input value={outOf} onChange={(e) => setOutOf(e.target.value)} onBlur={save} inputMode="decimal" className="h-8 !w-16" aria-label="Out of" />
          <span className={cn("w-14 text-right font-semibold tabular-nums", p == null ? "text-muted" : p >= 70 ? "text-success" : p >= 50 ? "text-warning" : "text-danger")}>{p == null ? "—" : `${p}%`}</span>
        </div>
        <Button size="sm" variant="ghost" onClick={() => setReturned(true)} title="Read the marked paper for feedback" icon={<FileText className="size-3.5" />}>
          {it.feedback ? "Feedback" : "Returned work"}
        </Button>
        <button onClick={async () => (await api(`/api/grades/${it.id}`, { method: "DELETE" }), onChange())} className="rounded p-1 text-muted hover:text-danger" aria-label={`Delete ${it.title}`}>
          <Trash2 className="size-3.5" />
        </button>
      </div>
      {it.feedback && (it.feedback.strengths.length > 0 || it.feedback.improve.length > 0) && (
        <button onClick={() => setShow(!show)} className="mt-1 text-xs text-primary-text hover:underline">
          {show ? "Hide feedback" : `Marker feedback: ${it.feedback.strengths.length} strengths, ${it.feedback.improve.length} to improve`}
        </button>
      )}
      {show && it.feedback && (
        <div className="mt-2 grid gap-3 rounded-xl bg-surface-2 p-3 text-sm sm:grid-cols-2">
          <div>
            <div className="text-xs font-semibold uppercase tracking-wide text-success">What went well</div>
            <ul className="mt-1 list-disc space-y-0.5 pl-4">{it.feedback.strengths.map((s) => <li key={s}>{s}</li>)}</ul>
          </div>
          <div>
            <div className="text-xs font-semibold uppercase tracking-wide text-warning">To improve</div>
            <ul className="mt-1 list-disc space-y-0.5 pl-4">{it.feedback.improve.map((s) => <li key={s}>{s}</li>)}</ul>
          </div>
          {it.feedback.quotes.length > 0 && (
            <div className="text-xs italic text-muted sm:col-span-2">From the marker: {it.feedback.quotes.map((q) => `“${q}”`).join(" · ")}</div>
          )}
        </div>
      )}
      <ReturnedWork open={returned} onClose={() => setReturned(false)} item={it} courseId={courseId} onDone={onChange} />
    </li>
  );
}

function ReturnedWork({ open, onClose, item, courseId, onDone }: { open: boolean; onClose: () => void; item: Item; courseId: string; onDone: () => void }) {
  const toast = useToast();
  const { data } = useApi<{ documents: { id: string; display_name: string; status: string }[] }>(open ? `/api/courses/${courseId}` : null);
  const [doc, setDoc] = useState(item.document_id ?? "");
  const [busy, setBusy] = useState(false);
  const [found, setFound] = useState<{ score: number; out_of: number; quote: string }[] | null>(null);
  async function upload(f: File | undefined) {
    if (!f) return;
    const fd = new FormData();
    fd.append("files", f);
    const r = await (await fetch(`/api/courses/${courseId}/documents`, { method: "POST", body: fd })).json();
    const id = r.results?.[0]?.document?.id;
    if (id) {
      setDoc(id);
      toast("Uploaded. It's being read now; choose it below in a moment.");
    } else toast(r.results?.[0]?.error ?? "Upload failed", "error");
  }
  async function read() {
    setBusy(true);
    try {
      const r = await api<{ marks: { score: number; out_of: number; quote: string }[] }>(`/api/grades/${item.id}/returned`, { method: "POST", json: { documentId: doc } });
      setFound(r.marks);
      onDone();
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal open={open} onClose={onClose} title={`Returned work · ${item.title}`}>
      <p className="text-sm text-muted">Add your marked paper. LectureLab finds the mark written on it and the marker&apos;s comments (quoted from the paper). You confirm the mark before it counts.</p>
      <div className="mt-4 space-y-3">
        <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-dashed border-border px-4 py-4 text-sm hover:border-primary">
          <Plus className="size-4" /> Upload the marked paper (PDF, Word or photo)
          <input type="file" className="hidden" onChange={(e) => upload(e.target.files?.[0])} />
        </label>
        <Select value={doc} onChange={(e) => setDoc(e.target.value)} aria-label="Choose the file">
          <option value="">…or choose a file already in this course</option>
          {data?.documents.map((d) => (
            <option key={d.id} value={d.id} disabled={d.status !== "ready"}>
              {d.display_name}
              {d.status !== "ready" ? " (still reading…)" : ""}
            </option>
          ))}
        </Select>
        <Button onClick={read} disabled={!doc || busy} icon={<Wand2 className="size-4" />}>
          {busy ? "Reading…" : "Read the feedback"}
        </Button>
        {found && (
          <div className="rounded-xl bg-surface-2 p-3 text-sm">
            {found.length ? (
              <>
                <div className="font-semibold">Marks found on the paper:</div>
                <div className="mt-2 flex flex-wrap gap-2">
                  {found.slice(0, 5).map((m) => (
                    <Button
                      key={m.quote}
                      size="sm"
                      variant="secondary"
                      onClick={async () => {
                        await api(`/api/grades/${item.id}`, { method: "PATCH", json: { score: m.score, out_of: m.out_of } });
                        toast(`Mark set to ${m.score}/${m.out_of}`);
                        onDone();
                        onClose();
                      }}
                    >
                      Use {m.score}/{m.out_of} <span className="ml-1 text-xs text-muted">“{m.quote}”</span>
                    </Button>
                  ))}
                </div>
              </>
            ) : (
              <div>No mark was written in a format I could find. Type it in yourself.</div>
            )}
            <p className="mt-2 text-xs text-muted">Feedback, if any, is now shown under this item.</p>
          </div>
        )}
      </div>
    </Modal>
  );
}

function AddItem({ courseId, onDone }: { courseId: string; onDone: () => void }) {
  const [v, setV] = useState({ title: "", weight: "", score: "", out_of: "100" });
  return (
    <form
      className="flex flex-wrap items-end gap-2 border-t border-border px-5 py-3"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!v.title.trim()) return;
        await api("/api/grades", {
          method: "POST",
          json: { courseId, action: "add", item: { title: v.title.trim(), weight: v.weight ? Number(v.weight) : null, score: v.score ? Number(v.score) : null, out_of: v.score ? Number(v.out_of) || 100 : null } },
        });
        setV({ title: "", weight: "", score: "", out_of: "100" });
        onDone();
      }}
    >
      <Input value={v.title} onChange={(e) => setV({ ...v, title: e.target.value })} placeholder="Assessment, e.g. Lab report 2" className="h-8 !w-auto min-w-[200px] flex-1" aria-label="Assessment name" />
      <Input value={v.weight} onChange={(e) => setV({ ...v, weight: e.target.value })} placeholder="weight %" inputMode="decimal" className="h-8 !w-24" aria-label="Weight percent" />
      <Input value={v.score} onChange={(e) => setV({ ...v, score: e.target.value })} placeholder="mark" inputMode="decimal" className="h-8 !w-20" aria-label="Mark" />
      <Button size="sm" variant="secondary" icon={<Plus className="size-3.5" />}>
        Add
      </Button>
    </form>
  );
}

export default function GradesPage() {
  const toast = useToast();
  const { data, reload } = useApi<{ courses: CourseGrades[] }>("/api/grades");
  return (
    <div className="animate-rise">
      <PageHeader eyebrow="Plan" title="Grades" subtitle="Type in your marks and see exactly where you stand. Worked out with plain maths, not AI." />
      {!data ? (
        <Skeleton className="h-64" />
      ) : data.courses.length === 0 ? (
        <Card>
          <EmptyState art="no-grades" title="No courses yet" body="Add a course first; its syllabus weights become your grade sheet." />
        </Card>
      ) : (
        <div className="space-y-6">
          {[...data.courses].sort((a, b) => Number(b.items.length > 0) - Number(a.items.length > 0)).map(({ course, items, summary: s }) => (
            <Card key={course.id} className="overflow-hidden">
              <div className="flex flex-wrap items-center gap-4 border-b border-border px-5 py-4">
                <CourseDot color={course.color} />
                <div className="min-w-0 flex-1">
                  <div className="font-semibold">
                    {course.code ? `${course.code} · ` : ""}
                    {course.title}
                  </div>
                  <div className="text-xs text-muted">
                    {s.markedWeight}% of the grade marked · {s.secured} points of 100 secured
                    {s.weightsIncomplete && items.length > 0 ? ` · weights add up to ${s.totalWeight}%` : ""}
                  </div>
                </div>
                <div className="text-right">
                  <div className="font-display text-3xl tabular-nums">{s.average == null ? "—" : `${s.average}%`}</div>
                  <div className="text-xs text-muted">{s.average == null ? "no marks yet" : `current average · ${letter(s.average)}`}</div>
                </div>
              </div>
              {s.needed != null && s.markedWeight > 0 && (
                <div className={cn("flex flex-wrap items-center gap-2 px-5 py-2.5 text-sm", s.needed > 100 ? "bg-danger/10" : s.needed <= 0 ? "bg-success-soft/60" : "bg-primary-soft/60")}>
                  To finish with
                  <Input
                    defaultValue={s.target}
                    inputMode="decimal"
                    className="h-7 !w-16"
                    aria-label="Target grade"
                    onBlur={async (e) => {
                      const t = Number(e.target.value);
                      if (t >= 0 && t <= 100) {
                        await api("/api/grades", { method: "POST", json: { courseId: course.id, action: "target", target: t } });
                        reload();
                      }
                    }}
                  />
                  % you need{" "}
                  <b>{s.needed <= 0 ? "nothing more: you've already secured it" : s.needed > 100 ? `${s.needed}% on the remaining ${s.remaining}% (not reachable)` : `an average of ${s.needed}% on the remaining ${s.remaining}%`}</b>
                </div>
              )}
              {items.length > 0 ? (
                <ul className="divide-y divide-border">
                  {items.map((it) => (
                    <ItemRow key={it.id} it={it} courseId={course.id} onChange={reload} />
                  ))}
                </ul>
              ) : (
                <div className="flex flex-wrap items-center gap-3 px-5 py-4 text-sm text-muted">
                  No assessments yet.
                  <Button
                    size="sm"
                    onClick={async () => {
                      const r = await api<{ added: number }>("/api/grades", { method: "POST", json: { courseId: course.id, action: "import" } });
                      toast(r.added ? `Added ${r.added} from your confirmed syllabus dates` : "No confirmed dates with a weight yet. Confirm them in the course's Dates tab, or add assessments below.");
                      reload();
                    }}
                  >
                    Fill in from my syllabus
                  </Button>
                </div>
              )}
              <AddItem courseId={course.id} onDone={reload} />
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
