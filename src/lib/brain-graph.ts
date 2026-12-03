/**
 * What Brain mode draws: one point per real uploaded file (its existing
 * document ID), course labels as navigation handles, and only links that
 * real relationships back up. No topics, headings or chunks fill the shape;
 * a file's concepts appear only when the student asks to see them.
 */
import type { HLink, HNode, Hierarchy } from "./map-hierarchy";
import { spreadFrom, type BrainPlacement, type V3 } from "./brain-layout";

export interface BrainNode extends HNode {
  sub?: string;
  count?: number;
  parent?: string;
  /** Fixed spot in unit space (the 3D view scales it). */
  bx: number;
  by: number;
  bz: number;
  /** Draw this node's name. */
  showLabel?: boolean;
  createdAt?: string | null;
}
export interface BrainLink {
  source: string;
  target: string;
  kind: HLink["kind"];
  crossCourse?: boolean;
  strength?: number;
  weight: number;
}
export interface BrainOptions {
  /** Course opened in the brain ("c:<id>"): its files spread out and show their names. */
  focusCourse?: string | null;
  /** File whose concepts are shown around it ("d:<doc>"). */
  revealed?: string | null;
  selectedId?: string | null;
  filter: "all" | "across" | "connected" | "isolated";
  /** Also hang notes and flashcards off revealed concepts. */
  showFiles: boolean;
  /** Timeline: only files added up to this time (ISO). */
  until?: string | null;
  /** How far an opened course spreads its files (slider, 1 = default). */
  spread?: number;
  /** The camera looks along z (true) or x: revealed concepts ring around their file facing it. */
  longX?: boolean;
  /** Names of every file are drawn when the brain holds this many or fewer. */
  labelAll?: number;
}

const idOf = (x: string | { id: string }) => (typeof x === "string" ? x : x.id);
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export const isFile = (n: { type: string }) => n.type === "document" || n.type === "recording";

/** Links between files, carried up from the related-concept links inside them (real relationships only). */
export function fileLinks(links: HLink[], h: Hierarchy, courseOfFile: Map<string, string | null>) {
  const out = new Map<string, BrainLink>();
  for (const l of links) {
    if (l.kind !== "related") continue;
    const a = h.lectureOf.get(idOf(l.source));
    const b = h.lectureOf.get(idOf(l.target));
    if (!a || !b || a === b || !a.startsWith("d:") || !b.startsWith("d:")) continue;
    const key = [a, b].sort().join("|");
    const prev = out.get(key);
    if (prev) {
      prev.weight++;
      prev.strength = Math.max(prev.strength ?? 0, l.strength ?? 0);
    } else out.set(key, { source: a, target: b, kind: "related", crossCourse: courseOfFile.get(a) !== courseOfFile.get(b), strength: l.strength, weight: 1 });
  }
  return [...out.values()];
}

