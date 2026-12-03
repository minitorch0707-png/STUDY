"use client";

import { useEffect, useRef } from "react";
import ForceGraph3D, { type ForceGraphMethods } from "react-force-graph-3d";
import * as THREE from "three";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { GalaxyLayer, glowDot, loadBrainShape } from "./galaxy";
import SpriteText from "three-spritetext";
import { forceX, forceY, forceZ } from "d3-force-3d";

/**
 * The knowledge map as a 3D space (three.js via react-force-graph-3d, MIT):
 * each course a coloured nebula of dust on pure black, glowing nodes with thin
 * links, and a "Brain" morph that flies the dust and nodes onto LectureLab's
 * own Blender brain, one region per course. Nodes and links stay live and
 * clickable in both. Orbit controls never drift on their own.
 */
type Node = { id: string; type: string; label: string; size: number; sub?: string; courseId?: string | null; x?: number; y?: number; z?: number; fx?: number; fy?: number; fz?: number; count?: number };
const rgba = (hex: string, a: number) => {
  const n = parseInt(hex.replace("#", ""), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
};

export default function Graph3D(
  props: Record<string, unknown> & { colorOf: (n: Node) => string; onSelect: (n: Node) => void; focusId?: string | null; litIds?: string[] | null; pulseId?: string | null; highlight?: string; courseColors?: Record<string, string>; morph?: "galaxy" | "brain"; reduceMotion?: boolean; width: number; height: number },
) {
  const { colorOf, onSelect, focusId, litIds, pulseId, highlight = "#62e3ff", courseColors = {}, morph = "galaxy", reduceMotion, ...rest } = props;
  const courseColor = (n: Node) => courseColors[n.type === "course" ? n.id : `c:${n.courseId}`] ?? colorOf(n);
  const lit = litIds ? new Set(litIds) : null;
  // Fly to a node and stop at a distance that fits its level (a whole course, a lecture, one concept).
  function fly(node: Node) {
    const dist = node.type === "course" ? 320 : node.type === "lecture" ? 210 : 120;
    const len = Math.hypot(node.x || 0, node.y || 0, node.z || 0) || 1;
    const dir = len < 1 ? { x: 0, y: 0, z: 1 } : { x: (node.x || 0) / len, y: (node.y || 0) / len, z: (node.z || 0) / len };
    ref.current?.cameraPosition({ x: (node.x || 0) + dir.x * dist, y: (node.y || 0) + dir.y * dist, z: (node.z || 0) + dir.z * dist + (len < 1 ? 0 : dist * 0.25) }, node as never, reduceMotion ? 0 : 1100);
  }
  const ref = useRef<ForceGraphMethods | undefined>(undefined);
  const framed = useRef(false);

  // Bloom glow + star field (added once the scene exists).
  useEffect(() => {
    const fg = ref.current;
    if (!fg) return;
    const n = ((rest.graphData as { nodes: Node[] }).nodes ?? []).length;
    // Gentle glow: a high threshold so only node cores bloom, weaker in big vaults.
    const bloom = new UnrealBloomPass(new THREE.Vector2(props.width, props.height), n > 150 ? 0.75 : 0.95, 0.55, 0.18);
    fg.postProcessingComposer().addPass(bloom);
    // Spread nodes apart so clusters stay readable.
    const charge = fg.d3Force("charge") as unknown as { strength?: (v: number) => void; distanceMax?: (v: number) => void } | undefined;
    // Breathing room: courses far apart, lectures around their course, concepts close to their lecture.
    (charge as unknown as { strength?: (f: (n: Node) => number) => void } | undefined)?.strength?.((x: Node) => (x.type === "course" ? -480 : x.type === "lecture" ? -160 : -45));
    charge?.distanceMax?.(900);
    // A soft pull to the middle keeps unconnected courses in view.
    fg.d3Force("x", forceX(0).strength(0.06) as never);
    fg.d3Force("y", forceY(0).strength(0.06) as never);
    fg.d3Force("z", forceZ(0).strength(0.06) as never);
    const link = fg.d3Force("link") as unknown as { distance?: (f: (l: { kind?: string; source?: Node }) => number) => void } | undefined;
    link?.distance?.((l) => (l.kind === "related" ? (l.source?.type === "topic" ? 70 : 170) : l.source?.type === "course" ? 90 : 38));
    // Smooth, damped orbiting; the camera only moves when the student moves it.
    const controls = fg.controls() as unknown as { enableDamping?: boolean; dampingFactor?: number; rotateSpeed?: number; zoomSpeed?: number; panSpeed?: number };
    controls.enableDamping = true;
    controls.dampingFactor = 0.12;
    controls.rotateSpeed = 0.6;
    controls.zoomSpeed = 0.8;
    const starGeo = new THREE.BufferGeometry();
    const pts: number[] = [];
    for (let i = 0; i < 2500; i++) {
      const r = 1200 + Math.random() * 1800;
      const t = Math.random() * Math.PI * 2;
      const p = Math.acos(2 * Math.random() - 1);
      pts.push(r * Math.sin(p) * Math.cos(t), r * Math.sin(p) * Math.sin(t), r * Math.cos(p));
    }
    starGeo.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
    const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xcaced4, size: 1.6, sizeAttenuation: true, transparent: true, opacity: 0.45 }));
    fg.scene().add(stars);
    return () => {
      fg.postProcessingComposer().removePass(bloom);
      fg.scene().remove(stars);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The galaxy: one dust nebula per course, following its course node; "Brain" morphs it onto the brain.
  const layer = useRef<GalaxyLayer | null>(null);
  const morphState = useRef<{ t: number; target: number; scale: number; cam?: { x: number; y: number; z: number }; look?: { x: number; y: number; z: number } }>({ t: 0, target: 0, scale: 220 });
  const courseKey = ((rest.graphData as { nodes: Node[] }).nodes ?? []).filter((n) => n.type === "course").map((n) => `${n.id}:${n.count ?? 0}`).join("|");
  useEffect(() => {
    const fg = ref.current;
    if (!fg) return;
    const g = new GalaxyLayer(((rest.graphData as { nodes: Node[] }).nodes ?? []).length > 150 ? 11000 : 16000);
    layer.current = g;
    fg.scene().add(g.group);
    let cancelled = false;
    const courses = () => ((rest.graphData as { nodes: Node[] }).nodes ?? []).filter((n) => n.type === "course").map((n) => ({ id: n.courseId ?? n.id.slice(2), color: courseColors[n.id] ?? "#a0b0f4", weight: n.count ?? 10 }));
    g.setCourses(courses(), null);
    loadBrainShape()
      .then((shape) => {
        if (!cancelled) g.setCourses(courses(), shape);
      })
      .catch(() => {});
    let raf = 0;
    let last = 0;
    const loop = (time: number) => {
      const st = morphState.current;
      // A steady 2.8 s morph (instant with reduced motion), the same on fast and slow computers.
      const dt = last ? Math.min(64, time - last) : 16;
      last = time;
      const step = reduceMotion ? 1 : dt / 2800;
      st.t = st.target > st.t ? Math.min(st.target, st.t + step) : Math.max(st.target, st.t - step);
      const all = (rest.graphData as { nodes: Node[] }).nodes ?? [];
      // Nodes glide both ways on the same path; once back in the galaxy, the layout takes over again.
      if (g.pinned) {
        g.glide(all, st.t);
        if (st.target === 0 && st.t === 0) g.release(all);
      }
      // On the brain, stars shrink smoothly so the brain itself stays the picture; the detail line fades out.
      const e = st.t * st.t * (3 - 2 * st.t);
      for (const n of all) {
        const obj = (n as unknown as { __threeObj?: THREE.Object3D }).__threeObj;
        if (!obj) continue;
        obj.scale.setScalar(1 - 0.38 * e);
        const sub = obj.getObjectByName("sub");
        if (sub) sub.visible = e < 0.4;
      }
      const centres = new Map<string, { x: number; y: number; z: number }>();
      for (const n of (rest.graphData as { nodes: Node[] }).nodes ?? []) if (n.type === "course") centres.set(n.courseId ?? n.id.slice(2), { x: n.x ?? 0, y: n.y ?? 0, z: n.z ?? 0 });
      g.update(centres, st.t, st.scale, reduceMotion ? 0 : time);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      fg.scene().remove(g.group);
      g.dispose();
      layer.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [courseKey]);

  // Morph: pin every visible node to a spot in its course's brain region (and release it again).
  useEffect(() => {
    const fg = ref.current;
    const g = layer.current;
    if (!fg || !g) return;
    const nodes = (rest.graphData as { nodes: Node[] }).nodes ?? [];
    const order = nodes.filter((n) => n.type === "course").map((n) => n.courseId ?? n.id.slice(2));
    const st = morphState.current;
    type Cam = { x: number; y: number; z: number };
    const api = fg as unknown as { cameraPosition: (p?: Cam, l?: Cam, ms?: number) => Cam; controls: () => { target?: Cam } };
    if (morph === "brain") {
      // Remember the galaxy view, to fly back to it exactly.
      if (st.target === 0) {
        st.cam = { ...api.cameraPosition() };
        const tg = api.controls()?.target;
        st.look = tg ? { x: tg.x, y: tg.y, z: tg.z } : { x: 0, y: 0, z: 0 };
      }
      const spread = nodes.length ? Math.max(...nodes.map((n) => Math.hypot(n.x || 0, n.y || 0, n.z || 0))) : 200;
      st.scale = Math.max(160, Math.min(420, spread * 0.9));
      loadBrainShape()
        .then(() => {
          g.pinToBrain(nodes, order, st.scale);
          st.target = 1;
          (fg as unknown as { d3ReheatSimulation: () => void }).d3ReheatSimulation(); // keeps nodes drawn while they glide
          fg.cameraPosition(g.sideView(st.scale), { x: 0, y: st.scale * 0.05, z: 0 }, reduceMotion ? 0 : 2800);
        })
        .catch(() => {});
    } else {
      st.target = 0;
      (fg as unknown as { d3ReheatSimulation: () => void }).d3ReheatSimulation(); // keeps nodes drawn while they glide back
      if (st.cam) api.cameraPosition(st.cam, st.look, reduceMotion ? 0 : 2800);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [morph, courseKey]);

  // One brief pulse down a newly opened lecture's visible links.
  useEffect(() => {
    if (!pulseId || reduceMotion) return;
    const id = pulseId.split("@")[0];
    const t = setTimeout(() => {
      const fg = ref.current as unknown as { emitParticle?: (l: object) => void } | undefined;
      const links = (rest.graphData as { links: { source: Node | string; target: Node | string }[] }).links ?? [];
      for (const l of links) {
        const a = typeof l.source === "string" ? l.source : l.source.id;
        const b = typeof l.target === "string" ? l.target : l.target.id;
        if (a === id || b === id) fg?.emitParticle?.(l);
      }
    }, 600);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pulseId]);

  // When the view changes (a course opened or closed) and nothing is selected, frame everything again.
  const nodeCount = ((rest.graphData as { nodes: Node[] }).nodes ?? []).length;
  useEffect(() => {
    if (focusId) return;
    const t = setTimeout(() => ref.current?.zoomToFit(reduceMotion ? 0 : 900, 40), 1400);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nodeCount]);

  // Fly to a node chosen outside the canvas (search, side panel).
  useEffect(() => {
    if (!focusId) return;
    const data = rest.graphData as { nodes: Node[] };
    const n = data.nodes.find((x) => x.id === focusId);
    if (n && n.x !== undefined) fly(n);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusId]);



  return (
    <ForceGraph3D
      ref={ref as never}
      {...(rest as object)}
      backgroundColor="#000000"
      nodeLabel={(n: object) => `${(n as Node).label}`}
      showNavInfo={false}
      nodeThreeObject={(n: object) => {
        const node = n as Node;
        const active = node.id === focusId;
        const dim = lit !== null && !lit.has(node.id);
        const color = active ? highlight : courseColor(node);
        const group = new THREE.Group();
        const base = node.type === "course" ? 9 : node.type === "lecture" ? 5.5 : node.type === "topic" ? 3.4 : 2.6;
        // A coloured halo and a white-hot core: bright points, like stars, never solid balls.
        const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowDot(), color, transparent: true, opacity: dim ? 0.12 : active ? 1 : 0.9, depthWrite: false, blending: THREE.AdditiveBlending }));
        halo.scale.setScalar(base * (active ? 4.2 : 3.4));
        group.add(halo);
        const core = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowDot(), color: 0xffffff, transparent: true, opacity: dim ? 0.15 : 1, depthWrite: false, blending: THREE.AdditiveBlending }));
        core.scale.setScalar(base * 1.1);
        group.add(core);
        const count = ((rest.graphData as { nodes: Node[] }).nodes ?? []).length;
        if (!dim && (node.type === "course" || node.type === "lecture" || (node.type === "topic" && count <= 70) || active)) {
          const big = node.type === "course";
          const label = new SpriteText(node.label.length > 30 ? node.label.slice(0, 28) + "…" : node.label, big ? 7 : node.type === "lecture" ? 5 : 4, active ? highlight : "rgba(244,241,237,0.92)");
          label.fontWeight = big ? "600" : "500";
          label.fontFace = "Wix Madefor Text Variable, system-ui, sans-serif";
          label.position.set(base * 1.6 + 2, 0, 0);
          (label as unknown as { center: THREE.Vector2 }).center.set(0, 0.5);
          group.add(label);
          if (node.sub) {
            const sub = new SpriteText(node.sub, big ? 4.2 : 3.4, "rgba(202,206,212,0.8)");
            sub.fontFace = "Wix Madefor Text Variable, system-ui, sans-serif";
            sub.name = "sub";
            sub.position.set(base * 1.6 + 2, big ? -7 : -5, 0);
            (sub as unknown as { center: THREE.Vector2 }).center.set(0, 0.5);
            group.add(sub);
          }
        }
        return group;
      }}
      linkColor={(l: object) => {
        const link = l as { source: Node | string; target: Node | string };
        const src = typeof link.source === "object" ? link.source : null;
        const tgt = typeof link.target === "object" ? link.target : null;
        if (lit && src && tgt) return lit.has(src.id) && lit.has(tgt.id) && (src.id === focusId || tgt.id === focusId) ? highlight : "rgba(120,135,190,0.05)";
        return src ? rgba(courseColor(src), 0.32) : "rgba(160,176,244,0.2)";
      }}
      linkWidth={0}
      linkOpacity={0.7}
      linkDirectionalParticleWidth={2.6}
      linkDirectionalParticleSpeed={0.014}
      linkDirectionalParticleColor={() => highlight}
      onEngineStop={() => {
        if (!framed.current) {
          framed.current = true;
          ref.current?.zoomToFit(800, 40);
        }
      }}
      onNodeClick={(n: object) => (rest.onNodeClick as ((n: object) => void) | undefined)?.(n)}
    />
  );
}
