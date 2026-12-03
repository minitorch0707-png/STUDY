"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import ForceGraph2D, { type ForceGraphMethods as FG2D } from "react-force-graph-2d";
import dynamic from "next/dynamic";
import { forceX, forceY } from "d3-force-3d";
import { FileText, Layers, MessageSquare, Minus, Pause, Play, Plus, RotateCcw, Scale, Search, SlidersHorizontal, Upload, X, ChevronRight } from "lucide-react";
import { buildHierarchy, pathTo, viewGraph } from "@/lib/map-hierarchy";
import { layoutBrain, type BrainPlacement, type BrainShape } from "@/lib/brain-layout";
import { brainGraph, isFile } from "@/lib/brain-graph";
import { COURSE_HUES, loadBrainShape } from "./galaxy";
import { Button, ButtonLink, Input, Select, cn } from "./ui";
import { useApi } from "@/lib/client";

/**
 * Knowledge map: the student's "vault" as a graph (react-force-graph, MIT),
 * shown as a hierarchy: courses at the widest view, double-click (or "Show
 * lectures") to open a course into its lectures, open a lecture to see its
 * concepts; a breadcrumb leads back out. The selected path glows cyan and
 * everything else dims. Search reaches concepts inside closed lectures.
 * 3D is loaded only when asked; 2D is the simpler, faster view.
 */
const ForceGraph3D = dynamic(() => import("./graph-3d"), { ssr: false });

type NodeType = "course" | "lecture" | "topic" | "document" | "recording" | "note" | "deck";
export interface MapNode {
  id: string;
  type: NodeType;
  label: string;
  courseId: string | null;
  href: string;
  size: number;
  status?: string;
  detail?: string;
  /** Second label line for a closed course or lecture: "3 lectures, 30 concepts". */
  sub?: string;
  count?: number;
  parent?: string;
  createdAt?: string | null;
  showLabel?: boolean;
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
  weight?: number;
}

// Canvas and WebGL need literal colours: these are the Dusk tokens (periwinkle done, apricot open, coral weak).
const STATUS_COLOR: Record<string, string> = { strong: "#a0b0f4", developing: "#f4ba87", weak: "#f47c70", insufficient: "#caced4", not_started: "#999fa9" };
const TYPE_COLOR: Record<NodeType, string> = { course: "#b9c7ff", lecture: "#8ea0ef", topic: "#6a79c7", document: "#999fa9", recording: "#c882c2", note: "#f4ba87", deck: "#d9e0fb" };
const TYPE_LABEL: Record<NodeType, string> = { course: "Course", lecture: "Lecture", topic: "Concept", document: "File", recording: "Lecture recording", note: "Note", deck: "Flashcards" };
/** The selected path: cyan, the one bright thing on the map. */
const CYAN = "#62e3ff";
const FONT = '"Wix Madefor Text Variable", system-ui, sans-serif';
const colorOf = (n: MapNode) => (n.type === "topic" ? STATUS_COLOR[n.status ?? "not_started"] : TYPE_COLOR[n.type]);
const idOf = (x: string | MapNode) => (typeof x === "string" ? x : x.id);

type Mode = "galaxy" | "brain";
type P3 = { x?: number; y?: number; z?: number };
/**
 * Remembers where nodes were drawn, separately for Galaxy and Brain, so
 * opening or closing something keeps the rest of the map still and new nodes
 * bloom out of their parent. Switching view starts every node from where it
 * was in the other view (so it can glide across), and on the way back to
 * Galaxy each node carries its old galaxy spot (hx/hy/hz) to glide home to.
 */
class LayoutMemory {
  private last: MapNode[] = [];
  private lastMode: Mode = "galaxy";
  private pos: Record<Mode, Map<string, P3>> = { galaxy: new Map(), brain: new Map() };
  place(g: { nodes: MapNode[]; links: MapLink[] }, mode: Mode) {
    for (const n of this.last) if (n.x !== undefined) this.pos[this.lastMode].set(n.id, { x: n.x, y: n.y, z: n.z });
    const switched = mode !== this.lastMode;
    const other: Mode = mode === "galaxy" ? "brain" : "galaxy";
    const spread = (id: string, k: number) => ((([...id].reduce((a, c) => a * 31 + c.charCodeAt(0), 7) >>> (k * 3)) % 41) - 20) / 2;
    const near = (p: P3, id: string) => ({ x: (p.x ?? 0) + spread(id, 0), y: (p.y ?? 0) + spread(id, 1), z: (p.z ?? 0) + spread(id, 2) });
    const start = (n: MapNode): P3 | undefined => {
      for (const m of switched ? [other, mode] : [mode, other]) {
        const own = this.pos[m].get(n.id);
        if (own) return own;
        const from = n.parent ? this.pos[m].get(n.parent) : undefined;
        if (from) return near(from, n.id);
      }
      return undefined;
    };
    const nodes = g.nodes.map((n) => {
      const home = switched && mode === "galaxy" ? this.pos.galaxy.get(n.id) : undefined;
      return { ...n, ...(start(n) ?? {}), ...(home ? { hx: home.x, hy: home.y, hz: home.z } : {}) };
    });
    this.last = nodes;
    this.lastMode = mode;
    return { nodes, links: g.links };
  }
}

