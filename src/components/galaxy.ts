"use client";

import * as THREE from "three";
import { MeshSurfaceSampler } from "three/examples/jsm/math/MeshSurfaceSampler.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { seeded, type BrainShape } from "@/lib/brain-layout";

export type { BrainShape };

/**
 * The knowledge map's "galaxy" layer (three.js, runs entirely on this computer):
 *  - in Galaxy, every course is a nebula of glowing dust in its own colour,
 *    following its course node as the layout moves (decoration only);
 *  - in Brain, the dust streams toward the brain and fades out completely:
 *    the brain itself is drawn only by the student's real files (see
 *    src/lib/brain-layout.ts). LectureLab's own Blender brain
 *    (public/brand/brain.glb) is an invisible layout guide.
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

const gauss = (r: () => number) => Math.sqrt(-2 * Math.log(Math.max(1e-6, r()))) * Math.cos(2 * Math.PI * r());

let brainPromise: Promise<BrainShape> | null = null;
/** Sample the brain model once: evenly by area over its folded surface (mesh corners bunch up). */
export function loadBrainShape(url = "/brand/brain.glb"): Promise<BrainShape> {
  if (brainPromise) return brainPromise;
  brainPromise = new Promise((resolve, reject) => {
    new GLTFLoader().load(
      url,
      (gltf) => {
        // Side-on: the brain's front-to-back axis along x, so the default camera sees it in profile.
        gltf.scene.rotation.y = Math.PI / 2;
        gltf.scene.updateMatrixWorld(true);
        const pts: number[] = [];
        const v = new THREE.Vector3();
        const meshes: THREE.Mesh[] = [];
        gltf.scene.traverse((o) => {
          if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh);
        });
        const want = 24000;
        const rnd = seeded("brain-surface");
        for (const m of meshes) {
          const sampler = new MeshSurfaceSampler(m);
          (sampler as unknown as { randomFunction: () => number }).randomFunction = rnd; // the same samples every launch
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
        const outer = new Uint8Array(pts.length / 3);
        for (let i = 0; i < pts.length; i += 3) {
          // 75% on the surface (where files go), 25% a little inside it (where the dust can fade into).
          const on = rnd() < 0.75;
          const shell = on ? 1 : 0.8 + rnd() * 0.18;
          outer[i / 3] = on ? 1 : 0;
          surface[i] = (pts[i] - centre.x) * s * shell;
          surface[i + 1] = (pts[i + 1] - centre.y) * s * shell;
          surface[i + 2] = (pts[i + 2] - centre.z) * s * shell;
        }
        // Regions: front-to-back bands along the brain's long horizontal axis, like lobes.
        const n = surface.length / 3;
        const longX = size.x >= size.z;
        const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => (longX ? surface[a * 3] - surface[b * 3] : surface[a * 3 + 2] - surface[b * 3 + 2]));
        const cache = new Map<number, number[][]>();
        resolve({
          surface,
          outer,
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
  brain: Float32Array | null; // where each speck heads (unit space) as it fades out in Brain
  delay: Float32Array; // when each speck sets off (0..1), so the dust streams, not snaps
}

type Pin = { fx: number; fy: number; fz: number; tx: number; ty: number; tz: number };

/**
 * Owns every course nebula, and glides graph nodes to fixed spots. Call
 * `update` every frame with the course positions and the morph amount
 * (0 = galaxy, 1 = brain); call `glide` every frame to move pinned nodes.
 */
export class GalaxyLayer {
  group = new THREE.Group();
  /** View settings (sliders): dust size and galaxy spread, 1 = default. */
  dust = 1;
  spread = 1;
  private nebulae: Nebula[] = [];
  private shape: BrainShape | null = null;
  constructor(private budget = 9000) {}

  setCourses(courses: { id: string; color: string; weight: number; region: number; regions: number }[], shape: BrainShape | null) {
    this.dispose();
    this.shape = shape;
    const total = courses.reduce((a, c) => a + Math.max(1, c.weight), 0) || 1;
    courses.forEach((c) => {
      const r = seeded(c.id);
      const count = Math.max(500, Math.round((this.budget * Math.max(1, c.weight)) / total));
      const galaxy = new Float32Array(count * 3);
      // A tilted, slightly flattened cloud with a bright core and a few swirling arms.
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(r() * Math.PI, r() * Math.PI, r() * Math.PI));
      const radius = 36 + Math.sqrt(c.weight) * 9;
      const v = new THREE.Vector3();
      for (let i = 0; i < count; i++) {
        if (r() < 0.55) {
          const a = r() * Math.PI * 2;
          const d = Math.pow(r(), 0.6) * radius * 1.4;
          const twist = a + d * 0.035;
          v.set(Math.cos(twist) * d, gauss(r) * radius * 0.08, Math.sin(twist) * d);
        } else v.set(gauss(r) * radius * 0.5, gauss(r) * radius * 0.28, gauss(r) * radius * 0.5);
        v.applyQuaternion(q);
        galaxy.set([v.x, v.y, v.z], i * 3);
      }
      let brain: Float32Array | null = null;
      const reg = shape?.regions(c.regions)[c.region];
      if (shape && reg?.length) {
        brain = new Float32Array(count * 3);
        for (let i = 0; i < count; i++) {
          const idx = reg[Math.floor(r() * reg.length)] * 3;
          brain.set([shape.surface[idx], shape.surface[idx + 1], shape.surface[idx + 2]], i * 3);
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
  }

  /** centres: course id → current position; morph 0..1; scale: brain size in world units. */
  update(centres: Map<string, { x: number; y: number; z: number }>, morph: number, scale: number, time: number) {
    const ease = morph * morph * (3 - 2 * morph);
    // Fully in Brain the dust is gone: skip the work entirely.
    this.group.visible = ease < 0.999;
    if (!this.group.visible) return;
    for (const nb of this.nebulae) {
      const c = centres.get(nb.courseId) ?? { x: 0, y: 0, z: 0 };
      const attr = nb.points.geometry.attributes.position as THREE.BufferAttribute;
      const out = attr.array as Float32Array;
      // A slow drift so the dust breathes (stops when the student prefers reduced motion: time stays 0).
      const sway = Math.sin(time * 0.0004) * 0.04;
      const cos = Math.cos(sway) * this.spread;
      const sin = Math.sin(sway) * this.spread;
      for (let i = 0; i < out.length; i += 3) {
        const ax = c.x + nb.galaxy[i] * cos - nb.galaxy[i + 2] * sin;
        const ay = c.y + nb.galaxy[i + 1] * this.spread;
        const az = c.z + nb.galaxy[i] * sin + nb.galaxy[i + 2] * cos;
        if (nb.brain && morph > 0) {
          // Each speck leaves at its own moment and spirals toward the brain on a curve, fading as it goes.
          const k = Math.min(1, Math.max(0, (morph - nb.delay[i / 3] * 0.45) / 0.55));
          const e = k * k * (3 - 2 * k);
          const bx = nb.brain[i] * scale;
          const by = nb.brain[i + 1] * scale;
          const bz = nb.brain[i + 2] * scale;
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
      mat.size = (2.4 - ease * 1.15) * this.dust;
      // Gone by the time the brain has formed: the files are the brain.
      mat.opacity = 0.75 * (1 - ease) * (1 - ease * 0.5);
    }
  }

  /** Where the camera should sit to see the brain side-on (regions left to right). */
  sideView(scale: number) {
    const d = scale * 1.65;
    return this.shape?.longX === false ? { x: d, y: scale * 0.2, z: 0 } : { x: 0, y: scale * 0.2, z: d };
  }

  /** Camera and look-at point for one opened course (its files are spread on a sheet just in front of the brain). */
  regionView(c: { x: number; y: number; z: number }, scale: number) {
    const front = 0.42 * scale;
    const d = scale * 1.3;
    return this.shape?.longX === false
      ? { cam: { x: front + d, y: c.y * scale, z: c.z * scale }, look: { x: front, y: c.y * scale, z: c.z * scale } }
      : { cam: { x: (c.x + 0.16) * scale, y: (c.y + 0.05) * scale, z: front + d }, look: { x: (c.x + 0.16) * scale, y: (c.y + 0.05) * scale, z: front } }; // nudged so the side panel never covers the files
  }

  private pins = new Map<string, Pin>();
  private pinT = 1;
  private pinDur = 1000;
  private releaseAtEnd = false;

  /** Glide nodes from where they are now to fixed spots (world units); optionally let go once there. */
  pinTo(nodes: { id: string; x?: number; y?: number; z?: number }[], targets: Map<string, { x: number; y: number; z: number }>, ms: number, releaseAtEnd = false) {
    this.pins.clear();
    for (const n of nodes) {
      const t = targets.get(n.id);
      if (t) this.pins.set(n.id, { fx: n.x ?? t.x, fy: n.y ?? t.y, fz: n.z ?? t.z, tx: t.x, ty: t.y, tz: t.z });
    }
    this.pinT = ms <= 0 ? 1 : 0;
    this.pinDur = Math.max(1, ms);
    this.releaseAtEnd = releaseAtEnd;
  }

  get pinned() {
    return this.pins.size > 0;
  }

  /** Every frame: hold each pinned node on a smooth path to its spot. dt in ms. */
  glide(nodes: { id: string; fx?: number; fy?: number; fz?: number }[], dt: number) {
    if (!this.pins.size) return;
    this.pinT = Math.min(1, this.pinT + dt / this.pinDur);
    const e = this.pinT * this.pinT * (3 - 2 * this.pinT);
    for (const n of nodes) {
      const p = this.pins.get(n.id);
      if (!p) continue;
      n.fx = p.fx + (p.tx - p.fx) * e;
      n.fy = p.fy + (p.ty - p.fy) * e;
      n.fz = p.fz + (p.tz - p.fz) * e;
    }
    if (this.pinT >= 1 && this.releaseAtEnd) this.release(nodes);
  }

  /** Let the layout move every node again. */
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
  }
}
