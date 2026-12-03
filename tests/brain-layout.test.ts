import { describe, expect, it } from "vitest";
import { layoutBrain, seeded, type BrainShape } from "@/lib/brain-layout";
import { brainGraph } from "@/lib/brain-graph";
import { buildHierarchy, type HLink, type HNode } from "@/lib/map-hierarchy";

/** A stand-in brain: points on an ellipsoid, regions as front-to-back bands along x (like the real one). */
function fakeShape(n = 4000): BrainShape {
  const r = seeded("shape");
  const surface = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const u = r() * 2 - 1;
    const t = r() * Math.PI * 2;
    const s = Math.sqrt(1 - u * u);
    surface.set([0.5 * s * Math.cos(t), 0.35 * u, 0.4 * s * Math.sin(t)], i * 3);
  }
  const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => surface[a * 3] - surface[b * 3]);
  return {
    surface,
    outer: new Uint8Array(n).fill(1),
    longX: true,
    regions(count) {
      const out: number[][] = Array.from({ length: count }, () => []);
      order.forEach((idx, k) => out[Math.min(count - 1, Math.floor((k / n) * count))].push(idx));
      return out;
    },
  };
}

const course = (id: string, label: string): HNode => ({ id: `c:${id}`, type: "course", label, courseId: id, href: `/courses/${id}`, size: 14 });
const file = (id: string, cid: string, label: string, createdAt: string): HNode => ({ id: `d:${id}`, type: "document", label, courseId: cid, href: `/documents/${id}`, size: 4, createdAt });
const topic = (id: string, cid: string): HNode => ({ id: `t:${id}`, type: "topic", label: `Concept ${id}`, courseId: cid, href: "", size: 5 });

// BIO: 3 files (Lecture 3 holds 30 concepts); CHEM: 2 files; LAW: a course with no files yet.
function vault() {
  const nodes: HNode[] = [course("bio", "BIO 101"), course("chem", "CHEM 110"), course("law", "LAW 101")];
  const links: HLink[] = [];
  nodes.push(file("l1", "bio", "Lecture 1", "2026-09-01"), file("l3", "bio", "Lecture 3", "2026-09-15"), file("l10", "bio", "Lecture 10", "2026-11-01"));
  nodes.push(file("c1", "chem", "Week 1", "2026-09-03"), file("c2", "chem", "Week 2", "2026-09-10"));
  for (let i = 0; i < 30; i++) {
    nodes.push(topic(`b${i}`, "bio"));
    links.push({ source: "d:l3", target: `t:b${i}`, kind: "uses" });
  }
  nodes.push(topic("k1", "chem"));
  links.push({ source: "d:c1", target: "t:k1", kind: "uses" });
  nodes.push(topic("k2", "chem"));
  links.push({ source: "d:c2", target: "t:k2", kind: "uses" });
  // Real relationships: a BIO concept is related to a CHEM concept (across courses), and two CHEM concepts to each other.
  links.push({ source: "t:b0", target: "t:k1", kind: "related", crossCourse: true, strength: 0.8 });
  links.push({ source: "t:k1", target: "t:k2", kind: "related", strength: 0.7 });
  nodes.push({ id: "n:1", type: "note", label: "Photosynthesis note", courseId: "bio", href: "/notes?id=1", size: 4 });
  links.push({ source: "t:b1", target: "n:1", kind: "about" });
  return { nodes, links };
}
const order = ["c:bio", "c:chem", "c:law"];
const fileList = (nodes: HNode[]) => nodes.filter((n) => n.type === "document").map((n) => ({ id: n.id, courseId: `c:${n.courseId}`, createdAt: n.createdAt }));

