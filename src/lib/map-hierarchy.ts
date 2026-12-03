/**
 * Knowledge map hierarchy: courses → lectures → concepts.
 *
 * The underlying data stays the same (every topic, every related link); this
 * decides what is *shown*. A collapsed course is one node ("BIO 101, 3
 * lectures"); an open course shows its lectures ("Lecture 3, 30 concepts");
 * an open lecture shows its concepts. Links between hidden nodes are carried
 * up to whatever is visible, so cross-course links never disappear.
 */
export type HNodeType = "course" | "lecture" | "topic" | "document" | "recording" | "note" | "deck";
export interface HNode {
  id: string;
  type: HNodeType;
  label: string;
  courseId: string | null;
  href: string;
  size: number;
  status?: string;
  detail?: string;
  color?: string;
  createdAt?: string | null;
}
export interface HLink {
  source: string | { id: string };
  target: string | { id: string };
  kind: "contains" | "uses" | "about" | "related";
  strength?: number;
  crossCourse?: boolean;
}
export interface ViewNode extends HNode {
  /** Second line of the label: "3 lectures, 30 concepts". */
  sub?: string;
  /** Concepts inside a collapsed course or lecture. */
  count?: number;
  /** For lectures and concepts: the course they belong to; for concepts: their lecture. */
  parent?: string;
}
export interface ViewLink {
  source: string;
  target: string;
  kind: HLink["kind"];
  strength?: number;
  crossCourse?: boolean;
  /** How many underlying topic links this one stands for. */
  weight: number;
}

const idOf = (x: string | { id: string }) => (typeof x === "string" ? x : x.id);
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export interface Hierarchy {
  /** topic id → lecture id ("d:<doc>" or "o:<course>" for topics with no lecture file) */
  lectureOf: Map<string, string>;
  /** lecture id → its topics (in data order) */
  topicsOf: Map<string, string[]>;
  /** course id ("c:<id>") → its lectures */
  lecturesOf: Map<string, string[]>;
  courseOfLecture: Map<string, string>;
  lectureLabel: Map<string, string>;
}

/** Work out which lecture each topic belongs to (its first source file). */
export function buildHierarchy(nodes: HNode[], links: HLink[]): Hierarchy {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const lectureOf = new Map<string, string>();
  for (const l of links) {
    if (l.kind !== "uses") continue;
    const doc = idOf(l.source);
    const topic = idOf(l.target);
    const dt = byId.get(doc)?.type;
    if ((dt === "document" || dt === "recording") && byId.get(topic)?.type === "topic" && !lectureOf.has(topic)) lectureOf.set(topic, doc);
  }
  const topicsOf = new Map<string, string[]>();
  const lecturesOf = new Map<string, string[]>();
  const courseOfLecture = new Map<string, string>();
  const lectureLabel = new Map<string, string>();
  for (const n of nodes) {
    if (n.type !== "topic") continue;
    const course = `c:${n.courseId}`;
    const lec = lectureOf.get(n.id) ?? `o:${n.courseId}`;
    lectureOf.set(n.id, lec);
    if (!topicsOf.has(lec)) {
      topicsOf.set(lec, []);
      lecturesOf.set(course, [...(lecturesOf.get(course) ?? []), lec]);
      courseOfLecture.set(lec, course);
      lectureLabel.set(lec, lec.startsWith("o:") ? "Other topics" : (byId.get(lec)?.label ?? "Lecture"));
    }
    topicsOf.get(lec)!.push(n.id);
  }
  const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
  for (const [c, lecs] of lecturesOf) lecturesOf.set(c, [...lecs].sort((a, b) => (a.startsWith("o:") ? 1 : b.startsWith("o:") ? -1 : collator.compare(lectureLabel.get(a)!, lectureLabel.get(b)!))));
  return { lectureOf, topicsOf, lecturesOf, courseOfLecture, lectureLabel };
}

/**
 * The visible graph for the current open/closed state.
 * `keepTopic` applies the filters (across courses, connected, isolated) to the
 * underlying topics first; a lecture or course with nothing left is hidden.
 */
