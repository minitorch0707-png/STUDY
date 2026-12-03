"use client";

import * as THREE from "three";
import { MeshSurfaceSampler } from "three/examples/jsm/math/MeshSurfaceSampler.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

/**
 * The knowledge map's "galaxy" layer (three.js, runs entirely on this computer):
 *  - every course is a nebula of glowing dust in its own colour, following its
 *    course node as the layout moves;
 *  - "Brain" morphs the dust onto the surface of LectureLab's own Blender brain
 *    (public/brand/brain.glb), one coloured region per course, plus a spine.
 * The dust is decoration; the clickable nodes and links are drawn by the graph.
 */

/** Vivid, well-separated course colours (canvas and WebGL need literal colours). */
export const COURSE_HUES = ["#ff5a4e", "#3ec7ff", "#3ddc84", "#9b6bff", "#ffb03b", "#ff5fb4", "#4d7cff", "#5ff0d0", "#ffe14d", "#c0ff4f"];

let glowTexture: THREE.Texture | null = null;
/** A soft round dot, bright in the middle, used for dust and node halos. */
export function glowDot() {
  if (glowTexture) return glowTexture;
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, "rgba(255,255,255,1)");
  grad.addColorStop(0.22, "rgba(255,255,255,0.85)");
  grad.addColorStop(0.5, "rgba(255,255,255,0.25)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  glowTexture = new THREE.CanvasTexture(c);
  return glowTexture;
}

/** A small seeded random generator, so every course's nebula keeps its shape between visits. */
function seeded(seed: string) {
  let h = 2166136261;
  for (const ch of seed) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return () => {
    h += 0x6d2b79f5;
    let t = h;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const gauss = (r: () => number) => Math.sqrt(-2 * Math.log(Math.max(1e-6, r()))) * Math.cos(2 * Math.PI * r());

/** Brain surface points (unit size, centred) and a spine, sampled from the GLB once. */
export interface BrainShape {
  surface: Float32Array; // xyz triples
  /** For each region (course), the indices into surface that belong to it. */
  regions(count: number): number[][];
  /** True when the brain's front-to-back axis is x (else z); the camera looks across it. */
  longX: boolean;
}
let brainPromise: Promise<BrainShape> | null = null;
export function loadBrainShape(url = "/brand/brain.glb"): Promise<BrainShape> {
  if (brainPromise) return brainPromise;
  brainPromise = new Promise((resolve, reject) => {
    new GLTFLoader().load(
      url,
      (gltf) => {
        // Side-on: the brain's front-to-back axis along x, so the default camera sees it in profile.
        gltf.scene.rotation.y = Math.PI / 2;
        gltf.scene.updateMatrixWorld(true);
        // Sample the folded surface evenly by area (mesh corners bunch up and look patchy),
        // plus a share of points just inside it, so the brain reads as a dense, deep cloud.
        const pts: number[] = [];
        const v = new THREE.Vector3();
        const meshes: THREE.Mesh[] = [];
        gltf.scene.traverse((o) => {
          if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh);
        });
        const want = 60000;
        const rnd = seeded("brain-surface");
        for (const m of meshes) {
          const sampler = new MeshSurfaceSampler(m);
          (sampler as unknown as { randomFunction: () => number }).randomFunction = rnd; // stable dust between launches
          sampler.build();
          const k = Math.round(want / meshes.length);
          for (let i = 0; i < k; i++) {
            sampler.sample(v);
            v.applyMatrix4(m.matrixWorld);
            pts.push(v.x, v.y, v.z);
          }
        }
        const box = new THREE.Box3().setFromArray(pts);
        const centre = box.getCenter(new THREE.Vector3());
        const size = box.getSize(new THREE.Vector3());
        const s = 1 / Math.max(size.x, size.y, size.z);
        const surface = new Float32Array(pts.length);
        for (let i = 0; i < pts.length; i += 3) {
          // 70% on the surface, 30% a little inside it, for depth.
          const shell = rnd() < 0.7 ? 1 : 0.8 + rnd() * 0.18;
          surface[i] = (pts[i] - centre.x) * s * shell;
          surface[i + 1] = (pts[i + 1] - centre.y) * s * shell + 0.12; // lift, to leave room for the spine
          surface[i + 2] = (pts[i + 2] - centre.z) * s * shell;
        }
        // Regions: front-to-back bands along the brain's long horizontal axis, like lobes.
        const n = surface.length / 3;
        const longX = size.x >= size.z;
        const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => (longX ? surface[a * 3] - surface[b * 3] : surface[a * 3 + 2] - surface[b * 3 + 2]));
        const cache = new Map<number, number[][]>();
        resolve({
          surface,
          longX,
          regions(count) {
            const hit = cache.get(count);
            if (hit) return hit;
            const out: number[][] = Array.from({ length: Math.max(1, count) }, () => []);
            order.forEach((idx, k) => out[Math.min(out.length - 1, Math.floor((k / n) * out.length))].push(idx));
            cache.set(count, out);
            return out;
          },
        });
      },
      undefined,
      (e) => reject(e),
    );
  });
  return brainPromise;
}