describe("brain layout from real files", () => {
  const shape = fakeShape();
  it("gives exactly one spot per uploaded file, and none to an empty course", () => {
    const { nodes } = vault();
    const p = layoutBrain(shape, order, fileList(nodes));
    expect(p.files.size).toBe(5);
    expect([...p.files.keys()].sort()).toEqual(["d:c1", "d:c2", "d:l1", "d:l10", "d:l3"]);
    expect(p.courses.has("c:law")).toBe(true); // its label still shows, its region stays empty
  });

  it("is stable: same files, same spots; a newer file never moves older ones", () => {
    const { nodes } = vault();
    const a = layoutBrain(shape, order, fileList(nodes));
    const b = layoutBrain(shape, order, fileList(nodes));
    expect([...b.files]).toEqual([...a.files]);
    const more = [...fileList(nodes), { id: "d:l11", courseId: "c:bio", createdAt: "2026-11-20" }];
    const c = layoutBrain(shape, order, more);
    for (const [id, spot] of a.files) expect(c.files.get(id)).toEqual(spot);
    expect(c.files.size).toBe(6);
  });

  it("keeps each course in its own region and spaces files apart", () => {
    const many = Array.from({ length: 40 }, (_, i) => ({ id: `d:f${i}`, courseId: i % 2 ? "c:bio" : "c:chem", createdAt: `2026-09-${String((i % 28) + 1).padStart(2, "0")}` }));
    const p = layoutBrain(shape, order, many);
    const xs = (cid: string) => many.filter((f) => f.courseId === cid).map((f) => p.files.get(f.id)!.x);
    // BIO's band comes before CHEM's along the brain's length.
    expect(Math.max(...xs("c:bio"))).toBeLessThanOrEqual(Math.min(...xs("c:chem")) + 0.02);
    const spots = [...p.files.values()];
    let closest = Infinity;
    for (let i = 0; i < spots.length; i++) for (let j = i + 1; j < spots.length; j++) closest = Math.min(closest, Math.hypot(spots[i].x - spots[j].x, spots[i].y - spots[j].y, spots[i].z - spots[j].z));
    expect(closest).toBeGreaterThan(0.01);
  });

  it("does not depend on which courses are shown (the full course list sets the regions)", () => {
    const { nodes } = vault();
    const all = layoutBrain(shape, order, fileList(nodes));
    const bioOnly = layoutBrain(shape, order, fileList(nodes).filter((f) => f.courseId === "c:bio"));
    for (const id of ["d:l1", "d:l3", "d:l10"]) expect(bioOnly.files.get(id)).toEqual(all.files.get(id));
  });
});