export function viewGraph(
  data: { nodes: HNode[]; links: HLink[] },
  h: Hierarchy,
  open: { courses: Set<string>; lectures: Set<string> },
  opts: { keepTopic: (id: string) => boolean; keepLink: (l: HLink) => boolean; showFiles: boolean },
) {
  const byId = new Map(data.nodes.map((n) => [n.id, n]));
  const nodes: ViewNode[] = [];
  const rep = new Map<string, string>(); // topic id → the visible node standing for it
  for (const course of data.nodes.filter((n) => n.type === "course")) {
    const lecs = (h.lecturesOf.get(course.id) ?? []).map((l) => ({ id: l, topics: (h.topicsOf.get(l) ?? []).filter(opts.keepTopic) })).filter((l) => l.topics.length);
    const concepts = lecs.reduce((a, l) => a + l.topics.length, 0);
    const realLectures = lecs.filter((l) => !l.id.startsWith("o:")).length;
    nodes.push({ ...course, count: concepts, sub: open.courses.has(course.id) ? undefined : [realLectures ? plural(realLectures, "lecture") : null, plural(concepts, "concept")].filter(Boolean).join(", ") });
    if (!open.courses.has(course.id)) {
      for (const l of lecs) for (const t of l.topics) rep.set(t, course.id);
      continue;
    }
    for (const l of lecs) {
      const isOpen = open.lectures.has(l.id);
      nodes.push({
        id: l.id,
        type: "lecture",
        label: h.lectureLabel.get(l.id) ?? "Lecture",
        courseId: course.courseId,
        href: l.id.startsWith("d:") ? `/documents/${l.id.slice(2)}` : `/courses/${course.courseId}`,
        size: Math.min(12, 5 + Math.sqrt(l.topics.length) * 1.4),
        count: l.topics.length,
        sub: isOpen ? undefined : plural(l.topics.length, "concept"),
        parent: course.id,
      });
      for (const t of l.topics) {
        if (!isOpen) {
          rep.set(t, l.id);
          continue;
        }
        nodes.push({ ...(byId.get(t) as HNode), parent: l.id });
        rep.set(t, t);
      }
    }
  }
  const visible = new Set(nodes.map((n) => n.id));
  const links = new Map<string, ViewLink>();
  const put = (a: string, b: string, kind: HLink["kind"], extra: Partial<ViewLink> = {}) => {
    if (a === b) return;
    const key = kind === "related" ? [a, b].sort().join("|") + "|r" : `${a}|${b}|${kind}`;
    const prev = links.get(key);
    if (prev) {
      prev.weight++;
      prev.crossCourse = prev.crossCourse || extra.crossCourse;
      prev.strength = Math.max(prev.strength ?? 0, extra.strength ?? 0);
    } else links.set(key, { source: a, target: b, kind, weight: 1, ...extra });
  };
  for (const n of nodes) {
    if (n.type === "lecture") put(n.parent!, n.id, "contains");
    if (n.type === "topic") put(n.parent!, n.id, "contains");
  }
  for (const l of data.links) {
    if (l.kind !== "related" || !opts.keepLink(l)) continue;
    const a = rep.get(idOf(l.source));
    const b = rep.get(idOf(l.target));
    if (a && b) put(a, b, "related", { crossCourse: l.crossCourse, strength: l.strength });
  }
  // Notes and flashcard decks hang off concepts that are on screen.
  if (opts.showFiles)
    for (const l of data.links) {
      if (l.kind !== "about") continue;
      const from = idOf(l.source);
      const to = byId.get(idOf(l.target));
      if (to && visible.has(from) && byId.get(from)?.type === "topic") {
        if (!visible.has(to.id)) {
          nodes.push({ ...to, parent: from });
          visible.add(to.id);
        }
        put(from, to.id, "about");
      }
    }
  return { nodes, links: [...links.values()] };
}

/** Which course and lecture to open so a concept is on screen (search can reach collapsed concepts). */
export function pathTo(id: string, h: Hierarchy): { course?: string; lecture?: string } {
  const lecture = h.lectureOf.get(id) ?? (h.courseOfLecture.has(id) ? id : undefined);
  const course = lecture ? h.courseOfLecture.get(lecture) : id.startsWith("c:") ? id : undefined;
  return { course, lecture: lecture && lecture !== id ? lecture : undefined };
}