/** Brain placements, kept for the session: the same courses and files always give the same brain. */
const placementCache = new Map<string, BrainPlacement>();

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
  // 3D shape: "galaxy" (each course a nebula) or "brain" (the same map morphed onto the brain). Space toggles.
  const [morph, setMorphState] = useState<"galaxy" | "brain">("galaxy");
  // Reopening the map comes back to the same view (and the same brain: placement is stable).
  useEffect(() => {
    try {
      if (localStorage.getItem("ll-map-shape") === "brain") setMorphState("brain");
    } catch {}
  }, []);
  const setMorph = (m: "galaxy" | "brain" | ((p: "galaxy" | "brain") => "galaxy" | "brain")) =>
    setMorphState((prev) => {
      const next = typeof m === "function" ? m(prev) : m;
      try {
        localStorage.setItem("ll-map-shape", next);
      } catch {}
      return next;
    });
  // Each course gets its own vivid colour in 3D, in a stable order.
  // (Keyed on the student's full course list, so showing one course never changes its colour or brain region.)
  const courseColors = useMemo(() => Object.fromEntries(courses.map((c, i) => [`c:${c.id}`, COURSE_HUES[i % COURSE_HUES.length]])), [courses]);
  const big = data.nodes.length > 150;
  const [showFiles, setShowFiles] = useState(!big);
  const [hover, setHover] = useState<MapNode | null>(null);
  const [selected, setSelected] = useState<MapNode | null>(null);
  const [query, setQuery] = useState("");
  const [reduce, setReduce] = useState(false);
  useEffect(() => setReduce(window.matchMedia("(prefers-reduced-motion: reduce)").matches), []);

  // Brain: the student's real files, one point each, placed inside their course's region of the brain.
  const [shape, setShape] = useState<BrainShape | null>(null);
  useEffect(() => {
    if (!threeD || shape) return;
    let live = true;
    loadBrainShape()
      .then((sh) => live && setShape(sh))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [threeD, shape]);
  const files = useMemo(() => data.nodes.filter(isFile), [data]);
  const placement = useMemo(() => {
    if (!shape) return null;
    const ids = courses.map((c) => `c:${c.id}`);
    const fileList = files.map((f) => ({ id: f.id, courseId: `c:${f.courseId}`, createdAt: f.createdAt ?? null }));
    const key = ids.join(",") + "#" + fileList.map((f) => `${f.id}@${f.courseId}@${f.createdAt ?? ""}`).join(",");
    let hit = placementCache.get(key);
    if (!hit) {
      hit = layoutBrain(shape, ids, fileList);
      placementCache.set(key, hit);
    }
    return hit;
  }, [shape, courses, files]);
  const brain = threeD && morph === "brain";
  const [brainFocus, setBrainFocus] = useState<string | null>(null);
  const [revealed, setRevealed] = useState<string | null>(null);
  // "Watch it grow": replay the brain filling in as files were added (null = everything up to now).
  const fileDates = useMemo(() => [...new Set(files.map((f) => f.createdAt ?? "").filter(Boolean))].sort() as string[], [files]);
  const [until, setUntil] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    if (!playing) return;
    const t = setInterval(() => {
      setUntil((u) => {
        const next = (u ?? -1) + 1;
        if (next >= fileDates.length - 1) {
          setPlaying(false);
          return null;
        }
        return next;
      });
    }, reduce ? 250 : 700);
    return () => clearInterval(t);
  }, [playing, fileDates.length, reduce]);
  // View sliders (remembered on this computer only).
  const [view, setView] = useState({ dust: 1, glow: 1, spread: 1 });
  const [tuning, setTuning] = useState(false);
  useEffect(() => {
    try {
      const v = JSON.parse(localStorage.getItem("ll-map-view") ?? "null");
      if (v && typeof v === "object") setView((o) => ({ ...o, ...v }));
    } catch {}
  }, []);
  const tune = (k: keyof typeof view, v: number) =>
    setView((o) => {
      const next = { ...o, [k]: v };
      try {
        localStorage.setItem("ll-map-view", JSON.stringify(next));
      } catch {}
      return next;
    });

  const goTo = (n: MapNode) => {
    setSelected(n);
    if (!threeD && n.x !== undefined && n.y !== undefined) {
      fg.current?.centerAt(n.x, n.y, 600);
      fg.current?.zoom(n.type === "course" ? 1.6 : n.type === "lecture" ? 2.2 : 3, 600);
    }
  };
  // Courses → lectures → concepts. What is open decides what is drawn; the data underneath never changes.
  const hier = useMemo(() => buildHierarchy(data.nodes as never, data.links as never), [data]);
  const [open, setOpen] = useState<{ courses: Set<string>; lectures: Set<string> }>({ courses: new Set(), lectures: new Set() });
  const [trail, setTrail] = useState<string[]>([]);
  const [pulse, setPulse] = useState<{ id: string; at: number } | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  useEffect(() => {
    // One course on screen: open it. A small course (3 lectures or fewer) opens its lectures too.
    const cs = data.nodes.filter((n) => n.type === "course");
    if (cs.length === 1) {
      const lecs = hier.lecturesOf.get(cs[0].id) ?? [];
      const topics = lecs.reduce((a, l) => a + (hier.topicsOf.get(l)?.length ?? 0), 0);
      const small = lecs.length <= 3 && topics <= 24;
      setOpen({ courses: new Set([cs[0].id]), lectures: new Set(small ? lecs : []) });
      setTrail([cs[0].id]);
    } else {
      setOpen({ courses: new Set(), lectures: new Set() });
      setTrail([]);
    }
  }, [data, hier]);
  // Keep positions between views, and let new children bloom out of their parent.
  const [layout] = useState(() => new LayoutMemory());
  const graph = useMemo(() => {
    const topicLinks = data.links.filter((l) => l.kind === "related" && (filter !== "across" || l.crossCourse));
    const linked = new Set(topicLinks.flatMap((l) => [idOf(l.source), idOf(l.target)]));
    const keepTopic = (id: string) => filter === "all" || (filter === "isolated" ? !linked.has(id) : linked.has(id));
    if (brain && placement) {
      const b = brainGraph(data as never, hier, placement, { focusCourse: brainFocus, revealed, selectedId: selected?.id ?? null, filter, showFiles, until: until === null ? null : fileDates[until], spread: view.spread, longX: shape?.longX });
      return { ...layout.place({ nodes: b.nodes as unknown as MapNode[], links: b.links.map((l) => ({ ...l })) as MapLink[] }, "brain"), fileCount: b.fileCount, totalFiles: b.totalFiles };
    }
    const v = viewGraph(data as never, hier, open, { keepTopic, keepLink: (l) => filter !== "across" || Boolean(l.crossCourse), showFiles });
    return { ...layout.place({ nodes: v.nodes as MapNode[], links: v.links.map((l) => ({ ...l })) as MapLink[] }, "galaxy"), fileCount: 0, totalFiles: files.length };
    // (Selecting a file only changes its label; listed so its name shows.)
  }, [data, hier, open, filter, showFiles, layout, brain, placement, brainFocus, revealed, selected?.id, until, fileDates, view.spread, shape, files.length]);
  /** Brain: open a course (camera eases to its region, its files spread out with names). */
  const focusCourse = (courseNodeId: string | null) => {
    setBrainFocus(courseNodeId);
    setRevealed(null);
  };
  const openNode = (n: MapNode) => {
    if (n.type === "course") {
      setOpen((o) => ({ courses: new Set([...o.courses, n.id]), lectures: o.lectures }));
      setTrail([n.id]);
    } else if (n.type === "lecture") {
      setOpen((o) => ({ courses: new Set([...o.courses, n.parent!]), lectures: new Set([...o.lectures, n.id]) }));
      setTrail([n.parent!, n.id]);
      setPulse({ id: n.id, at: Date.now() });
    } else return;
    setSelected(null);
    setPending(n.id);
  };
  /** Breadcrumb: back out to everything, or to one course with its lectures closed. */
  const backTo = (level: number) => {
    if (brain) {
      if (level === 0) focusCourse(null);
      setRevealed(null);
      setSelected(level === 0 ? null : (graph.nodes.find((x) => x.id === brainFocus) ?? null));
      return;
    }
    if (level === 0) {
      setOpen({ courses: new Set(), lectures: new Set() });
      setTrail([]);
      setSelected(null);
      if (!threeD) setTimeout(() => fg.current?.zoomToFit(600, 60), 300);
      return;
    }
    const course = trail[0];
    setOpen((o) => ({ courses: o.courses, lectures: new Set([...o.lectures].filter((l) => hier.courseOfLecture.get(l) !== course)) }));
    setTrail([course]);
    setPending(course);
  };
  // Double-click (two clicks on the same node) opens it; one click selects it.
  const lastClick = useRef<{ id: string; t: number } | null>(null);
  const onClickNode = (n: MapNode) => {
    if (brain) {
      // Course labels are handles: open that course's region. A file: show it (and open its course).
      if (n.type === "course") {
        focusCourse(n.id);
        setSelected(n);
        return;
      }
      if (isFile(n) && n.courseId && brainFocus !== `c:${n.courseId}`) setBrainFocus(`c:${n.courseId}`);
      setSelected(n);
      return;
    }
    const now = Date.now();
    if (lastClick.current && lastClick.current.id === n.id && now - lastClick.current.t < 400 && (n.type === "course" || n.type === "lecture")) {
      lastClick.current = null;
      openNode(n);
      return;
    }
    lastClick.current = { id: n.id, t: now };
    goTo(n);
  };
  const conceptCount = data.nodes.filter((n) => n.type === "topic").length;
  // Courses on screen, each with its brain region (its place in the full course list) and galaxy weight.
  const courseInfo = useMemo(
    () =>
      courses
        .map((c, i) => ({ id: `c:${c.id}`, region: i, regions: courses.length, weight: (hier.lecturesOf.get(`c:${c.id}`) ?? []).reduce((a, l) => a + (hier.topicsOf.get(l)?.length ?? 0), 0) }))
        .filter((c) => data.nodes.some((n) => n.id === c.id)),
    [courses, hier, data],
  );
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
  const lit = useCallback((id: string) => !focus || id === focus.id || Boolean(neighbours.get(focus.id)?.has(id)), [focus, neighbours]);
  // Search looks through every concept, open or not; a closed lecture or course holding a hit lights up too.
  const hits = useMemo(() => (query.trim() ? data.nodes.filter((n) => (n.type === "topic" || n.type === "course" || isFile(n)) && n.label.toLowerCase().includes(query.toLowerCase())).map((n) => n.id) : null), [query, data]);
  const matches = useMemo(() => {
    if (!hits) return null;
    const m = new Set(hits);
    for (const id of hits) {
      const p = pathTo(id, hier);
      if (p.lecture) m.add(p.lecture);
      if (p.course) m.add(p.course);
    }
    return m;
  }, [hits, hier]);
  const findHit = () => {
    const id = hits?.[0];
    if (!id) return;
    if (brain) {
      // Brain: a file → open its course and select it; a concept → open its file's concepts and select it.
      const n = data.nodes.find((x) => x.id === id);
      if (!n) return;
      if (n.type === "course") {
        focusCourse(n.id);
        setSelected(n);
        return;
      }
      const file = isFile(n) ? n.id : hier.lectureOf.get(n.id);
      setBrainFocus(`c:${n.courseId}`);
      setUntil(null);
      if (file?.startsWith("d:") && !isFile(n)) setRevealed(file);
      setPending(file?.startsWith("d:") || isFile(n) ? id : `c:${n.courseId}`);
      return;
    }
    const p = pathTo(id, hier);
    setOpen((o) => ({ courses: new Set([...o.courses, ...(p.course ? [p.course] : [])]), lectures: new Set([...o.lectures, ...(p.lecture ? [p.lecture] : [])]) }));
    setTrail([p.course, p.lecture].filter(Boolean) as string[]);
    setPending(id);
  };
  // After opening, wait for the layout to place the node, then select it and fly there.
  useEffect(() => {
    if (!pending) return;
    const t = setTimeout(() => {
      const n = graph.nodes.find((x) => x.id === pending);
      if (n) goTo(n);
      setPending(null);
    }, 700);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pending, graph]);

  // Breathing room: courses push each other far apart, lectures less, concepts gather close to their lecture.
  useEffect(() => {
    if (threeD) return;
    const g = fg.current as unknown as { d3Force: (n: string, f?: unknown) => { strength?: (f: unknown) => void; distance?: (f: unknown) => void } | undefined; d3ReheatSimulation: () => void } | undefined;
    if (!g) return;
    g.d3Force("charge")?.strength?.((n: MapNode) => (n.type === "course" ? -420 : n.type === "lecture" ? -160 : -36));
    const topicLink = (l: MapLink) => typeof l.source === "object" && (l.source as MapNode).type === "topic";
    g.d3Force("link")?.distance?.((l: MapLink) => (l.kind === "related" ? (topicLink(l) ? 70 : 150) : (l.source as MapNode)?.type === "course" ? 90 : 40));
    // Links between whole courses or lectures pull gently; containment holds firm.
    g.d3Force("link")?.strength?.((l: MapLink) => (l.kind === "related" ? (topicLink(l) ? 0.25 : 0.04) : 0.6));
    // A soft pull to the middle keeps unconnected courses on screen instead of drifting off.
    g.d3Force("x", forceX(0).strength(0.07));
    g.d3Force("y", forceY(0).strength(0.07));
    g.d3ReheatSimulation();
  }, [graph, threeD]);
  // Frame everything once the layout settles (unless we're flying to something).
  const fitNext = useRef(true);
  useEffect(() => {
    fitNext.current = !pending;
  }, [graph, pending]);
  // One brief pulse down an opened lecture's links (2D; 3D handles its own).
  useEffect(() => {
    if (!pulse || threeD || reduce) return;
    const t = setTimeout(() => {
      const g = fg.current as unknown as { emitParticle?: (l: MapLink) => void } | undefined;
      for (const l of graph.links) if (idOf(l.source) === pulse.id || idOf(l.target) === pulse.id) g?.emitParticle?.(l);
    }, 450);
    return () => clearTimeout(t);
  }, [pulse, graph, threeD, reduce]);

  function zoomBy(f: number) {
    const g = fg.current;
    if (g) g.zoom(g.zoom() * f, 250);
  }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (threeD && e.key === " " && tag !== "INPUT" && tag !== "TEXTAREA" && tag !== "BUTTON" && tag !== "SELECT") {
        e.preventDefault();
        setMorph((m) => (m === "brain" ? "galaxy" : "brain"));
        return;
      }
      if (threeD || tag === "INPUT") return;
      if (e.key === "+" || e.key === "=") zoomBy(1.4);
      if (e.key === "-") zoomBy(1 / 1.4);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [threeD]);


  const drawNode = useCallback(
    (node: MapNode, ctx: CanvasRenderingContext2D, scale: number) => {
      const r = Math.sqrt(node.size) * 2.2;
      const on = lit(node.id) && (!matches || matches.has(node.id));
      const isFocus = focus?.id === node.id;
      const col = isFocus ? CYAN : colorOf(node);
      ctx.globalAlpha = on ? 1 : 0.14;
      // Glow marks what is active, not everything.
      ctx.shadowColor = col;
      ctx.shadowBlur = isFocus ? 22 : node.type === "course" ? 12 : node.type === "lecture" ? 6 : 0;
      ctx.beginPath();
      ctx.arc(node.x!, node.y!, r, 0, Math.PI * 2);
      ctx.fillStyle = col;
      ctx.fill();
      ctx.shadowBlur = 0;
      if (node.type === "course" || node.type === "lecture") {
        ctx.lineWidth = 1.5 / scale;
        ctx.strokeStyle = isFocus ? CYAN : "rgba(244,241,237,.7)";
        ctx.beginPath();
        ctx.arc(node.x!, node.y!, r + (node.type === "course" ? 4 : 2.5), 0, Math.PI * 2);
        ctx.stroke();
      }
      const many = graph.nodes.length > 80;
      const showLabel = node.type === "course" || node.type === "lecture" || (node.type === "topic" && (!many || scale > 1.6)) || scale > 3 || isFocus || (matches?.has(node.id) ?? false);
      if (showLabel && on) {
        const big = node.type === "course";
        const fs = Math.max(9, big ? 14 : node.type === "lecture" ? 12.5 : 11.5) / scale;
        ctx.font = `${big ? 600 : 500} ${fs}px ${FONT}`;
        ctx.textAlign = "center";
        ctx.textBaseline = "top";
        const text = node.label.length > 34 ? node.label.slice(0, 32) + "…" : node.label;
        const y = node.y! + r + (big ? 7 : 4) / scale;
        // A soft plate behind the text keeps labels readable over links.
        const wText = ctx.measureText(text).width;
        ctx.fillStyle = "rgba(2,3,9,.62)";
        ctx.fillRect(node.x! - wText / 2 - 3 / scale, y - 1 / scale, wText + 6 / scale, fs + 2 / scale);
        ctx.fillStyle = "rgba(244,241,237,.95)";
        ctx.fillText(text, node.x!, y);
        if (node.sub) {
          ctx.font = `400 ${fs * 0.82}px ${FONT}`;
          ctx.fillStyle = "rgba(202,206,212,.85)";
          ctx.fillText(node.sub, node.x!, y + fs * 1.15);
        }
      }
      ctx.globalAlpha = 1;
    },
    [lit, matches, focus, graph],
  );

  const common = {
    graphData: graph,
    width: w,
    height: h,
    backgroundColor: "rgba(0,0,0,0)",
    nodeId: "id",
    nodeLabel: (n: MapNode) => `${n.label}${n.sub ? `, ${n.sub}` : ""} (${TYPE_LABEL[n.type]}${n.type === "course" || n.type === "lecture" ? ", double-click to open" : ""})`,
    // The selected path is cyan; everything else is dim and cool; links unrelated to the focus fade right back.
    linkColor: (l: MapLink) =>
      focus ? (idOf(l.source) === focus.id || idOf(l.target) === focus.id ? CYAN : "rgba(120,135,190,0.06)") : l.crossCourse ? "rgba(200,130,194,0.55)" : l.kind === "related" ? "rgba(160,176,244,0.32)" : "rgba(160,176,244,0.16)",
    linkWidth: (l: MapLink) => (focus && (idOf(l.source) === focus.id || idOf(l.target) === focus.id) ? 2.2 : l.kind === "related" ? Math.min(3.2, 0.9 + Math.log2((l.weight ?? 1) + 1) * 0.8) : 0.7),
    linkDirectionalParticles: 0,
    linkDirectionalParticleSpeed: 0.012,
    linkDirectionalParticleWidth: 3,
    linkDirectionalParticleColor: () => CYAN,
    onNodeHover: (n: MapNode | null) => setHover(n),
    onNodeClick: (n: MapNode) => onClickNode(n),
    onBackgroundClick: () => setSelected(null),
    cooldownTicks: reduce ? 60 : 160,
    onEngineStop: () => {
      if (!threeD && fitNext.current) {
        fitNext.current = false;
        fg.current?.zoomToFit(500, 96);
      }
    },
  };

  return (
    <div className="knowledge-map relative overflow-hidden rounded-3xl border border-light/10 shadow-pop">
      {/* Toolbar */}
      <div className="absolute inset-x-3 top-3 z-10 flex flex-wrap items-center gap-2">
        <Select value={courseId} onChange={(e) => onCourse(e.target.value)} className="!h-9 !w-auto max-w-[220px] !border-light/15 !bg-paper/80 !text-ink backdrop-blur" aria-label="Course">
          <option value="">Everything</option>
          {courses.map((c) => (
            <option key={c.id} value={c.id}>
              {c.title}
            </option>
          ))}
        </Select>
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-ink-2" aria-hidden />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") findHit();
            }}
            placeholder="Find in your map…"
            className="!h-9 !w-56 !border-light/15 !bg-paper/80 !pl-8 !text-ink placeholder:!text-ink-2 backdrop-blur"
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
        {threeD && (
          <div className="flex rounded-full border border-light/15 bg-paper/80 p-0.5 backdrop-blur" role="group" aria-label="3D shape">
            {(["galaxy", "brain"] as const).map((m) => (
              <button key={m} onClick={() => setMorph(m)} aria-pressed={morph === m} className={cn("h-8 rounded-full px-3.5 text-sm text-ink-2", morph === m && "map-chip--on !text-ink")} title={m === "brain" ? "Morph the map into a brain (Space)" : "Courses as galaxies (Space)"}>
                {m === "galaxy" ? "Galaxy" : "Brain"}
              </button>
            ))}
          </div>
        )}
        {threeD && (
          <div className="relative">
            <button onClick={() => setTuning((v) => !v)} aria-pressed={tuning} aria-label="View settings" title="Dust size, glow and spread" className={cn("map-chip grid size-9 place-items-center rounded-full border", tuning && "map-chip--on")}>
              <SlidersHorizontal className="size-4" />
            </button>
            {tuning && (
              <div className="absolute left-0 top-11 z-20 w-60 rounded-2xl border border-light/10 bg-paper/85 p-3 text-ink shadow-pop backdrop-blur-xl">
                {(
                  [
                    ["dust", "Dust size", 0.4, 2],
                    ["glow", "Glow", 0, 2],
                    ["spread", "Spread", 0.5, 2],
                  ] as const
                ).map(([k, label, min, max]) => (
                  <label key={k} className="mb-2 block text-xs text-ink-2">
                    <span className="flex justify-between">
                      {label} <span className="tabular-nums">{view[k].toFixed(1)}×</span>
                    </span>
                    <input type="range" min={min} max={max} step={0.1} value={view[k]} onChange={(e) => tune(k, Number(e.target.value))} className="mt-1 w-full accent-[var(--color-accent)]" />
                  </label>
                ))}
                <p className="text-[11px] text-ink-2">Dust is the Galaxy view&rsquo;s decoration. Spread also opens a course&rsquo;s files wider in Brain.</p>
                <button onClick={() => (["dust", "glow", "spread"] as const).forEach((k) => tune(k, 1))} className="mt-2 text-[11px] text-accent">
                  Reset
                </button>
              </div>
            )}
          </div>
        )}
        <div className="ml-auto flex rounded-full border border-light/15 bg-paper/80 p-0.5 backdrop-blur" role="group" aria-label="View">
          {[false, true].map((three) => (
            <button key={String(three)} onClick={() => setMode(three)} aria-pressed={threeD === three} className={cn("h-8 rounded-full px-3.5 text-sm text-ink-2", threeD === three && "map-chip--on !text-ink")}>
              {three ? "3D" : "2D"}
            </button>
          ))}
        </div>
        <div className="basis-full">
        {/* Breadcrumb: where you are, and the way back out */}
        {brain ? (
        <nav aria-label="Map level" className="flex w-fit max-w-full flex-wrap items-center gap-1 rounded-lg bg-paper/75 px-2 py-1 text-xs text-ink-2 backdrop-blur">
          <button onClick={() => backTo(0)} className={cn("rounded px-1.5 py-0.5 hover:text-ink", !brainFocus && "font-semibold text-ink")} aria-current={!brainFocus ? "location" : undefined}>
            {courseId ? "This course" : "All courses"}
          </button>
          {brainFocus && (
            <span className="flex items-center gap-1">
              <ChevronRight className="size-3 opacity-60" aria-hidden />
              <button onClick={() => backTo(1)} className={cn("max-w-[220px] truncate rounded px-1.5 py-0.5 hover:text-ink", !(selected && isFile(selected)) && "font-semibold text-ink")}>
                {data.nodes.find((n) => n.id === brainFocus)?.label ?? "Course"}
              </button>
            </span>
          )}
          {selected && isFile(selected) && (
            <span className="flex items-center gap-1">
              <ChevronRight className="size-3 opacity-60" aria-hidden />
              <span className="max-w-[220px] truncate px-1.5 py-0.5 font-semibold text-ink" aria-current="location">
                {selected.label}
              </span>
            </span>
          )}
          <span className="ml-1 hidden opacity-70 sm:inline" data-testid="brain-count">
            {graph.fileCount} of {graph.totalFiles} file{graph.totalFiles === 1 ? "" : "s"}, one point each · click a course to open it
          </span>
        </nav>
        ) : (
        <nav aria-label="Map level" className="flex w-fit max-w-full flex-wrap items-center gap-1 rounded-lg bg-paper/75 px-2 py-1 text-xs text-ink-2 backdrop-blur">
          <button onClick={() => backTo(0)} className={cn("rounded px-1.5 py-0.5 hover:text-ink", !trail.length && "font-semibold text-ink")} aria-current={!trail.length ? "location" : undefined}>
            {courseId ? "This course" : "All courses"}
          </button>
          {trail.map((id, i) => (
            <span key={id} className="flex items-center gap-1">
              <ChevronRight className="size-3 opacity-60" aria-hidden />
              <button onClick={() => (i < trail.length - 1 ? backTo(i + 1) : undefined)} className={cn("max-w-[220px] truncate rounded px-1.5 py-0.5 hover:text-ink", i === trail.length - 1 && "font-semibold text-ink")} aria-current={i === trail.length - 1 ? "location" : undefined}>
                {id.startsWith("c:") ? (data.nodes.find((n) => n.id === id)?.label ?? "Course") : (hier.lectureLabel.get(id) ?? "Lecture")}
              </button>
            </span>
          ))}
          <span className="ml-1 hidden opacity-70 sm:inline">
            {indexing ? "Connections still indexing" : `${conceptCount} concept${conceptCount === 1 ? "" : "s"}`}, double-click to open{threeD ? ", drag to orbit" : ", drag to pan"}
          </span>
        </nav>
        )}
        </div>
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

      <div ref={wrap} className="h-[calc(100vh-14rem)] min-h-[480px] w-full" data-view={brain ? "brain" : threeD ? "galaxy" : "2d"} data-file-points={brain ? graph.nodes.filter(isFile).length : undefined}>
        {threeD ? (
          <ForceGraph3D
            {...(common as object)}
            colorOf={colorOf as never}
            cooldownTicks={reduce ? 60 : 320}
            focusId={selected?.id ?? null}
            litIds={focus ? (brain && focus.type === "course" ? [focus.id, ...graph.nodes.filter((x) => x.parent === focus.id).map((x) => x.id)] : [focus.id, ...(neighbours.get(focus.id) ?? [])]) : null}
            pulseId={pulse ? `${pulse.id}@${pulse.at}` : null}
            highlight={CYAN}
            courseColors={courseColors}
            courseInfo={courseInfo}
            morph={morph}
            focusRegion={brain && brainFocus ? (placement?.centres.get(brainFocus) ?? null) : null}
            glow={view.glow}
            dust={view.dust}
            spread={view.spread}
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

      {/* 3D: the courses, in their colours, with concept counts (click to find one) */}
      {threeD && (
        <div className="absolute bottom-3 left-3 z-10 w-60 rounded-2xl border border-light/10 bg-paper/70 p-3 text-ink backdrop-blur">
          <div className="mb-1.5 text-[11px] text-ink-2">Your courses</div>
          <ul className="space-y-0.5">
            {data.nodes
              .filter((n) => n.type === "course")
              .map((n) => (
                <li key={n.id}>
                  <button
                    onClick={() => {
                      const v = graph.nodes.find((x) => x.id === n.id);
                      if (brain) {
                        focusCourse(n.id);
                        setSelected(v ?? n);
                      } else if (v) goTo(v);
                    }}
                    aria-current={brain && brainFocus === n.id ? "true" : undefined}
                    className="flex w-full items-center gap-2 rounded-lg px-2 py-1 text-left text-[13px] hover:bg-light/10"
                  >
                    <span className="size-2 shrink-0 rounded-full" style={{ background: courseColors[n.id], boxShadow: `0 0 8px ${courseColors[n.id]}` }} />
                    <span className="min-w-0 flex-1 truncate">{n.label}</span>
                    <span className="tabular-nums text-ink-2">{brain ? files.filter((f) => `c:${f.courseId}` === n.id).length : (hier.lecturesOf.get(n.id) ?? []).reduce((a, l) => a + (hier.topicsOf.get(l)?.length ?? 0), 0)}</span>
                  </button>
                </li>
              ))}
          </ul>
          <div className="mt-2 border-t border-light/10 pt-2 text-[11px] text-ink-2">{brain ? "Files per course. Click a course to open its region" : "Concepts per course. Space to morph, double-click to open"}</div>
        </div>
      )}
      {/* Brain with no files: nothing is drawn until real files exist */}
      {brain && graph.totalFiles === 0 && (
        <div className="absolute inset-0 z-10 grid place-items-center">
          <div className="max-w-sm rounded-2xl border border-light/10 bg-paper/80 p-6 text-center text-ink backdrop-blur-xl">
            <div className="font-semibold">Your brain fills in with your files</div>
            <p className="mt-1.5 text-sm text-ink-2">Every slide deck, PDF or recording you import becomes one point here, in its course&rsquo;s region. Nothing is shown until you add some.</p>
            <ButtonLink href={courseId ? `/courses/${courseId}` : courses[0] ? `/courses/${courses[0].id}` : "/courses?new=1"} className="mt-4" icon={<Upload className="size-4" />}>
              Import files
            </ButtonLink>
          </div>
        </div>
      )}
      {/* Watch it grow: replay the brain filling in, file by file, in the order they were added */}
      {brain && fileDates.length > 1 && (
        <div className="absolute bottom-3 left-1/2 z-10 flex w-[min(520px,calc(100%-20rem))] -translate-x-1/2 items-center gap-3 rounded-2xl border border-light/10 bg-paper/70 px-3 py-2 text-ink backdrop-blur">
          <button
            onClick={() => {
              if (!playing && until === null) setUntil(0);
              setPlaying((p) => !p);
            }}
            aria-label={playing ? "Pause" : "Watch it grow"}
            className="grid size-8 shrink-0 place-items-center rounded-full bg-accent/20 text-accent hover:bg-accent/30"
          >
            {playing ? <Pause className="size-4" /> : <Play className="size-4" />}
          </button>
          <input
            type="range"
            min={0}
            max={fileDates.length - 1}
            value={until ?? fileDates.length - 1}
            onChange={(e) => {
              setPlaying(false);
              const v = Number(e.target.value);
              setUntil(v >= fileDates.length - 1 ? null : v);
            }}
            aria-label="Show files added up to"
            className="min-w-0 flex-1 accent-[var(--color-accent)]"
          />
          <span className="w-24 shrink-0 text-right text-xs tabular-nums text-ink-2">{until === null ? "Now" : new Date(fileDates[until]).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}</span>
        </div>
      )}
      {/* Legend */}
      <div className={cn("pointer-events-none absolute bottom-3 left-3 z-10 flex flex-wrap gap-x-3 gap-y-1 rounded-xl bg-paper/70 px-3 py-2 text-[11px] text-ink-2 backdrop-blur", threeD && "hidden")}>
        {(
          [
            ["Course", TYPE_COLOR.course],
            ["Lecture", TYPE_COLOR.lecture],
            ["Strong", STATUS_COLOR.strong],
            ["Getting there", STATUS_COLOR.developing],
            ["Needs work", STATUS_COLOR.weak],
            ["Not started", STATUS_COLOR.not_started],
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
          <span className="h-px w-4 border-t border-dashed border-accent" /> Related ideas
        </span>
      </div>

      {/* Details */}
      {selected && (
        <div className="map-panel absolute bottom-3 right-3 top-16 z-10 flex w-80 animate-rise flex-col rounded-2xl border border-accent/25 bg-paper/75 p-4 text-ink shadow-pop backdrop-blur-xl">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[11px] font-semibold " style={{ color: colorOf(selected) }}>
                {TYPE_LABEL[selected.type]}
              </div>
              <div className="mt-0.5 font-semibold leading-snug">{selected.label}</div>
            </div>
            <button onClick={() => setSelected(null)} className="rounded-md p-1 text-ink-2 hover:text-ink" aria-label="Close details">
              <X className="size-4" />
            </button>
          </div>
          {selected.detail && <p className="mt-2 line-clamp-3 text-xs text-ink-2">{selected.detail}</p>}
          {!brain && (selected.type === "course" || selected.type === "lecture") && !(selected.type === "course" ? open.courses.has(selected.id) : open.lectures.has(selected.id)) && (
            <Button size="sm" className="mt-3 w-full" onClick={() => openNode(selected)} icon={<Layers className="size-3.5" />}>
              {selected.type === "course" ? "Show lectures" : `Show ${selected.count ?? ""} concepts`}
            </Button>
          )}
          {selected.sub && <p className="mt-1 text-xs text-ink-2">{selected.sub}</p>}
          {brain && selected.type === "course" && (
            <div className="mt-3">
              <div className="mb-1 text-[11px] font-semibold text-ink-2">Files</div>
              <ul className="max-h-[42vh] space-y-0.5 overflow-y-auto pr-1">
                {graph.nodes
                  .filter((x) => x.parent === selected.id && isFile(x))
                  .sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }))
                  .map((x) => (
                    <li key={x.id}>
                      <button onClick={() => setSelected(x)} className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[13px] hover:bg-light/10">
                        <span className="size-2 shrink-0 rounded-full" style={{ background: courseColors[selected.id] }} />
                        <span className="truncate">{x.label}</span>
                      </button>
                    </li>
                  ))}
              </ul>
            </div>
          )}
          {brain && isFile(selected) && (
            <BrainFileActions
              file={selected}
              concepts={(hier.topicsOf.get(selected.id) ?? []).map((id) => data.nodes.find((x) => x.id === id)!).filter(Boolean)}
              extras={data.links.filter((l) => l.kind === "about" && (hier.topicsOf.get(selected.id) ?? []).includes(idOf(l.source))).map((l) => data.nodes.find((x) => x.id === idOf(l.target))!).filter(Boolean)}
              revealed={revealed === selected.id}
              onReveal={(on) => setRevealed(on ? selected.id : null)}
              onPick={(n) => setSelected(n)}
            />
          )}
          {brain && isFile(selected) ? null : selected.type === "topic" ? (
            <TopicActions topic={selected} related={[...(neighbours.get(selected.id) ?? [])].map((id) => graph.nodes.find((x) => x.id === id)!).filter((x) => x && x.type === "topic")} />
          ) : (
            <Button size="sm" className="mt-3 w-full" onClick={() => router.push(selected.href)}>
              {selected.type === "deck" ? "Open flashcards" : selected.type === "course" ? "Open course page" : selected.type === "lecture" ? "Open the slides" : "Open"}
            </Button>
          )}
          {/* What's connected: files, notes, decks, related topics; click to fly there or open */}
          <div className="mt-3 max-h-[40vh] space-y-3 overflow-y-auto pr-1">
            {(brain && (isFile(selected) || selected.type === "course") ? (["document", "recording"] as NodeType[]) : (["lecture", "topic", "document", "recording", "note", "deck", "course"] as NodeType[])).map((t) => {
              const items = [...(neighbours.get(selected.id) ?? [])].map((id) => graph.nodes.find((x) => x.id === id)!).filter((x) => x && x.type === t);
              if (!items.length) return null;
              return (
                <div key={t}>
                  <div className="mb-1 text-[11px] font-semibold text-ink-2">
                    {t === "lecture" ? "Lectures" : t === "topic" ? (selected.type === "topic" ? "Related concepts" : "Concepts") : t === "document" ? (brain ? "Related files (shared ideas)" : "Files") : t === "recording" ? "Recordings" : t === "note" ? "Notes" : t === "deck" ? "Flashcards" : "Course"}
                  </div>
                  <ul className="space-y-0.5">
                    {items.map((x) => (
                      <li key={x.id} className="flex items-center gap-1">
                        <button onClick={() => goTo(x)} className="flex min-w-0 flex-1 items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[13px] hover:bg-light/10">
                          <span className="size-2 shrink-0 rounded-full" style={{ background: colorOf(x), boxShadow: `0 0 8px ${colorOf(x)}` }} />
                          <span className="truncate">{x.label}</span>
                        </button>
                        <button onClick={() => router.push(x.href)} className="shrink-0 rounded-md px-2 py-1 text-[11px] text-accent hover:bg-light/10" aria-label={`Open ${x.label}`}>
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

/**
 * Brain: one real file. Open it, see what it holds (its concepts, and the
 * notes and flashcards made from them), and show its concepts around it on
 * request; they are never in the brain by default.
 */
function BrainFileActions({ file, concepts, extras, revealed, onReveal, onPick }: { file: MapNode; concepts: MapNode[]; extras: MapNode[]; revealed: boolean; onReveal: (on: boolean) => void; onPick: (n: MapNode) => void }) {
  const router = useRouter();
  return (
    <div className="mt-3 space-y-3">
      <p className="text-xs text-ink-2">
        {file.detail}
        {file.createdAt ? ` · added ${new Date(file.createdAt).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}` : ""}
      </p>
      <Button size="sm" className="w-full" onClick={() => router.push(file.href)} icon={<FileText className="size-3.5" />}>
        Open file
      </Button>
      {concepts.length > 0 ? (
        <Button size="sm" variant="secondary" className="w-full" onClick={() => onReveal(!revealed)} icon={<Layers className="size-3.5" />}>
          {revealed ? "Hide its concepts" : `Show its ${concepts.length} concept${concepts.length === 1 ? "" : "s"} here`}
        </Button>
      ) : (
        <p className="text-xs text-ink-2">No concepts found in this file yet.</p>
      )}
      {concepts.length > 0 && (
        <div>
          <div className="mb-1 text-[11px] font-semibold text-ink-2">Concepts in this file</div>
          <ul className="max-h-40 space-y-0.5 overflow-y-auto">
            {concepts.map((c) => (
              <li key={c.id}>
                <button onClick={() => onPick(c)} className="w-full truncate rounded-lg px-2 py-1 text-left text-[13px] hover:bg-light/10">
                  {c.label}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {extras.length > 0 && (
        <div>
          <div className="mb-1 text-[11px] font-semibold text-ink-2">Notes and flashcards from it</div>
          <ul className="space-y-0.5">
            {extras.map((x) => (
              <li key={x.id}>
                <button onClick={() => router.push(x.href)} className="w-full truncate rounded-lg px-2 py-1 text-left text-[13px] hover:bg-light/10">
                  {TYPE_LABEL[x.type]}: {x.label}
                </button>
              </li>
            ))}
          </ul>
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
        <div className="mb-1 text-[11px] font-semibold text-ink-2">Sources</div>
        {!data ? (
          <div className="h-10 animate-pulse rounded-lg bg-light/5" />
        ) : data.sources.length === 0 ? (
          <p className="text-xs text-ink-2">No linked slides yet.</p>
        ) : (
          <ul className="space-y-1">
            {data.sources.slice(0, 4).map((s) => (
              <li key={s.href}>
                <a href={s.href} className="map-source flex items-center gap-2 rounded-lg border px-2.5 py-2 text-[13px]" title={s.excerpt}>
                  <FileText className="size-3.5 shrink-0 text-accent" />
                  <span className="min-w-0 flex-1 truncate">{s.where}</span>
                  <ChevronRight className="size-3.5 shrink-0 text-ink-2" aria-hidden />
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
        <div className="rounded-xl border border-accent-hi/30 bg-accent-hi/5 p-2.5 text-xs">
          {related.length > 1 && (
            <select value={pair.id} onChange={(e) => setOther(e.target.value)} className="mb-2 w-full rounded-md border border-light/15 bg-paper px-2 py-1 text-ink" aria-label="Compare with">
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
                  <a href={(s as Source).href} className="mt-1 block text-ink-2 hover:text-ink">
                    <span className="text-accent">{(s as Source).where}</span>
                    <span className="mt-0.5 line-clamp-4 block">{(s as Source).excerpt}</span>
                  </a>
                ) : (
                  <span className="text-ink-2">No source yet</span>
                )}
              </div>
            ))}
          </div>
          <p className="mt-2 text-[11px] text-ink-2">Suggested connection: similar wording in your material. Check both sources.</p>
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
