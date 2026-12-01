"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowLeft, Check, Loader2 } from "lucide-react";
import { ErrorNote, Input, Select, Skeleton } from "@/components/ui";
import { api, useApi } from "@/lib/client";

// The drawing canvas only runs in the browser.
const SketchEditor = dynamic(() => import("@/components/sketch-editor"), { ssr: false, loading: () => <Skeleton className="h-[60vh]" /> });

export default function SketchPage() {
  const { id } = useParams<{ id: string }>();
  const { data, error } = useApi<{ id: string; title: string; scene: string; course_id: string | null }>(`/api/sketches/${id}`);
  const { data: courses } = useApi<{ id: string; title: string }[]>("/api/courses");
  const [title, setTitle] = useState("");
  const [state, setState] = useState<"idle" | "saving" | "saved">("idle");
  useEffect(() => {
    if (data) setTitle(data.title);
  }, [data]);
  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!data) return <Skeleton className="h-[70vh]" />;
  const patch = async (p: Record<string, unknown>) => {
    setState("saving");
    await api(`/api/sketches/${id}`, { method: "PATCH", json: p }).catch(() => {});
    setState("saved");
  };
  return (
    <div className="animate-rise space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <Link href="/sketches" className="inline-flex items-center gap-1 text-[13px] text-muted hover:text-text">
          <ArrowLeft className="size-3.5" /> Sketch pad
        </Link>
        <Input value={title} onChange={(e) => setTitle(e.target.value)} onBlur={() => title !== data.title && patch({ title })} className="h-9 max-w-xs font-semibold" aria-label="Sketch title" />
        <Select value={data.course_id ?? ""} onChange={(e) => patch({ courseId: e.target.value || null })} className="h-9 max-w-[220px]" aria-label="Course">
          <option value="">No course</option>
          {courses?.map((c) => (
            <option key={c.id} value={c.id}>
              {c.title}
            </option>
          ))}
        </Select>
        <span className="ml-auto inline-flex items-center gap-1 text-xs text-muted" role="status">
          {state === "saving" ? (
            <>
              <Loader2 className="size-3 animate-spin" /> Saving…
            </>
          ) : state === "saved" ? (
            <>
              <Check className="size-3" /> Saved
            </>
          ) : (
            "Saves automatically"
          )}
        </span>
      </div>
      <SketchEditor initial={data.scene} onSave={(scene, thumbnail) => patch({ scene, thumbnail })} />
    </div>
  );
}
