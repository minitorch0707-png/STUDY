"use client";

import { useEffect, useRef } from "react";
import ForceGraph3D, { type ForceGraphMethods } from "react-force-graph-3d";
import * as THREE from "three";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import SpriteText from "three-spritetext";

/**
 * The knowledge map as a 3D space (three.js via react-force-graph-3d, MIT):
 * glowing nodes with bloom, floating labels (three-spritetext, MIT), a star
 * field, a slow orbit while idle, and a camera that flies to what you click.
 */
type Node = { id: string; type: string; label: string; size: number; x?: number; y?: number; z?: number };

export default function Graph3D(
  props: Record<string, unknown> & { colorOf: (n: Node) => string; onSelect: (n: Node) => void; focusId?: string | null; reduceMotion?: boolean; width: number; height: number },
) {
  const { colorOf, onSelect, focusId, reduceMotion, ...rest } = props;
  const ref = useRef<ForceGraphMethods | undefined>(undefined);
  const framed = useRef(false);
  const idleSince = useRef(Date.now());

  // Bloom glow + star field (added once the scene exists).
  useEffect(() => {
    const fg = ref.current;
    if (!fg) return;
    const n = ((rest.graphData as { nodes: Node[] }).nodes ?? []).length;
    // Gentle glow: a high threshold so only node cores bloom, weaker in big vaults.
    const bloom = new UnrealBloomPass(new THREE.Vector2(props.width, props.height), n > 150 ? 0.45 : 0.7, 0.35, 0.62);
    fg.postProcessingComposer().addPass(bloom);
    // Spread nodes apart so clusters stay readable.
    const charge = fg.d3Force("charge") as unknown as { strength?: (v: number) => void; distanceMax?: (v: number) => void } | undefined;
    charge?.strength?.(n > 150 ? -90 : -60);
    charge?.distanceMax?.(600);
    const link = fg.d3Force("link") as unknown as { distance?: (f: (l: { kind?: string }) => number) => void } | undefined;
    link?.distance?.((l) => (l.kind === "contains" ? 45 : l.kind === "related" ? 70 : 25));
    const starGeo = new THREE.BufferGeometry();
    const pts: number[] = [];
    for (let i = 0; i < 2500; i++) {
      const r = 1200 + Math.random() * 1800;
      const t = Math.random() * Math.PI * 2;
      const p = Math.acos(2 * Math.random() - 1);
      pts.push(r * Math.sin(p) * Math.cos(t), r * Math.sin(p) * Math.sin(t), r * Math.cos(p));
    }
    starGeo.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
    const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xadc1ff, size: 2.2, sizeAttenuation: true, transparent: true, opacity: 0.8 }));
    fg.scene().add(stars);
    return () => {
      fg.postProcessingComposer().removePass(bloom);
      fg.scene().remove(stars);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Slow orbit while nobody's touching the map.
  useEffect(() => {
    if (reduceMotion) return;
    let angle = 0;
    const t = setInterval(() => {
      const fg = ref.current;
      if (!fg || Date.now() - idleSince.current < 6000 || focusId) return;
      const cam = fg.camera().position;
      const dist = Math.hypot(cam.x, cam.z) || 400;
      angle = Math.atan2(cam.z, cam.x) + 0.0025;
      fg.cameraPosition({ x: dist * Math.cos(angle), y: cam.y, z: dist * Math.sin(angle) });
    }, 30);
    const touch = () => (idleSince.current = Date.now());
    window.addEventListener("pointerdown", touch);
    window.addEventListener("wheel", touch);
    return () => {
      clearInterval(t);
      window.removeEventListener("pointerdown", touch);
      window.removeEventListener("wheel", touch);
    };
  }, [reduceMotion, focusId]);

  // Fly to a node chosen outside the canvas (search, side panel).
  useEffect(() => {
    if (!focusId) return;
    const data = rest.graphData as { nodes: Node[] };
    const n = data.nodes.find((x) => x.id === focusId);
    if (n && n.x !== undefined) fly(n);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusId]);

  function fly(node: Node) {
    const d = 90 / Math.max(1, Math.hypot(node.x || 1, node.y || 1, node.z || 1));
    ref.current?.cameraPosition({ x: (node.x || 1) * (1 + d), y: (node.y || 1) * (1 + d), z: (node.z || 1) * (1 + d) }, node as never, reduceMotion ? 0 : 1200);
    idleSince.current = Date.now();
  }

  return (
    <ForceGraph3D
      ref={ref as never}
      {...(rest as object)}
      backgroundColor="#05091a"
      nodeLabel={(n: object) => `${(n as Node).label}`}
      showNavInfo={false}
      nodeThreeObject={(n: object) => {
        const node = n as Node;
        const color = colorOf(node);
        const group = new THREE.Group();
        const r = Math.sqrt(node.size) * (node.type === "course" ? 2.4 : node.type === "topic" ? 1.3 : 0.9);
        const sphere = new THREE.Mesh(
          new THREE.SphereGeometry(r, 18, 18),
          new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: node.type === "course" ? 0.9 : node.type === "topic" ? 0.55 : 0.3, roughness: 0.5, metalness: 0 }),
        );
        group.add(sphere);
        if (node.type === "course") {
          const ring = new THREE.Mesh(new THREE.TorusGeometry(r * 1.7, 0.35, 8, 64), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55 }));
          ring.rotation.x = Math.PI / 2.4;
          group.add(ring);
        }
        const many = ((rest.graphData as { nodes: Node[] }).nodes ?? []).length > 90;
        if (node.type === "course" || (node.type === "topic" && !many) || node.id === focusId) {
          const label = new SpriteText(node.label.length > 30 ? node.label.slice(0, 28) + "…" : node.label, node.type === "course" ? 11 : 6, "rgba(245,246,250,0.95)");
          label.fontWeight = node.type === "course" ? "700" : "500";
          label.fontFace = "Avenir Next, system-ui, sans-serif";
          label.position.set(0, -(r + (node.type === "course" ? 8 : 5)), 0);
          group.add(label);
        }
        return group;
      }}
      linkColor={(l: object) => ((l as { crossCourse?: boolean }).crossCourse ? "#c8a8ff" : (l as { kind: string }).kind === "related" ? "rgba(173,193,255,0.55)" : "rgba(124,147,217,0.22)")}
      linkWidth={(l: object) => ((l as { crossCourse?: boolean }).crossCourse ? 1.4 : (l as { kind: string }).kind === "related" ? 0.8 : 0.25)}
      linkOpacity={0.6}
      linkDirectionalParticles={(l: object) => (reduceMotion ? 0 : (l as { crossCourse?: boolean }).crossCourse ? 2 : 0)}
      linkDirectionalParticleWidth={(l: object) => ((l as { kind: string }).kind === "related" ? 1.6 : 0.8)}
      linkDirectionalParticleSpeed={0.006}
      linkDirectionalParticleColor={() => "#e0e8ff"}
      onEngineStop={() => {
        if (!framed.current) {
          framed.current = true;
          ref.current?.zoomToFit(800, 30);
        }
      }}
      onNodeClick={(n: object) => {
        fly(n as Node);
        onSelect(n as Node);
      }}
      onBackgroundClick={() => (idleSince.current = Date.now())}
    />
  );
}
