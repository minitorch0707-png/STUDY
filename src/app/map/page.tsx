"use client";

import dynamic from "next/dynamic";
import { Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ButtonLink, Card, EmptyState, PageHeader, Skeleton } from "@/components/ui";
import { useApi } from "@/lib/client";
import type { MapLink, MapNode } from "@/components/knowledge-map";

// The graph draws on a canvas in the browser only.
const KnowledgeMap = dynamic(() => import("@/components/knowledge-map"), { ssr: false, loading: () => <Skeleton className="h-[70vh] rounded-3xl" /> });

function MapInner() {
  const router = useRouter();
  const params = useSearchParams();
  const courseId = params.get("course") ?? "";
  const { data: courses } = useApi<{ id: string; title: string }[]>("/api/courses");
  const { data } = useApi<{ nodes: MapNode[]; links: MapLink[] }>(`/api/graph${courseId ? `?course=${courseId}` : ""}`);
  const topics = data?.nodes.filter((n) => n.type === "topic").length ?? 0;
  const crossCourse = data?.links.filter((l) => l.crossCourse).length ?? 0;
  return (
    <div className="animate-rise">
      <PageHeader
        eyebrow="Workspace"
        title="Knowledge map"
        subtitle={data ? `${data.nodes.length} things in your vault · ${topics} topics · ${crossCourse} cross-course links. Violet lines connect related topics in different courses.` : "Everything you're learning, and how it connects."}
      />
      {courses && !courses.length ? (
        <Card>
          <EmptyState art="no-courses" title="Your map starts with a course" body="Add a course and upload some slides. Topics, files, notes and flashcards appear here and link up automatically." action={<ButtonLink href="/courses?new=1">Create a course</ButtonLink>} />
        </Card>
      ) : !data || !courses ? (
        <Skeleton className="h-[70vh] rounded-3xl" />
      ) : (
        <KnowledgeMap data={data} courses={courses} courseId={courseId} onCourse={(id) => router.replace(id ? `/map?course=${id}` : "/map")} />
      )}
    </div>
  );
}

export default function MapPage() {
  return (
    <Suspense>
      <MapInner />
    </Suspense>
  );
}
