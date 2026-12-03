"use client";

import { useCallback, useEffect, useRef } from "react";
import ForceGraph3D, { type ForceGraphMethods } from "react-force-graph-3d";
import * as THREE from "three";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { GalaxyLayer, glowDot, loadBrainShape } from "./galaxy";
import SpriteText from "three-spritetext";
import { forceX, forceY, forceZ } from "d3-force-3d";

/**
 * The knowledge map as a 3D space (three.js via react-force-graph-3d, MIT).
 * Galaxy: each course a coloured nebula of dust on pure black, glowing nodes
 * with thin links. Brain: the nodes are the student's real files, each held
 * at a fixed spot inside its course's region of the brain (worked out in
 * src/lib/brain-layout.ts); the dust streams in and fades away. Nodes and
 * links stay live and clickable in both. The camera never drifts on its own.
 */
type V3 = { x: number; y: number; z: number };
type Node = {
  id: string;
  type: string;
  label: string;
  size: number;
  sub?: string;
  courseId?: string | null;
  x?: number;
  y?: number;
  z?: number;
  fx?: number;
  fy?: number;
  fz?: number;
  count?: number;
  /** Brain: fixed spot in unit space. */
  bx?: number;
  by?: number;
  bz?: number;
  /** Galaxy: where this node was before Brain (to glide back to). */
  hx?: number;
  hy?: number;
  hz?: number;
  showLabel?: boolean;
};
const rgba = (hex: string, a: number) => {
  const n = parseInt(hex.replace("#", ""), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
};
/** Brain size in world units: fixed, so the brain looks the same every time it opens. */
export const BRAIN_SCALE = 260;
const MORPH_MS = 2800;
const isFile = (n: Node) => n.type === "document" || n.type === "recording";

export default function Graph3D(
  props: Record<string, unknown> & {
    colorOf: (n: Node) => string;
    focusId?: string | null;
    litIds?: string[] | null;
    pulseId?: string | null;
    highlight?: string;
    courseColors?: Record<string, string>;
    /** Every course in a stable order, with its galaxy weight (concepts), so regions and colours never shift. */
    courseInfo?: { id: string; weight: number; region: number; regions: number }[];
    morph?: "galaxy" | "brain";
    /** Brain: the middle of the opened course's region (unit space). */
    focusRegion?: V3 | null;
    /** View sliders, 1 = default. */
    glow?: number;
    dust?: number;
    spread?: number;
    reduceMotion?: boolean;
    width: number;
    height: number;
  },
) {
  const { colorOf, focusId, litIds, pulseId, highlight = "#62e3ff", courseColors = {}, courseInfo = [], morph = "galaxy", focusRegion = null, glow = 1, dust = 1, spread = 1, reduceMotion, ...rest } = props;
  const courseColor = useCallback((n: Node) => courseColors[n.type === "course" ? n.id : `c:${n.courseId}`] ?? colorOf(n), [courseColors, colorOf]);
  const litKey = litIds ? litIds.join("|") : "";
  const ref = useRef<ForceGraphMethods | undefined>(undefined);
  const framed = useRef(false);
  // The current nodes, for the animation loop (which outlives a single render).
  const dataRef = useRef(rest.graphData as { nodes: Node[] } | undefined);
  useEffect(() => {
    dataRef.current = rest.graphData as { nodes: Node[] } | undefined;
  }, [rest.graphData]);
  const nodesNow = () => (dataRef.current?.nodes ?? []) as Node[];

  // Fly to a node and stop at a distance that fits its level (a whole course, a lecture, one concept).
  function fly(node: Node) {
    const dist = node.type === "course" ? 320 : node.type === "lecture" ? 210 : 120;
    const len = Math.hypot(node.x || 0, node.y || 0, node.z || 0) || 1;
    const dir = len < 1 ? { x: 0, y: 0, z: 1 } : { x: (node.x || 0) / len, y: (node.y || 0) / len, z: (node.z || 0) / len };
    ref.current?.cameraPosition({ x: (node.x || 0) + dir.x * dist, y: (node.y || 0) + dir.y * dist, z: (node.z || 0) + dir.z * dist + (len < 1 ? 0 : dist * 0.25) }, node as never, reduceMotion ? 0 : 1100);
  }

  // Bloom glow + star field (added once the scene exists). One bloom pass for the whole scene, never per dot.
  const bloomRef = useRef<UnrealBloomPass | null>(null);
  useEffect(() => {
    const fg = ref.current;
    if (!fg) return;
    const n = nodesNow().length;
    // Gentle glow: a high threshold so only bright cores (and the selection) bloom.
    const bloom = new UnrealBloomPass(new THREE.Vector2(props.width, props.height), (n > 150 ? 0.75 : 0.95) * glow, 0.55, 0.18);
    bloomRef.current = bloom;
    fg.postProcessingComposer().addPass(bloom);
    const charge = fg.d3Force("charge") as unknown as { strength?: (f: (n: Node) => number) => void; distanceMax?: (v: number) => void } | undefined;
    // Breathing room: courses far apart, lectures around their course, concepts close to their lecture.
    charge?.strength?.((x: Node) => (x.type === "course" ? -480 : x.type === "lecture" ? -160 : -45));
    charge?.distanceMax?.(900);
    // A soft pull to the middle keeps unconnected courses in view.
    fg.d3Force("x", forceX(0).strength(0.06) as never);
    fg.d3Force("y", forceY(0).strength(0.06) as never);
    fg.d3Force("z", forceZ(0).strength(0.06) as never);
    const link = fg.d3Force("link") as unknown as { distance?: (f: (l: { kind?: string; source?: Node }) => number) => void } | undefined;
    link?.distance?.((l) => (l.kind === "related" ? (l.source?.type === "topic" ? 70 : 170) : l.source?.type === "course" ? 90 : 38));
    // Smooth, damped orbiting; the camera only moves when the student moves it.
    const controls = fg.controls() as unknown as { enableDamping?: boolean; dampingFactor?: number; rotateSpeed?: number; zoomSpeed?: number };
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
      bloomRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Glow slider: just the bloom strength.
  useEffect(() => {
    if (bloomRef.current) bloomRef.current.strength = (nodesNow().length > 150 ? 0.75 : 0.95) * glow;
  }, [glow]);
  // Automated checks only (opt-in on this computer): where a node is on screen, so a test can click it for real.
  useEffect(() => {
    let on = false;
    try {
      on = localStorage.getItem("ll-test-hooks") === "1";
    } catch {}
    if (!on) return;
    const w = window as unknown as { __llGraph?: { screenOf: (id: string) => { x: number; y: number } | null } };
    w.__llGraph = {
      screenOf: (id) => {
        const n = nodesNow().find((x) => x.id === id);
        const fg = ref.current as unknown as { graph2ScreenCoords?: (x: number, y: number, z: number) => { x: number; y: number } } | undefined;
        return n && fg?.graph2ScreenCoords ? fg.graph2ScreenCoords(n.x ?? 0, n.y ?? 0, n.z ?? 0) : null;
      },
    };
    return () => {
      delete w.__llGraph;
    };
  }, []);

  // The galaxy dust: one nebula per course, following its course node; it streams toward the brain and fades in Brain.
  const layer = useRef<GalaxyLayer | null>(null);
  const morphState = useRef<{ t: number; target: number; cam?: V3; look?: V3; focusKey?: string }>({ t: 0, target: 0 });
  const settings = useRef({ dust, spread });
  useEffect(() => {
    settings.current = { dust, spread };
  }, [dust, spread]);
  const courseKey = courseInfo.map((c) => `${c.id}:${c.weight}`).join("|");
  useEffect(() => {
    const fg = ref.current;
    if (!fg) return;
    const g = new GalaxyLayer(nodesNow().length > 150 ? 11000 : 16000);
    layer.current = g;
    fg.scene().add(g.group);
    let cancelled = false;
    const courses = () => courseInfo.map((c) => ({ id: c.id.slice(2), color: courseColors[c.id] ?? "#a0b0f4", weight: c.weight || 10, region: c.region, regions: c.regions }));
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
      // A steady morph (instant with reduced motion), the same on fast and slow computers.
      const dt = last ? Math.min(64, time - last) : 16;
      last = time;
      const step = reduceMotion ? 1 : dt / MORPH_MS;
      st.t = st.target > st.t ? Math.min(st.target, st.t + step) : Math.max(st.target, st.t - step);
      const all = nodesNow();
      g.glide(all, reduceMotion ? 1e9 : dt);
      // Course stars shrink smoothly on the brain so the files stay the picture; their detail line fades out.
      const e = st.t * st.t * (3 - 2 * st.t);
      if (st.t > 0 && st.t < 1)
        for (const n of all) {
          if (n.type !== "course") continue;
          const obj = (n as unknown as { __threeObj?: THREE.Object3D }).__threeObj;
          if (!obj) continue;
          obj.scale.setScalar(1 - 0.38 * e);
          const sub = obj.getObjectByName("sub");
          if (sub) sub.visible = e < 0.4;
        }
      g.dust = settings.current.dust;
      g.spread = settings.current.spread;
      if (st.t < 1) {
        const centres = new Map<string, V3>();
        for (const n of all) if (n.type === "course") centres.set(n.courseId ?? n.id.slice(2), { x: n.x ?? 0, y: n.y ?? 0, z: n.z ?? 0 });
        g.update(centres, st.t, BRAIN_SCALE, reduceMotion ? 0 : time);
      } else g.group.visible = false;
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

  // Brain: glide every node to its fixed spot (on entering, and whenever the brain's contents change).
  // Galaxy: glide back to exactly where each node was, then let the layout take over.
  const focusKey = focusRegion ? `${focusRegion.x},${focusRegion.y},${focusRegion.z}` : "";
  useEffect(() => {
    const fg = ref.current;
    const g = layer.current;
    if (!fg || !g) return;
    const nodes = nodesNow();
    const st = morphState.current;
    const api = fg as unknown as { cameraPosition: (p?: V3, l?: V3, ms?: number) => V3; controls: () => { target?: V3 }; d3ReheatSimulation: () => void };
    const ms = (n: number) => (reduceMotion ? 0 : n);
    if (morph === "brain") {
      const entering = st.target === 0;
      if (entering) {
        // Remember the galaxy view, to fly back to it exactly.
        st.cam = { ...api.cameraPosition() };
        const tg = api.controls()?.target;
        st.look = tg ? { x: tg.x, y: tg.y, z: tg.z } : { x: 0, y: 0, z: 0 };
        st.target = 1;
      }
      const targets = new Map<string, V3>();
      for (const n of nodes) if (n.bx !== undefined) targets.set(n.id, { x: n.bx * BRAIN_SCALE, y: (n.by ?? 0) * BRAIN_SCALE, z: (n.bz ?? 0) * BRAIN_SCALE });
      g.pinTo(nodes, targets, ms(entering ? MORPH_MS : 900));
      api.d3ReheatSimulation(); // keeps nodes drawn while they glide
      if (entering || st.focusKey !== focusKey) {
        st.focusKey = focusKey;
        loadBrainShape()
          .then(() => {
            if (focusRegion) {
              const v = g.regionView(focusRegion, BRAIN_SCALE);
              api.cameraPosition(v.cam, v.look, ms(entering ? MORPH_MS : 1400));
            }
            else api.cameraPosition(g.sideView(BRAIN_SCALE), { x: 0, y: BRAIN_SCALE * 0.05, z: 0 }, ms(entering ? MORPH_MS : 1400));
          })
          .catch(() => {});
      }
    } else if (st.target === 1) {
      st.target = 0;
      st.focusKey = undefined;
      const home = new Map<string, V3>();
      for (const n of nodes) if (n.hx !== undefined) home.set(n.id, { x: n.hx, y: n.hy ?? 0, z: n.hz ?? 0 });
      g.pinTo(nodes, home, ms(MORPH_MS), true);
      api.d3ReheatSimulation(); // keeps nodes drawn while they glide back
      if (st.cam) api.cameraPosition(st.cam, st.look, ms(MORPH_MS));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [morph, rest.graphData, focusKey]);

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

  // Galaxy: when the view changes (a course opened or closed) and nothing is selected, frame everything again.
  // Brain never reframes by itself: the brain holds still while files come and go.
  const nodeCount = ((rest.graphData as { nodes: Node[] }).nodes ?? []).length;
  useEffect(() => {
    if (focusId || morph === "brain") return;
    const t = setTimeout(() => ref.current?.zoomToFit(reduceMotion ? 0 : 900, 40), 1400);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nodeCount]);

  // Galaxy: fly to a node chosen outside the canvas (search, side panel). Brain moves by course regions instead.
  useEffect(() => {
    if (!focusId || morph === "brain") return;
    const n = nodesNow().find((x) => x.id === focusId);
    if (n && n.x !== undefined) fly(n);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusId]);

  // Node sprites are rebuilt only when what they show changes (not on every render).
  const nodeObject = useCallback(
    (n: object) => {
      const node = n as Node;
      const lit = litKey ? new Set(litKey.split("|")) : null;
      const active = node.id === focusId;
      const dim = lit !== null && !lit.has(node.id);
      const color = active ? highlight : courseColor(node);
      const group = new THREE.Group();
      const file = isFile(node);
      const base = node.type === "course" ? 9 : node.type === "lecture" ? 5.5 : file && morph === "brain" ? 3.6 : node.type === "topic" ? 3.4 : 2.6;
      // A coloured halo and a white-hot core. The brightest glow is kept for the selection.
      const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowDot(), color, transparent: true, opacity: dim ? 0.12 : active ? 1 : file && morph === "brain" ? 0.5 : 0.9, depthWrite: false, blending: THREE.AdditiveBlending }));
      halo.scale.setScalar(base * (active && node.type !== "course" ? 5 : file && morph === "brain" ? 2.4 : 3.4));
      group.add(halo);
      const core = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowDot(), color: active ? highlight : 0xffffff, transparent: true, opacity: dim ? 0.15 : file && morph === "brain" && !active ? 0.75 : 1, depthWrite: false, blending: THREE.AdditiveBlending }));
      core.scale.setScalar(base * (file && morph === "brain" ? 0.9 : 1.1));
      group.add(core);
      if (morph === "brain" && node.type === "course") group.scale.setScalar(0.62);
      const count = ((rest.graphData as { nodes: Node[] }).nodes ?? []).length;
      const wantLabel = node.showLabel !== undefined ? node.showLabel || active : node.type === "course" || node.type === "lecture" || (node.type === "topic" && count <= 70) || active;
      if (!dim && wantLabel) {
        const big = node.type === "course";
        const label = new SpriteText(node.label.length > 30 ? node.label.slice(0, 28) + "…" : node.label, big ? 7 : node.type === "lecture" ? 5 : file && morph === "brain" ? 4.2 : 4, active ? highlight : "rgba(244,241,237,0.92)");
        label.fontWeight = big ? "600" : "500";
        label.fontFace = "Wix Madefor Text Variable, system-ui, sans-serif";
        label.position.set(base * 1.6 + 2, 0, 0);
        (label as unknown as { center: THREE.Vector2 }).center.set(0, 0.5);
        group.add(label);
        if (node.sub && !(morph === "brain" && big)) {
          const sub = new SpriteText(node.sub, big ? 4.2 : 3.4, "rgba(202,206,212,0.8)");
          sub.fontFace = "Wix Madefor Text Variable, system-ui, sans-serif";
          sub.name = "sub";
          sub.position.set(base * 1.6 + 2, big ? -7 : -5, 0);
          (sub as unknown as { center: THREE.Vector2 }).center.set(0, 0.5);
          group.add(sub);
        }
      }
      return group;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [focusId, litKey, highlight, courseColor, morph, rest.graphData],
  );

  return (
    <ForceGraph3D
      ref={ref as never}
      {...(rest as object)}
      backgroundColor="#000000"
      nodeLabel={(n: object) => `${(n as Node).label}`}
      showNavInfo={false}
      nodeThreeObject={nodeObject}
      linkColor={(l: object) => {
        const link = l as { source: Node | string; target: Node | string; crossCourse?: boolean };
        const src = typeof link.source === "object" ? link.source : null;
        const tgt = typeof link.target === "object" ? link.target : null;
        const lit = litKey ? new Set(litKey.split("|")) : null;
        if (lit && src && tgt) return lit.has(src.id) && lit.has(tgt.id) && (src.id === focusId || tgt.id === focusId) ? highlight : "rgba(120,135,190,0.05)";
        if (link.crossCourse) return "rgba(200,130,194,0.26)";
        return src ? rgba(courseColor(src), 0.32) : "rgba(160,176,244,0.2)";
      }}
      linkWidth={0}
      linkOpacity={0.7}
      linkDirectionalParticleWidth={2.6}
      linkDirectionalParticleSpeed={0.014}
      linkDirectionalParticleColor={() => highlight}
      onEngineStop={() => {
        if (!framed.current && morph !== "brain") {
          framed.current = true;
          ref.current?.zoomToFit(800, 40);
        }
      }}
      onNodeClick={(n: object) => (rest.onNodeClick as ((n: object) => void) | undefined)?.(n)}
    />
  );
}