describe("what Brain draws", () => {
  const shape = fakeShape();
  const data = vault();
  const h = buildHierarchy(data.nodes, data.links);
  const place = layoutBrain(shape, order, fileList(data.nodes));
  const base = { filter: "all" as const, showFiles: true };

  it("draws one point per file and no concepts, headings or filler", () => {
    const g = brainGraph(data, h, place, base);
    const pts = g.nodes.filter((n) => n.type === "document");
    expect(pts.length).toBe(5);
    expect(g.nodes.filter((n) => n.type === "topic" || n.type === "note")).toEqual([]);
    expect(g.nodes.filter((n) => n.type === "course").map((n) => n.label)).toEqual(["BIO 101", "CHEM 110", "LAW 101"]);
    // Lecture 3 is one point that knows it holds 30 concepts.
    expect(pts.find((n) => n.id === "d:l3")!.sub).toBe("30 concepts");
    expect(g.fileCount).toBe(5);
  });

  it("an empty vault draws no file points", () => {
    const empty = { nodes: [course("bio", "BIO 101")], links: [] };
    const g = brainGraph(empty, buildHierarchy(empty.nodes, empty.links), layoutBrain(shape, ["c:bio"], []), base);
    expect(g.nodes.filter((n) => n.type === "document")).toEqual([]);
    expect(g.totalFiles).toBe(0);
  });

  it("only links files that real related concepts connect (closeness is not a link)", () => {
    const g = brainGraph(data, h, place, base);
    const pairs = g.links.map((l) => [l.source, l.target].sort().join("–")).sort();
    expect(pairs).toEqual(["d:c1–d:c2", "d:c1–d:l3"]);
    expect(g.links.find((l) => [l.source, l.target].includes("d:l3"))!.crossCourse).toBe(true);
  });

  it("filters: across courses, connected, isolated", () => {
    const ids = (f: "across" | "connected" | "isolated") => brainGraph(data, h, place, { ...base, filter: f }).nodes.filter((n) => n.type === "document").map((n) => n.id).sort();
    expect(ids("across")).toEqual(["d:c1", "d:l3"]);
    expect(ids("connected")).toEqual(["d:c1", "d:c2", "d:l3"]);
    expect(ids("isolated")).toEqual(["d:l1", "d:l10"]);
  });

  it("filters never move a file", () => {
    const all = brainGraph(data, h, place, base).nodes.find((n) => n.id === "d:l3")!;
    const across = brainGraph(data, h, place, { ...base, filter: "across" }).nodes.find((n) => n.id === "d:l3")!;
    expect([across.bx, across.by, across.bz]).toEqual([all.bx, all.by, all.bz]);
  });

  it("opening a course spreads its files and names them; others stay put and unnamed", () => {
    const many = { nodes: [...data.nodes], links: data.links };
    for (let i = 0; i < 12; i++) many.nodes.push(file(`x${i}`, "chem", `Extra ${i}`, "2026-10-01"));
    const hm = buildHierarchy(many.nodes, many.links);
    const pm = layoutBrain(shape, order, fileList(many.nodes));
    const closed = brainGraph(many, hm, pm, base);
    const open = brainGraph(many, hm, pm, { ...base, focusCourse: "c:bio" });
    const get = (g: typeof open, id: string) => g.nodes.find((n) => n.id === id)!;
    expect(get(closed, "d:l3").showLabel).toBe(false);
    expect(get(open, "d:l3").showLabel).toBe(true);
    expect(get(open, "d:c1").showLabel).toBe(false);
    expect(get(open, "d:c1").bx).toBe(get(closed, "d:c1").bx);
    const centre = pm.centres.get("c:bio")!;
    const dist = (n: { bx: number; by: number; bz: number }) => Math.hypot(n.bx - centre.x, n.by - centre.y, n.bz - centre.z);
    expect(dist(get(open, "d:l3"))).toBeGreaterThan(dist(get(closed, "d:l3")));
  });

  it("shows a file's concepts only when asked, linked to that file", () => {
    const g = brainGraph(data, h, place, { ...base, revealed: "d:l3" });
    expect(g.nodes.filter((n) => n.type === "topic").length).toBe(30);
    expect(g.links.filter((l) => l.kind === "uses").every((l) => l.source === "d:l3")).toBe(true);
    // With "Files & notes" on, the note made from one of its concepts hangs off that concept.
    expect(g.nodes.some((n) => n.id === "n:1")).toBe(true);
    const off = brainGraph(data, h, place, { ...base, showFiles: false, revealed: "d:l3" });
    expect(off.nodes.some((n) => n.id === "n:1")).toBe(false);
  });

  it("timeline: shows only files added up to a date, in their usual spots", () => {
    const g = brainGraph(data, h, place, { ...base, until: "2026-09-10" });
    expect(g.nodes.filter((n) => n.type === "document").map((n) => n.id).sort()).toEqual(["d:c1", "d:c2", "d:l1"]);
    expect(g.nodes.find((n) => n.id === "d:l1")!.bx).toBe(brainGraph(data, h, place, base).nodes.find((n) => n.id === "d:l1")!.bx);
  });
});

describe("readable names when a course is opened", () => {
  it("no two file names overlap after untangling", async () => {
    const { untangleLabels } = await import("@/lib/brain-graph");
    const files = Array.from({ length: 16 }, (_, i) => ({ id: `d:${i}`, type: "document" as const, label: `BIO 101 Lecture ${i + 1}`, courseId: "bio", href: "", size: 4, bx: (i % 3) * 0.02, by: 0.1 + (i % 5) * 0.004, bz: 0.42 }));
    untangleLabels(files);
    for (let i = 0; i < files.length; i++)
      for (let j = i + 1; j < files.length; j++) {
        const a = files[i], b = files[j];
        const overlapX = a.bx < b.bx + b.label.length * 0.0085 + 0.02 && b.bx < a.bx + a.label.length * 0.0085 + 0.02;
        if (overlapX) expect(Math.abs(a.by - b.by)).toBeGreaterThanOrEqual(0.0299);
      }
  });
});
