"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { PenLine, Trash2 } from "lucide-react";
import { Button, Card, EmptyState, PageHeader, Skeleton } from "@/components/ui";
import { api, timeAgo, useApi } from "@/lib/client";

interface Row {
  id: string;
  title: string;
  thumbnail: string | null;
  course_title: string | null;
  updated_at: string;
}

export default function SketchesPage() {
  const router = useRouter();
  const { data, reload } = useApi<Row[]>("/api/sketches");
  const create = async () => {
    const s = await api<{ id: string }>("/api/sketches", { method: "POST", json: { title: "Untitled sketch" } });
    router.push(`/sketches/${s.id}`);
  };
  return (
    <div className="animate-rise">
      <PageHeader
        eyebrow="Learn"
        title="Sketch pad"
        subtitle="Draw it out: diagrams, mind maps, worked problems. Saved on this computer."
        actions={
          <Button onClick={create} icon={<PenLine className="size-4" />}>
            New sketch
          </Button>
        }
      />
      {!data ? (
        <Skeleton className="h-48" />
      ) : !data.length ? (
        <Card>
          <EmptyState art="no-notes" title="No sketches yet" body="Drawing a concept is one of the best ways to remember it. Start with a blank page." action={<Button onClick={create}>Start a sketch</Button>} />
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" data-animate>
          {data.map((s) => (
            <Card key={s.id} className="group overflow-hidden">
              <Link href={`/sketches/${s.id}`} className="block">
                <div
                  className="sketch-thumb grid aspect-[4/3] place-items-center overflow-hidden border-b border-border bg-[#fffdf8] p-3 [&_svg]:h-full [&_svg]:w-full"
                  dangerouslySetInnerHTML={s.thumbnail ? { __html: s.thumbnail } : undefined}
                >
                  {s.thumbnail ? undefined : <span className="text-sm text-muted">Empty</span>}
                </div>
              </Link>
              <div className="flex items-center gap-2 p-3">
                <Link href={`/sketches/${s.id}`} className="min-w-0 flex-1">
                  <div className="truncate text-sm font-semibold">{s.title}</div>
                  <div className="truncate text-xs text-muted">
                    {s.course_title ? `${s.course_title} · ` : ""}
                    {timeAgo(s.updated_at)}
                  </div>
                </Link>
                <button
                  onClick={async () => {
                    if (!confirm(`Delete "${s.title}"?`)) return;
                    await api(`/api/sketches/${s.id}`, { method: "DELETE" });
                    reload();
                  }}
                  className="rounded-md p-1.5 text-muted opacity-0 hover:text-danger focus:opacity-100 group-hover:opacity-100"
                  aria-label={`Delete ${s.title}`}
                >
                  <Trash2 className="size-3.5" />
                </button>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
