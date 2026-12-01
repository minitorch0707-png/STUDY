"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import ForceGraph2D, { type ForceGraphMethods as FG2D } from "react-force-graph-2d";
import dynamic from "next/dynamic";
import { FileText, MessageSquare, Minus, Plus, RotateCcw, Scale, Search, X } from "lucide-react";
import { Button, Input, Select, cn } from "./ui";
import { useApi } from "@/lib/client";

/**
 * Knowledge map: the student's "vault" as a living graph (react-force-graph,
 * MIT). Hover lights up a node's neighbours, click opens details, related
 * topics are joined by flowing particles. 3D mode is loaded only when asked.
 */
const ForceGraph3D = dynamic(() => import("./graph-3d"), { ssr: false });

type NodeType = "course" | "topic" | "document" | "recording" | "note" | "deck";
export interface MapNode {
  id: string;
  type: NodeType;
  label: string;
  courseId: string | null;
  href: string;
  size: number;
  status?: string;
  detail?: string;
  x?: number;
  y?: number;
  z?: number;
}
export interface MapLink {
  source: string | MapNode;
  target: string | MapNode;
  kind: "contains" | "uses" | "about" | "related";
  strength?: number;
  crossCourse?: boolean;
}

const STATUS_COLOR: Record<string, string> = { strong: "#4ADE80", developing: "#FBBF24", weak: "#F87171", insufficient: "#ADC1FF", not_started: "#7C93D9" };
const TYPE_COLOR: Record<NodeType, string> = { course: "#ADC1FF", topic: "#7C93D9", document: "#94A3B8", recording: "#F472B6", note: "#FDE68A", deck: "#C4B5FD" };
const TYPE_LABEL: Record<NodeType, string> = { course: "Course", topic: "Topic", document: "File", recording: "Lecture recording", note: "Note", deck: "Flashcards" };
const colorOf = (n: MapNode) => (n.type === "topic" ? STATUS_COLOR[n.status ?? "not_started"] : TYPE_COLOR[n.type]);
const idOf = (x: string | MapNode) => (typeof x === "string" ? x : x.id);