export function brainGraph(data: { nodes: HNode[]; links: HLink[] }, h: Hierarchy, place: BrainPlacement, o: BrainOptions) {
  const byId = new Map(data.nodes.map((n) => [n.id, n]));
  const files = data.nodes.filter(isFile) as (HNode & { createdAt?: string | null })[];
  const courseOfFile = new Map(files.map((f) => [f.id, f.courseId]));
  const allLinks = fileLinks(data.links, h, courseOfFile);
  const links = allLinks.filter((l) => o.filter !== "across" || l.crossCourse);
  const linked = new Set(links.flatMap((l) => [l.source, l.target]));
  const keepFile = (f: HNode & { createdAt?: string | null }) => {
    if (o.until && f.createdAt && f.createdAt > o.until) return false;
    if (o.filter === "all") return true;
    return o.filter === "isolated" ? !linked.has(f.id) : linked.has(f.id);
  };
  const shown = files.filter((f) => keepFile(f) && place.files.has(f.id));
  const nodes: BrainNode[] = [];
  const spread = 1 + 0.35 * (o.spread ?? 1);
  const labelAll = shown.length <= (o.labelAll ?? 12);

  for (const c of data.nodes.filter((n) => n.type === "course")) {
    const p = place.courses.get(c.id);
    if (!p) continue;
    const mine = shown.filter((f) => `c:${f.courseId}` === c.id).length;
    nodes.push({ ...c, bx: p.x, by: p.y, bz: p.z, count: mine, sub: plural(mine, "file"), showLabel: true });
  }
  for (const f of shown) {
    const course = `c:${f.courseId}`;
    let p: V3 = place.files.get(f.id)!;
    const open = o.focusCourse === course;
    if (open) p = spreadFrom(p, place.centres.get(course) ?? p, spread, o.longX !== false);
    const concepts = (h.topicsOf.get(f.id) ?? []).length;
    nodes.push({ ...f, bx: p.x, by: p.y, bz: p.z, parent: course, count: concepts, sub: concepts ? plural(concepts, "concept") : undefined, showLabel: open || labelAll || o.selectedId === f.id });
  }
  if (o.focusCourse) untangleLabels(nodes.filter((n) => n.parent === o.focusCourse), o.longX !== false);
  const visible = new Set(nodes.map((n) => n.id));
  const out: BrainLink[] = links.filter((l) => visible.has(l.source) && visible.has(l.target));

  // On request only: the concepts inside one file, in a small ring around it (each is a real topic from that file).
  if (o.revealed && visible.has(o.revealed)) {
    const file = nodes.find((n) => n.id === o.revealed)!;
    const topics = h.topicsOf.get(o.revealed) ?? [];
    // A tidy column (or columns of 10) below and to the right of the file, so no name covers the file's own.
    const ring = (i: number, _n: number, _radius: number): V3 => {
      const col = Math.floor(i / 10);
      const row = i % 10;
      const across = 0.03 + col * 0.2;
      const down = 0.034 * (row + 1);
      return o.longX === false ? { x: file.bx, y: file.by - down, z: file.bz - across } : { x: file.bx + across, y: file.by - down, z: file.bz };
    };
    const r = 0;
    topics.forEach((t, i) => {
      const n = byId.get(t);
      if (!n) return;
      const p = ring(i, topics.length, r);
      nodes.push({ ...n, bx: p.x, by: p.y, bz: p.z, parent: file.id, showLabel: true });
      out.push({ source: file.id, target: t, kind: "uses", weight: 1 });
    });
    if (o.showFiles) {
      const extra = data.links.filter((l) => l.kind === "about" && topics.includes(idOf(l.source)));
      extra.forEach((l, i) => {
        const n = byId.get(idOf(l.target));
        if (!n || visible.has(n.id)) return;
        const p = ring(topics.length + i, extra.length, r);
        nodes.push({ ...n, bx: p.x, by: p.y, bz: p.z, parent: idOf(l.source), showLabel: false });
        visible.add(n.id);
        out.push({ source: idOf(l.source), target: n.id, kind: "about", weight: 1 });
      });
    }
  }
  return { nodes, links: out, fileCount: shown.length, totalFiles: files.length };
}

/**
 * An opened course's files lie on a sheet facing the camera, each name to the
 * right of its point. Nudge points apart up and down until no two names
 * overlap (deterministic, a few passes; sizes are in the brain's unit space).
 */
export function untangleLabels(files: BrainNode[], longX = true) {
  const CHAR = 0.0085; // width of one label character
  const LINE = 0.03; // a label line plus breathing room
  const across = (n: BrainNode) => (longX ? n.bx : -n.bz); // left-to-right on screen
  const before = files.reduce((a, n) => a + n.by, 0) / (files.length || 1);
  // Top to bottom (screen up is +y): each name drops just below any name above it that it would collide with.
  const placed: BrainNode[] = [];
  for (const n of [...files].sort((a, b) => b.by - a.by || (a.id < b.id ? -1 : 1))) {
    let y = n.by;
    for (const p of placed) {
      const overlapX = across(n) < across(p) + p.label.length * CHAR + 0.02 && across(p) < across(n) + n.label.length * CHAR + 0.02;
      if (overlapX && y > p.by - LINE) y = p.by - LINE;
    }
    n.by = y;
    placed.push(n);
  }
  // Keep the group centred where it was.
  const shift = before - files.reduce((a, n) => a + n.by, 0) / (files.length || 1);
  for (const n of files) n.by += shift;
}