interface Nebula {
  courseId: string;
  points: THREE.Points;
  galaxy: Float32Array; // offsets around the course centre
  brain: Float32Array | null; // absolute targets on the brain (unit space)
  delay: Float32Array; // when each particle sets off (0..1), so the dust streams in, not snaps
}

/**
 * Owns every course nebula and the spine. Call `update` every frame with the
 * current course positions and the morph amount (0 = galaxy, 1 = brain).
 */
export class GalaxyLayer {
  group = new THREE.Group();
  private nebulae: Nebula[] = [];
  private spine: THREE.Points | null = null;
  private shape: BrainShape | null = null;
  constructor(private budget = 9000) {}

  setCourses(courses: { id: string; color: string; weight: number }[], shape: BrainShape | null) {
    this.dispose();
    this.shape = shape;
    const total = courses.reduce((a, c) => a + Math.max(1, c.weight), 0) || 1;
    const regions = shape ? shape.regions(courses.length) : [];
    courses.forEach((c, ci) => {
      const r = seeded(c.id);
      const count = Math.max(500, Math.round((this.budget * Math.max(1, c.weight)) / total));
      const galaxy = new Float32Array(count * 3);
      // A tilted, slightly flattened cloud with a bright core and a few swirling arms.
      const tilt = new THREE.Euler(r() * Math.PI, r() * Math.PI, r() * Math.PI);
      const q = new THREE.Quaternion().setFromEuler(tilt);
      const radius = 36 + Math.sqrt(c.weight) * 9;
      const v = new THREE.Vector3();
      for (let i = 0; i < count; i++) {
        const arm = r() < 0.55;
        if (arm) {
          const a = r() * Math.PI * 2;
          const d = Math.pow(r(), 0.6) * radius * 1.4;
          const twist = a + d * 0.035;
          v.set(Math.cos(twist) * d, gauss(r) * radius * 0.08, Math.sin(twist) * d);
        } else v.set(gauss(r) * radius * 0.5, gauss(r) * radius * 0.28, gauss(r) * radius * 0.5);
        v.applyQuaternion(q);
        galaxy.set([v.x, v.y, v.z], i * 3);
      }
      let brain: Float32Array | null = null;
      if (shape && regions[ci]?.length) {
        brain = new Float32Array(count * 3);
        const reg = regions[ci];
        for (let i = 0; i < count; i++) {
          const idx = reg[Math.floor(r() * reg.length)] * 3;
          // A little jitter so the surface reads as dust, not a mesh.
          brain.set([shape.surface[idx] + gauss(r) * 0.003, shape.surface[idx + 1] + gauss(r) * 0.003, shape.surface[idx + 2] + gauss(r) * 0.003], i * 3);
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(count * 3), 3));
      const mat = new THREE.PointsMaterial({ color: new THREE.Color(c.color), size: 2.4, map: glowDot(), transparent: true, opacity: 0.75, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true });
      const points = new THREE.Points(geo, mat);
      points.frustumCulled = false;
      this.group.add(points);
      const delay = new Float32Array(count);
      for (let i = 0; i < count; i++) delay[i] = r();
      this.nebulae.push({ courseId: c.id, points, galaxy, brain, delay });
    });
    // The spine: a gently curving column under the brain, in every course's colour.
    if (shape && courses.length) {
      const n = 1400;
      const pos = new Float32Array(n * 3);
      const col = new Float32Array(n * 3);
      const r = seeded("spine");
      const tmp = new THREE.Color();
      for (let i = 0; i < n; i++) {
        const t = r();
        const y = -0.12 - t * 0.68; // starts inside the brainstem, so there is no gap
        const back = 0.1 + Math.sin(t * Math.PI * 0.6) * 0.06; // curves down and slightly back
        const w = 0.028 * (1 - t * 0.55);
        pos.set([back + gauss(r) * w, y, gauss(r) * w], i * 3);
        tmp.set(courses[Math.floor(t * courses.length * 0.999)].color);
        col.set([tmp.r, tmp.g, tmp.b], i * 3);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
      this.spine = new THREE.Points(geo, new THREE.PointsMaterial({ size: 2.2, map: glowDot(), vertexColors: true, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true }));
      this.spine.frustumCulled = false;
      this.group.add(this.spine);
    }
  }

  /** centres: course id → current position; morph 0..1; scale: brain size in world units. */
  update(centres: Map<string, { x: number; y: number; z: number }>, morph: number, scale: number, time: number) {
    const ease = morph * morph * (3 - 2 * morph);
    for (const nb of this.nebulae) {
      const c = centres.get(nb.courseId) ?? { x: 0, y: 0, z: 0 };
      const attr = nb.points.geometry.attributes.position as THREE.BufferAttribute;
      const out = attr.array as Float32Array;
      // A slow drift so the dust breathes (stops when the student prefers reduced motion: time stays 0).
      const sway = Math.sin(time * 0.0004) * 0.04;
      const cos = Math.cos(sway);
      const sin = Math.sin(sway);
      for (let i = 0; i < out.length; i += 3) {
        const gx = nb.galaxy[i] * cos - nb.galaxy[i + 2] * sin;
        const gz = nb.galaxy[i] * sin + nb.galaxy[i + 2] * cos;
        const ax = c.x + gx;
        const ay = c.y + nb.galaxy[i + 1];
        const az = c.z + gz;
        if (nb.brain && morph > 0) {
          // Each particle leaves at its own moment and spirals in on a curve: the galaxies flow into the brain.
          const k = Math.min(1, Math.max(0, (morph - nb.delay[i / 3] * 0.45) / 0.55));
          const e = k * k * (3 - 2 * k);
          const bx = nb.brain[i] * scale;
          const by = nb.brain[i + 1] * scale;
          const bz = nb.brain[i + 2] * scale;
          // Control point: halfway, pulled in and swung sideways so the streams swirl.
          const mx = (ax + bx) * 0.5;
          const my = (ay + by) * 0.5;
          const mz = (az + bz) * 0.5;
          const cx = mx * 0.55 - mz * 0.45;
          const cy = my * 0.55 + scale * 0.25;
          const cz = mz * 0.55 + mx * 0.45;
          const u = 1 - e;
          out[i] = u * u * ax + 2 * u * e * cx + e * e * bx;
          out[i + 1] = u * u * ay + 2 * u * e * cy + e * e * by;
          out[i + 2] = u * u * az + 2 * u * e * cz + e * e * bz;
        } else {
          out[i] = ax;
          out[i + 1] = ay;
          out[i + 2] = az;
        }
      }
      attr.needsUpdate = true;
      const mat = nb.points.material as THREE.PointsMaterial;
      mat.size = 2.4 - ease * 1.15;
      mat.opacity = 0.75 - ease * 0.15;
    }
    if (this.spine) {
      this.spine.scale.setScalar(scale);
      (this.spine.material as THREE.PointsMaterial).opacity = ease * 0.85;
    }
  }

  /** Where a node should sit on the brain: a point in its course's region (stable per node). */
  brainSpot(courseIndex: number, nodeId: string, scale: number, isCourse = false) {
    const shape = this.shape;
    if (!shape) return null;
    const reg = shape.regions(this.nebulae.length || 1)[courseIndex];
    if (!reg?.length) return null;
    let idx: number;
    let lift = 1.04;
    if (isCourse) {
      // A course sits on the camera-facing side of the middle of its region, at alternating heights,
      // so courses read left to right and neighbouring labels never collide.
      const face = shape.longX ? 2 : 0;
      const mid = reg.slice(Math.floor(reg.length * 0.3), Math.ceil(reg.length * 0.7));
      const front = [...mid].sort((p, q) => shape.surface[q * 3 + face] - shape.surface[p * 3 + face]).slice(0, Math.max(1, Math.floor(mid.length * 0.25)));
      const wantY = courseIndex % 2 ? 0.02 : 0.24;
      idx = front.reduce((best, i) => (Math.abs(shape.surface[i * 3 + 1] - wantY) < Math.abs(shape.surface[best * 3 + 1] - wantY) ? i : best), front[0]) * 3;
      lift = 1.1;
    } else {
      const r = seeded(nodeId);
      idx = reg[Math.floor(r() * reg.length)] * 3;
    }
    // Slightly outside the surface so nodes sit on top of the dust.
    return { x: shape.surface[idx] * scale * lift, y: shape.surface[idx + 1] * scale * lift, z: shape.surface[idx + 2] * scale * lift };
  }

  /** Where the camera should sit to see the brain side-on (regions left to right). */
  sideView(scale: number) {
    const d = scale * 1.65;
    return this.shape?.longX === false ? { x: d, y: scale * 0.2, z: 0 } : { x: 0, y: scale * 0.2, z: d };
  }

  private pins = new Map<string, { fx: number; fy: number; fz: number; tx: number; ty: number; tz: number }>();

  /** Brain shape: remember where each node starts and where its spot on the brain is; `glide` moves it there. */
  pinToBrain(nodes: { id: string; type?: string; courseId?: string | null; x?: number; y?: number; z?: number }[], courseOrder: string[], scale: number) {
    this.pins.clear();
    for (const n of nodes) {
      const spot = this.brainSpot(Math.max(0, courseOrder.indexOf(n.courseId ?? "")), n.id, scale, n.type === "course");
      if (spot) this.pins.set(n.id, { fx: n.x ?? 0, fy: n.y ?? 0, fz: n.z ?? 0, tx: spot.x, ty: spot.y, tz: spot.z });
    }
  }

  /** Every frame while morphing: hold each node on a smooth path from where it was to its brain spot. */
  get pinned() {
    return this.pins.size > 0;
  }

  glide(nodes: { id: string; fx?: number; fy?: number; fz?: number }[], morph: number) {
    if (!this.pins.size) return;
    const e = morph * morph * (3 - 2 * morph);
    for (const n of nodes) {
      const p = this.pins.get(n.id);
      if (!p) continue;
      n.fx = p.fx + (p.tx - p.fx) * e;
      n.fy = p.fy + (p.ty - p.fy) * e;
      n.fz = p.fz + (p.tz - p.fz) * e;
    }
  }

  /** Galaxy shape, once the glide back has finished: let the layout move every node again. */
  release(nodes: { fx?: number; fy?: number; fz?: number }[]) {
    this.pins.clear();
    for (const n of nodes) {
      delete n.fx;
      delete n.fy;
      delete n.fz;
    }
  }

  dispose() {
    for (const nb of this.nebulae) {
      nb.points.geometry.dispose();
      (nb.points.material as THREE.Material).dispose();
      this.group.remove(nb.points);
    }
    this.nebulae = [];
    if (this.spine) {
      this.spine.geometry.dispose();
      (this.spine.material as THREE.Material).dispose();
      this.group.remove(this.spine);
      this.spine = null;
    }
  }
}
