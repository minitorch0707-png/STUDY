"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Upload } from "lucide-react";
import { Modal } from "./overlay";
import { Button, ErrorNote } from "./ui";

interface Plan {
  course: { title: string; code: string | null; action: "create" | "merge" };
  notes: { add: number; skip: number };
  files: { add: number; skip: number; missing: number };
  cards: { add: number; skip: number };
}

/** Import a ZIP made by Export course: shows exactly what will happen first. */
export function ImportCourse({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const post = async (f: File, dryRun: boolean) => {
    const fd = new FormData();
    fd.append("file", f);
    if (dryRun) fd.append("dryRun", "1");
    const res = await fetch("/api/import/course", { method: "POST", body: fd });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error ?? "Import failed");
    return data as { plan: Plan; courseId: string | null; failedFiles?: string[] };
  };
  const pick = async (f: File | undefined) => {
    if (!f) return;
    setFile(f);
    setPlan(null);
    setErr(null);
    setBusy(true);
    try {
      setPlan((await post(f, true)).plan);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const go = async () => {
    if (!file) return;
    setBusy(true);
    try {
      const r = await post(file, false);
      onClose();
      router.push(`/courses/${r.courseId}`);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const n = (x: number, one: string) => `${x} ${one}${x === 1 ? "" : "s"}`;
  return (
    <Modal open={open} onClose={onClose} title="Import a course">
      <p className="text-sm text-muted">Choose a .zip made with Export course, from this computer or another one. You&apos;ll see what will be added before anything changes.</p>
      <label className="mt-4 flex cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-dashed border-border px-4 py-6 text-sm hover:border-primary">
        <Upload className="size-4" /> {file ? file.name : "Choose a course ZIP"}
        <input type="file" accept=".zip,application/zip" className="hidden" onChange={(e) => pick(e.target.files?.[0])} />
      </label>
      {err && <ErrorNote className="mt-3">{err}</ErrorNote>}
      {busy && !plan && <p className="mt-3 text-sm text-muted">Reading the ZIP…</p>}
      {plan && (
        <div className="mt-4 rounded-xl border border-border bg-surface-2 p-4 text-sm">
          <div className="font-semibold">
            {plan.course.action === "create" ? "New course: " : "Adds to your existing course: "}
            {plan.course.code ? `${plan.course.code} · ` : ""}
            {plan.course.title}
          </div>
          <ul className="mt-2 space-y-1">
            <li>+ {n(plan.notes.add, "note")}{plan.notes.skip ? ` (${plan.notes.skip} already here, kept as they are)` : ""}</li>
            <li>+ {n(plan.files.add, "file")} to read again{plan.files.skip ? ` (${plan.files.skip} already here)` : ""}{plan.files.missing ? ` · ${plan.files.missing} not in the ZIP` : ""}</li>
            <li>+ {n(plan.cards.add, "flashcard")}{plan.cards.skip ? ` (${plan.cards.skip} already here)` : ""}</li>
          </ul>
          <Button className="mt-4" onClick={go} disabled={busy}>
            {busy ? "Importing…" : "Import"}
          </Button>
        </div>
      )}
    </Modal>
  );
}
