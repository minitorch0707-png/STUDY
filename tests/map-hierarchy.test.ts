import { describe, expect, it } from "vitest";
import { buildHierarchy, pathTo, viewGraph, type HLink, type HNode } from "@/lib/map-hierarchy";

const course = (id: string, label: string): HNode => ({ id: `c:${id}`, type: "course", label, courseId: id, href: "", size: 14 });
const doc = (id: string, cid: string, label: string): HNode => ({ id: `d:${id}`, type: "document", label, courseId: cid, href: "", size: 4 });
const topic = (id: string, cid: string): HNode => ({ id: `t:${id}`, type: "topic", label: id, courseId: cid, href: "", size: 5 });

// BIO: Lecture 3 has 30 concepts, Lecture 10 has 2; LAW: one lecture with 1 concept, linked across courses.
const nodes: HNode[] = [course("bio", "BIO 101"), course("law", "LAW 101"), doc("l3", "bio", "Lecture 3"), doc("l10", "bio", "Lecture 10"), doc("lw", "law", "Week 1")];
const links: HLink[] = [];
for (let i = 0; i < 30; i++) {
  nodes.push(topic(`b${i}`, "bio"));
  links.push({ source: "d:l3", target: `t:b${i}`, kind: "uses" });
}
nodes.push(topic("x1", "bio"), topic("x2", "bio"), topic("m1", "law"));
links.push({ source: "d:l10", target: "t:x1", kind: "uses" }, { source: "d:l10", target: "t:x2", kind: "uses" }, { source: "d:lw", target: "t:m1", kind: "uses" });
links.push({ source: "t:b0", target: "t:m1", kind: "related", crossCourse: true }, { source: "t:b1", target: "t:b2", kind: "related" });

const h = buildHierarchy(nodes, links);
const all = { keepTopic: () => true, keepLink: () => true, showFiles: false };

describe("map hierarchy", () => {
  it("starts with one node per course and keeps the cross-course link between them", () => {
    const v = viewGraph({ nodes, links }, h, { courses: new Set(), lectures: new Set() }, all);
    expect(v.nodes.map((n) => n.id)).toEqual(["c:bio", "c:law"]);
    expect(v.nodes[0].sub).toBe("2 lectures, 32 concepts");
    expect(v.links).toEqual([expect.objectContaining({ source: "c:bio", target: "c:law", kind: "related", crossCourse: true })]);
  });
  it("opens a course into lectures (Lecture 3 before Lecture 10), each as one node with its concept count", () => {
    const v = viewGraph({ nodes, links }, h, { courses: new Set(["c:bio"]), lectures: new Set() }, all);
    const lectures = v.nodes.filter((n) => n.type === "lecture");
    expect(lectures.map((n) => [n.label, n.sub])).toEqual([["Lecture 3", "30 concepts"], ["Lecture 10", "2 concepts"]]);
    expect(v.links.some((l) => l.source === "d:l3" && l.target === "c:law" && l.crossCourse) || v.links.some((l) => l.target === "d:l3" && l.source === "c:law")).toBe(true);
  });
  it("opens a lecture into its concepts and keeps links between concepts", () => {
    const v = viewGraph({ nodes, links }, h, { courses: new Set(["c:bio"]), lectures: new Set(["d:l3"]) }, all);
    expect(v.nodes.filter((n) => n.type === "topic")).toHaveLength(30);
    expect(v.links.some((l) => l.kind === "related" && [l.source, l.target].sort().join() === "t:b1,t:b2")).toBe(true);
  });
  it("applies filters to the underlying concepts, so empty lectures disappear", () => {
    const v = viewGraph({ nodes, links }, h, { courses: new Set(["c:bio"]), lectures: new Set() }, { ...all, keepTopic: (id) => id === "t:x1" });
    expect(v.nodes.filter((n) => n.type === "lecture").map((n) => n.label)).toEqual(["Lecture 10"]);
  });
  it("knows what to open so search can reach a collapsed concept", () => {
    expect(pathTo("t:b7", h)).toEqual({ course: "c:bio", lecture: "d:l3" });
    expect(pathTo("d:l10", h)).toEqual({ course: "c:bio", lecture: undefined });
  });
});
