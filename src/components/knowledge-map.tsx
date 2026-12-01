"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import ForceGraph2D, { type ForceGraphMethods as FG2D } from "react-force-graph-2d";
import dynamic from "next/dynamic";
import { Box, Crosshair, Search, X } from "lucide-react";
import { Button, Input, Select, cn } from "./ui";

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
    setThreeD(gl && !window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }, []);
  const [hover, setHover] = useState<MapNode | null>(null);
  const [selected, setSelected] = useState<MapNode | null>(null);
  const [query, setQuery] = useState("");
  const [reduce, setReduce] = useState(false);
  useEffect(() => setReduce(window.matchMedia("(prefers-reduced-motion: reduce)").matches), []);

  // Copy so the graph library can add positions without touching React state.
  const graph = useMemo(() => ({ nodes: data.nodes.map((n) => ({ ...n })), links: data.links.map((l) => ({ ...l })) }), [data]);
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
      ctx.shadowBlur = node.type === "course" ? 28 : focus?.id === node.id ? 24 : 12;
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
        <div className="ml-auto flex gap-2">
          {!threeD && (
            <Button size="sm" variant="secondary" className="!border-white/15 !bg-[#131c33]/80 !text-[#f5f6fa] hover:!bg-[#1c2844]" onClick={() => fg.current?.zoomToFit(600, 60)} icon={<Crosshair className="size-3.5" />}>
              Fit
            </Button>
          )}
          <Button size="sm" variant="secondary" className={cn("!border-white/15 !text-[#f5f6fa] hover:!bg-[#1c2844]", threeD ? "!bg-[#2446d8]" : "!bg-[#131c33]/80")} onClick={() => setThreeD((v) => !v)} aria-pressed={threeD} icon={<Box className="size-3.5" />}>
            3D
          </Button>
        </div>
      </div>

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
          <Button size="sm" className="mt-3 w-full" onClick={() => router.push(selected.href)}>
            {selected.type === "topic" ? "Study this topic" : selected.type === "deck" ? "Open flashcards" : selected.type === "course" ? "Open course" : "Open"}
          </Button>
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