function useSize(ref: React.RefObject<HTMLDivElement | null>) {
  const [size, setSize] = useState({ w: 800, h: 600 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return size;
}

export default function KnowledgeMap({ data, courses, courseId, onCourse }: { data: { nodes: MapNode[]; links: MapLink[] }; courses: { id: string; title: string }[]; courseId: string; onCourse: (id: string) => void }) {
  const router = useRouter();
  const wrap = useRef<HTMLDivElement>(null);
  const { w, h } = useSize(wrap);
  const fg = useRef<FG2D<MapNode, MapLink> | undefined>(undefined);
  // 3D is the default ("fly through your vault"); 2D when WebGL or motion isn't available.
  const [threeD, setThreeD] = useState(false);
  useEffect(() => {
    const gl = (() => {
      try {
        return Boolean(document.createElement("canvas").getContext("webgl2"));
      } catch {
        return false;
      }
    })();
    let saved: string | null = null;
    try {
      saved = localStorage.getItem("ll-map-mode");
    } catch {}
    setThreeD(gl && (saved ? saved === "3d" : !window.matchMedia("(prefers-reduced-motion: reduce)").matches));
  }, []);
  const setMode = (three: boolean) => {
    setThreeD(three);
    try {
      localStorage.setItem("ll-map-mode", three ? "3d" : "2d");
    } catch {}
  };
  const [filter, setFilter] = useState<"all" | "across" | "connected" | "isolated">("all");
  const big = data.nodes.length > 150;
  const [showFiles, setShowFiles] = useState(!big);
  const [hover, setHover] = useState<MapNode | null>(null);
  const [selected, setSelected] = useState<MapNode | null>(null);
  const [query, setQuery] = useState("");
  const [reduce, setReduce] = useState(false);
  useEffect(() => setReduce(window.matchMedia("(prefers-reduced-motion: reduce)").matches), []);

  // Copy so the graph library can add positions without touching React state.
  // Filters: Across courses (topics joined to another course), Connected (any
  // topic-to-topic link), Isolated (none). Courses stay visible as anchors.
  const graph = useMemo(() => {
    const topicLinks = data.links.filter((l) => l.kind === "related" && (filter !== "across" || l.crossCourse));
    const linked = new Set(topicLinks.flatMap((l) => [idOf(l.source), idOf(l.target)]));
    const keep = (n: MapNode) =>
      (showFiles || n.type === "course" || n.type === "topic") &&
      (filter === "all" || n.type === "course" || (n.type === "topic" && (filter === "isolated" ? !linked.has(n.id) : linked.has(n.id))));
    const nodes = data.nodes.filter(keep);
    const ids = new Set(nodes.map((n) => n.id));
    const links = data.links.filter((l) => ids.has(idOf(l.source)) && ids.has(idOf(l.target)) && (filter !== "across" || l.kind !== "related" || l.crossCourse));
    return { nodes: nodes.map((n) => ({ ...n })), links: links.map((l) => ({ ...l, source: idOf(l.source), target: idOf(l.target) })) };
  }, [data, filter, showFiles]);
  const topicCount = graph.nodes.filter((n) => n.type === "topic").length;
  const indexing = !data.links.some((l) => l.kind === "related") && data.nodes.some((n) => n.type === "topic");
  const neighbours = useMemo(() => {
    const m = new Map<string, Set<string>>();
    for (const l of graph.links) {
      const a = idOf(l.source);
      const b = idOf(l.target);
      if (!m.has(a)) m.set(a, new Set());
      if (!m.has(b)) m.set(b, new Set());
      m.get(a)!.add(b);
      m.get(b)!.add(a);
    }
    return m;
  }, [graph]);
  const focus = hover ?? selected;
  const lit = useCallback((id: string) => !focus || id === focus.id || neighbours.get(focus.id)?.has(id), [focus, neighbours]);
  const matches = useMemo(() => (query.trim() ? new Set(graph.nodes.filter((n) => n.label.toLowerCase().includes(query.toLowerCase())).map((n) => n.id)) : null), [query, graph]);

  useEffect(() => {
    if (threeD) return;
    const t = setTimeout(() => fg.current?.zoomToFit(600, 60), 900);
    return () => clearTimeout(t);
  }, [graph, threeD]);

  function zoomBy(f: number) {
    const g = fg.current;
    if (g) g.zoom(g.zoom() * f, 250);
  }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (threeD || (e.target as HTMLElement)?.tagName === "INPUT") return;
      if (e.key === "+" || e.key === "=") zoomBy(1.4);
      if (e.key === "-") zoomBy(1 / 1.4);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [threeD]);

  const goTo = (n: MapNode) => {
    setSelected(n);
    if (!threeD && n.x !== undefined && n.y !== undefined) {
      fg.current?.centerAt(n.x, n.y, 600);
      fg.current?.zoom(3, 600);
    }
  };

  const drawNode = useCallback(
    (node: MapNode, ctx: CanvasRenderingContext2D, scale: number) => {
      const r = Math.sqrt(node.size) * 2.2;
      const on = lit(node.id) && (!matches || matches.has(node.id));
      const col = colorOf(node);
      ctx.globalAlpha = on ? 1 : 0.12;
      ctx.shadowColor = col;
      ctx.shadowBlur = (node.type === "course" ? 18 : focus?.id === node.id ? 16 : 6) * (graph.nodes.length > 150 ? 0.5 : 1);
      ctx.beginPath();
      ctx.arc(node.x!, node.y!, r, 0, Math.PI * 2);
      ctx.fillStyle = col;
      ctx.fill();
      ctx.shadowBlur = 0;
      if (node.type === "course") {
        ctx.lineWidth = 2 / scale;
        ctx.strokeStyle = "rgba(255,255,255,.85)";
        ctx.beginPath();
        ctx.arc(node.x!, node.y!, r + 4, 0, Math.PI * 2);
        ctx.stroke();
      }
      const showLabel = node.type === "course" || (node.type === "topic" && scale > 1.7) || scale > 3.4 || focus?.id === node.id || (matches?.has(node.id) ?? false);
      if (showLabel && on) {
        const fs = Math.max(10, (node.type === "course" ? 15 : 12)) / scale;
        ctx.font = `${node.type === "course" ? 700 : 500} ${fs}px "Avenir Next", system-ui, sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "top";
        ctx.fillStyle = "rgba(245,246,250,.92)";
        const text = node.label.length > 34 ? node.label.slice(0, 32) + "…" : node.label;
        ctx.fillText(text, node.x!, node.y! + r + 3 / scale);
      }
      ctx.globalAlpha = 1;
    },
    [lit, matches, focus],
  );

  const common = {
    graphData: graph,
    width: w,
    height: h,
    backgroundColor: "rgba(0,0,0,0)",
    nodeId: "id",
    nodeLabel: (n: MapNode) => `${n.label} · ${TYPE_LABEL[n.type]}`,
    linkColor: (l: MapLink) => (focus && !(idOf(l.source) === focus.id || idOf(l.target) === focus.id) ? "rgba(173,193,255,0.05)" : l.crossCourse ? "#c4a7ff" : l.kind === "related" ? "rgba(173,193,255,0.55)" : "rgba(173,193,255,0.2)"),
    linkWidth: (l: MapLink) => (l.crossCourse ? 2.3 : l.kind === "related" ? 1.6 : 0.8),
    linkDirectionalParticles: (l: MapLink) => (reduce ? 0 : l.crossCourse ? 2 : 0),
    linkDirectionalParticleSpeed: 0.005,
    linkDirectionalParticleWidth: 2.4,
    linkDirectionalParticleColor: () => "#ADC1FF",
    onNodeHover: (n: MapNode | null) => setHover(n),
    onNodeClick: (n: MapNode) => goTo(n),
    onBackgroundClick: () => setSelected(null),
    cooldownTicks: reduce ? 60 : 200,
  };

  return (
    <div className="knowledge-map relative overflow-hidden rounded-3xl border border-white/10 shadow-pop">
      {/* Toolbar */}
      <div className="absolute inset-x-3 top-3 z-10 flex flex-wrap items-center gap-2">
        <Select value={courseId} onChange={(e) => onCourse(e.target.value)} className="!h-9 !w-auto max-w-[220px] !border-white/15 !bg-[#131c33]/80 !text-[#f5f6fa] backdrop-blur" aria-label="Course">
          <option value="">Everything</option>
          {courses.map((c) => (
            <option key={c.id} value={c.id}>
              {c.title}
            </option>
          ))}
        </Select>
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-[#a9b1c6]" aria-hidden />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                const n = graph.nodes.find((x) => matches?.has(x.id));
                if (n) goTo(n);
              }
            }}
            placeholder="Find in your map…"
            className="!h-9 !w-56 !border-white/15 !bg-[#131c33]/80 !pl-8 !text-[#f5f6fa] placeholder:!text-[#a9b1c6] backdrop-blur"
            aria-label="Find in your map"
          />
        </div>
        <div className="map-chips flex flex-wrap gap-1.5" role="group" aria-label="Show">
          {(
            [
              ["all", "All"],
              ["across", "Across courses"],
              ["connected", "Connected"],
              ["isolated", "Isolated"],
            ] as const
          ).map(([id, label]) => (
            <button key={id} onClick={() => setFilter(id)} aria-pressed={filter === id} className={cn("map-chip h-9 rounded-full border px-3.5 text-sm", filter === id && "map-chip--on")}>
              {label}
            </button>
          ))}
        </div>
        <button onClick={() => setShowFiles((v) => !v)} aria-pressed={showFiles} className={cn("map-chip h-9 rounded-full border px-3.5 text-sm", showFiles && "map-chip--on")}>
          Files &amp; notes
        </button>
        <div className="ml-auto flex rounded-full border border-white/15 bg-[#131c33]/80 p-0.5 backdrop-blur" role="group" aria-label="View">
          {[false, true].map((three) => (
            <button key={String(three)} onClick={() => setMode(three)} aria-pressed={threeD === three} className={cn("h-8 rounded-full px-3.5 text-sm text-[#d3d8e6]", threeD === three && "map-chip--on !text-white")}>
              {three ? "3D" : "2D"}
            </button>
          ))}
        </div>
      </div>
      <div className="pointer-events-none absolute left-3 top-[3.75rem] z-10 rounded-lg bg-[#131c33]/70 px-2.5 py-1 text-xs text-[#d3d8e6] backdrop-blur">
        {indexing ? "Connections still indexing" : `${topicCount} topic${topicCount === 1 ? "" : "s"} · ${filter === "all" ? "everything" : filter === "across" ? "linked across courses" : filter === "connected" ? "with a link" : "with no links yet"}`}
        {courseId ? " · this course" : ""}
        {threeD ? " · drag to orbit, scroll to zoom" : " · drag to pan, scroll to zoom"}
      </div>
      {!threeD && (
        <div className="absolute bottom-14 left-3 z-10 flex gap-1.5">
          <button onClick={() => zoomBy(1.4)} aria-label="Zoom in" className="map-chip grid size-9 place-items-center rounded-xl border">
            <Plus className="size-4" />
          </button>
          <button onClick={() => zoomBy(1 / 1.4)} aria-label="Zoom out" className="map-chip grid size-9 place-items-center rounded-xl border">
            <Minus className="size-4" />
          </button>
          <button onClick={() => fg.current?.zoomToFit(600, 60)} className="map-chip flex h-9 items-center gap-1.5 rounded-xl border px-3 text-sm">
            <RotateCcw className="size-3.5" /> Reset
          </button>
        </div>
      )}

      <div ref={wrap} className="h-[calc(100vh-14rem)] min-h-[480px] w-full">
        {threeD ? (
          <ForceGraph3D
            {...(common as object)}
            colorOf={colorOf as never}
            onSelect={(n: object) => setSelected(n as MapNode)}
            focusId={selected?.id ?? null}
            reduceMotion={reduce}
            width={w}
            height={h}
          />
        ) : (
          <ForceGraph2D
            ref={fg as never}
            {...(common as object)}
            nodeCanvasObject={drawNode as never}
            nodePointerAreaPaint={(n: object, color: string, ctx: CanvasRenderingContext2D) => {
              const node = n as MapNode;
              ctx.fillStyle = color;
              ctx.beginPath();
              ctx.arc(node.x!, node.y!, Math.sqrt(node.size) * 2.2 + 3, 0, Math.PI * 2);
              ctx.fill();
            }}
            linkLineDash={(l: object) => ((l as MapLink).kind === "related" ? [3, 2] : null)}
            d3VelocityDecay={0.3}
          />
        )}
      </div>

      {/* Legend */}
      <div className="pointer-events-none absolute bottom-3 left-3 z-10 flex flex-wrap gap-x-3 gap-y-1 rounded-xl bg-[#131c33]/70 px-3 py-2 text-[11px] text-[#d3d8e6] backdrop-blur">
        {(
          [
            ["Strong", STATUS_COLOR.strong],
            ["Getting there", STATUS_COLOR.developing],
            ["Needs work", STATUS_COLOR.weak],
            ["Not started", STATUS_COLOR.not_started],
            ["File", TYPE_COLOR.document],
            ["Recording", TYPE_COLOR.recording],
            ["Note", TYPE_COLOR.note],
            ["Flashcards", TYPE_COLOR.deck],
          ] as const
        ).map(([l, c]) => (
          <span key={l} className="inline-flex items-center gap-1.5">
            <span className="size-2 rounded-full" style={{ background: c, boxShadow: `0 0 6px ${c}` }} />
            {l}
          </span>
        ))}
        <span className="inline-flex items-center gap-1.5">
          <span className="h-px w-4 border-t border-dashed border-[#adc1ff]" /> Related ideas
        </span>
      </div>

      {/* Details */}
      {selected && (
        <div className="map-panel absolute bottom-3 right-3 top-16 z-10 flex w-80 animate-rise flex-col rounded-2xl border border-[#adc1ff]/25 bg-[#0b1226]/75 p-4 text-[#f5f6fa] shadow-[0_0_40px_rgba(36,70,216,.35)] backdrop-blur-xl">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[11px] font-semibold uppercase tracking-wide" style={{ color: colorOf(selected) }}>
                {TYPE_LABEL[selected.type]}
              </div>
              <div className="mt-0.5 font-semibold leading-snug">{selected.label}</div>
            </div>
            <button onClick={() => setSelected(null)} className="rounded-md p-1 text-[#a9b1c6] hover:text-white" aria-label="Close details">
              <X className="size-4" />
            </button>
          </div>
          {selected.detail && <p className="mt-2 line-clamp-3 text-xs text-[#d3d8e6]">{selected.detail}</p>}
          {selected.type === "topic" ? (
            <TopicActions topic={selected} related={[...(neighbours.get(selected.id) ?? [])].map((id) => graph.nodes.find((x) => x.id === id)!).filter((x) => x && x.type === "topic")} />
          ) : (
            <Button size="sm" className="mt-3 w-full" onClick={() => router.push(selected.href)}>
              {selected.type === "deck" ? "Open flashcards" : selected.type === "course" ? "Open course" : "Open"}
            </Button>
          )}
          {/* What's connected: files, notes, decks, related topics; click to fly there or open */}
          <div className="mt-3 max-h-[40vh] space-y-3 overflow-y-auto pr-1">
            {(["topic", "document", "recording", "note", "deck", "course"] as NodeType[]).map((t) => {
              const items = [...(neighbours.get(selected.id) ?? [])].map((id) => graph.nodes.find((x) => x.id === id)!).filter((x) => x && x.type === t);
              if (!items.length) return null;
              return (
                <div key={t}>
                  <div className="mb-1 text-[10.5px] font-semibold uppercase tracking-wider text-[#a9b1c6]">
                    {t === "topic" ? (selected.type === "topic" ? "Related topics" : "Topics") : t === "document" ? "Files" : t === "recording" ? "Recordings" : t === "note" ? "Notes" : t === "deck" ? "Flashcards" : "Course"}
                  </div>
                  <ul className="space-y-0.5">
                    {items.map((x) => (
                      <li key={x.id} className="flex items-center gap-1">
                        <button onClick={() => goTo(x)} className="flex min-w-0 flex-1 items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[13px] hover:bg-white/10">
                          <span className="size-2 shrink-0 rounded-full" style={{ background: colorOf(x), boxShadow: `0 0 8px ${colorOf(x)}` }} />
                          <span className="truncate">{x.label}</span>
                        </button>
                        <button onClick={() => router.push(x.href)} className="shrink-0 rounded-md px-2 py-1 text-[11px] text-[#adc1ff] hover:bg-white/10" aria-label={`Open ${x.label}`}>
                          Open
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

interface Source {
  where: string;
  document: string;
  title: string | null;
  excerpt: string;
  href: string;
}
const topicIdOf = (n: MapNode) => n.id.replace(/^t:/, "");

/**
 * A topic's evidence: the exact slides/pages it came from, Ask Tutor (scoped
 * to this topic) and Compare sources with a connected topic. A map link is an
 * invitation to look at both sources, never proof on its own.
 */
function TopicActions({ topic, related }: { topic: MapNode; related: MapNode[] }) {
  const router = useRouter();
  const { data } = useApi<{ sources: Source[] }>(`/api/graph/sources?topic=${topicIdOf(topic)}`);
  const [other, setOther] = useState<string>("");
  const pair = related.find((r) => r.id === other) ?? related.find((r) => r.courseId !== topic.courseId) ?? related[0];
  const { data: otherData } = useApi<{ sources: Source[] }>(pair ? `/api/graph/sources?topic=${topicIdOf(pair)}` : null);
  const [comparing, setComparing] = useState(false);
  const tutor = (q: string, withCourse?: string | null) => router.push(`/tutor/${topicIdOf(topic)}?ask=${encodeURIComponent(q)}${withCourse && withCourse !== topic.courseId ? `&with=${withCourse}` : ""}`);
  return (
    <div className="mt-3 space-y-3">
      <div>
        <div className="mb-1 text-[10.5px] font-semibold uppercase tracking-wider text-[#a9b1c6]">Sources</div>
        {!data ? (
          <div className="h-10 animate-pulse rounded-lg bg-white/5" />
        ) : data.sources.length === 0 ? (
          <p className="text-xs text-[#a9b1c6]">No linked slides yet.</p>
        ) : (
          <ul className="space-y-1">
            {data.sources.slice(0, 4).map((s) => (
              <li key={s.href}>
                <a href={s.href} className="map-source flex items-center gap-2 rounded-lg border px-2.5 py-2 text-[13px]" title={s.excerpt}>
                  <FileText className="size-3.5 shrink-0 text-[#74eefc]" />
                  <span className="min-w-0 flex-1 truncate">{s.where}</span>
                  <span className="text-[#a9b1c6]">›</span>
                </a>
              </li>
            ))}
          </ul>
        )}
      </div>
      {related.length > 0 && (
        <Button size="sm" variant="secondary" className="map-compare w-full" onClick={() => setComparing((v) => !v)} icon={<Scale className="size-3.5" />}>
          Compare sources
        </Button>
      )}
      {comparing && pair && (
        <div className="rounded-xl border border-[#c8a8ff]/30 bg-[#c8a8ff]/5 p-2.5 text-xs">
          {related.length > 1 && (
            <select value={pair.id} onChange={(e) => setOther(e.target.value)} className="mb-2 w-full rounded-md border border-white/15 bg-[#131c33] px-2 py-1 text-[#f5f6fa]" aria-label="Compare with">
              {related.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.label}
                </option>
              ))}
            </select>
          )}
          <div className="grid grid-cols-2 gap-2">
            {[
              [topic, data?.sources[0]],
              [pair, otherData?.sources[0]],
            ].map(([t, s]) => (
              <div key={(t as MapNode).id} className="min-w-0">
                <div className="truncate font-semibold">{(t as MapNode).label}</div>
                {s ? (
                  <a href={(s as Source).href} className="mt-1 block text-[#d3d8e6] hover:text-white">
                    <span className="text-[#74eefc]">{(s as Source).where}</span>
                    <span className="mt-0.5 line-clamp-4 block">{(s as Source).excerpt}</span>
                  </a>
                ) : (
                  <span className="text-[#a9b1c6]">No source yet</span>
                )}
              </div>
            ))}
          </div>
          <p className="mt-2 text-[11px] text-[#a9b1c6]">Suggested connection: similar wording in your material. Check both sources.</p>
          <Button size="sm" className="mt-2 w-full" onClick={() => tutor(`Compare "${topic.label}" with "${pair.label}". Using my sources, where do they agree, where do they differ, and how strong is the evidence for the connection?`, pair.courseId)}>
            Ask Tutor to compare
          </Button>
        </div>
      )}
      <Button size="sm" className="map-ask w-full" onClick={() => tutor("")} icon={<MessageSquare className="size-3.5" />}>
        Ask Tutor · this topic
      </Button>
    </div>
  );
}
