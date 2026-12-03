"use client";

import { useEffect, useRef } from "react";
import ForceGraph3D, { type ForceGraphMethods } from "react-force-graph-3d";
import * as THREE from "three";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import SpriteText from "three-spritetext";
import { forceX, forceY, forceZ } from "d3-force-3d";

/**
 * The knowledge map as a 3D space (three.js via react-force-graph-3d, MIT):
 * deep ink behind the graph, a soft glow only on what's active, readable
 * labels for courses and lectures, smooth orbit controls that never drift on
 * their own, and a camera that flies to what you open or select.
 */
type Node = { id: string; type: string; label: string; size: number; sub?: string; x?: number; y?: number; z?: number };

export default function Graph3D(
  props: Record<string, unknown> & { colorOf: (n: Node) => string; onSelect: (n: Node) => void; focusId?: string | null; litIds?: string[] | null; pulseId?: string | null; highlight?: string; brain?: boolean; reduceMotion?: boolean; width: number; height: number },
) {
  const { colorOf, onSelect, focusId, litIds, pulseId, highlight = "#62e3ff", brain = false, reduceMotion, ...rest } = props;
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
    const bloom = new UnrealBloomPass(new THREE.Vector2(props.width, props.height), n > 150 ? 0.4 : 0.55, 0.35, 0.7);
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
    const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xcaced4, size: 2.2, sizeAttenuation: true, transparent: true, opacity: 0.8 }));
    fg.scene().add(stars);
    return () => {
      fg.postProcessingComposer().removePass(bloom);
      fg.scene().remove(stars);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Experimental: the translucent Blender brain (public/brand/brain.glb) at the centre of the
  // course network. It's only a backdrop: the clickable nodes and links stay live around it.
  const brainObj = useRef<THREE.Object3D | null>(null);
  useEffect(() => {
    const fg = ref.current;
    if (!fg || !brain) return;
    let cancelled = false;
    const rim = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { color: { value: new THREE.Color(0x2a7bff) }, rimColor: { value: new THREE.Color(0x62e3ff) } },
      vertexShader: "varying vec3 vN; varying vec3 vV; void main(){ vec4 mv = modelViewMatrix * vec4(position,1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }",
      fragmentShader: "uniform vec3 color; uniform vec3 rimColor; varying vec3 vN; varying vec3 vV; void main(){ float f = pow(1.0 - abs(dot(vN, vV)), 2.4); gl_FragColor = vec4(mix(color * 0.25, rimColor, f), 0.06 + f * 0.55); }",
    });
    new GLTFLoader().load("/brand/brain.glb", (gltf) => {
      if (cancelled) return;
      gltf.scene.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).material = rim;
      });
      const nodes = ((rest.graphData as { nodes: Node[] }).nodes ?? []).filter((n) => n.x !== undefined);
      const r = nodes.length ? Math.max(...nodes.map((n) => Math.hypot(n.x || 0, n.y || 0, n.z || 0))) : 120;
      gltf.scene.scale.setScalar(Math.max(45, r * 0.46));
      gltf.scene.rotation.y = Math.PI / 2.6; // a 3/4 profile reads as a brain at a glance
      gltf.scene.renderOrder = -1;
      brainObj.current = gltf.scene;
      fg.scene().add(gltf.scene);
    });
    return () => {
      cancelled = true;
      if (brainObj.current) fg.scene().remove(brainObj.current);
      brainObj.current = null;
      rim.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [brain]);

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
      backgroundColor="#020309"
      nodeLabel={(n: object) => `${(n as Node).label}`}
      showNavInfo={false}
      nodeThreeObject={(n: object) => {
        const node = n as Node;
        const active = node.id === focusId;
        const dim = lit !== null && !lit.has(node.id);
        const color = active ? highlight : colorOf(node);
        const group = new THREE.Group();
        const r = Math.sqrt(node.size) * (node.type === "course" ? 2.4 : node.type === "lecture" ? 1.7 : node.type === "topic" ? 1.3 : 0.9);
        const glow = active ? 1.1 : dim ? 0.05 : node.type === "course" ? 0.6 : node.type === "lecture" ? 0.4 : 0.22;
        const sphere = new THREE.Mesh(
          new THREE.SphereGeometry(r, 20, 20),
          new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: glow, roughness: 0.5, metalness: 0, transparent: dim, opacity: dim ? 0.25 : 1 }),
        );
        group.add(sphere);
        if (node.type === "course" || node.type === "lecture") {
          const ring = new THREE.Mesh(new THREE.TorusGeometry(r * (node.type === "course" ? 1.7 : 1.5), node.type === "course" ? 0.35 : 0.22, 8, 64), new THREE.MeshBasicMaterial({ color: active ? highlight : 0xf4f1ed, transparent: true, opacity: dim ? 0.12 : 0.5 }));
          ring.rotation.x = Math.PI / 2.4;
          group.add(ring);
        }
        const count = ((rest.graphData as { nodes: Node[] }).nodes ?? []).length;
        // Labels: always for courses and lectures, for concepts when there are few on screen.
        if (!dim && (node.type === "course" || node.type === "lecture" || (node.type === "topic" && count <= 70) || active)) {
          const big = node.type === "course";
          const label = new SpriteText(node.label.length > 30 ? node.label.slice(0, 28) + "…" : node.label, big ? 9 : node.type === "lecture" ? 6.5 : 5, active ? highlight : "rgba(244,241,237,0.96)");
          label.fontWeight = big ? "600" : "500";
          label.fontFace = "Wix Madefor Text Variable, system-ui, sans-serif";
          label.backgroundColor = "rgba(2,3,9,0.55)";
          label.padding = [2, 1];
          label.borderRadius = 2;
          label.position.set(0, -(r + (big ? 9 : 6)), 0);
          group.add(label);
          if (node.sub) {
            const sub = new SpriteText(node.sub, big ? 5.5 : 4.5, "rgba(202,206,212,0.9)");
            sub.fontFace = "Wix Madefor Text Variable, system-ui, sans-serif";
            sub.position.set(0, -(r + (big ? 18 : 12.5)), 0);
            group.add(sub);
          }
        }
        return group;
      }}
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
