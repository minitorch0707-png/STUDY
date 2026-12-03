/**
 * Brain layout: where each real file sits in Brain mode.
 *
 * The brain model is only an invisible guide. Each course gets a loose region
 * (front-to-back bands, in the stable order of the student's course list),
 * and each uploaded file gets one spot on the surface of its course's region.
 * Nothing else is drawn: an empty course leaves its region empty, a few files
 * make a sparse outline, and the shape fills in as files are added.
 *
 * Placement is stable: files are placed oldest first, and each file picks
 * the best of a handful of candidate spots seeded by its own ID (the spot
 * furthest from the files already placed). So the same files always land in
 * the same places, and adding a newer file never moves an older one.
 */

export interface V3 {
  x: number;
  y: number;
  z: number;
}

/** Brain surface sampled from the model (unit size, centred). */
export interface BrainShape {
  surface: Float32Array; // xyz triples
  /** 1 where the sample lies on the outer surface (0: a little inside, for depth). */
  outer: Uint8Array;
  /** For each region (course), the indices into surface that belong to it. */
  regions(count: number): number[][];
  /** True when the brain's front-to-back axis is x (else z); the camera looks across it. */
  longX: boolean;
}

export interface BrainFile {
  id: string;
  courseId: string;
  createdAt?: string | null;
}

export interface BrainPlacement {
  /** file id ("d:<doc>") → spot in unit space */
  files: Map<string, V3>;
  /** course id ("c:<id>") → where its label sits */
  courses: Map<string, V3>;
  /** course id → middle of its region (where the camera looks when it is opened) */
  centres: Map<string, V3>;
}

/** Small, fast, seeded random numbers (same seed, same sequence). */
export function seeded(seed: string) {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) {
    h = Math.imul(h ^ seed.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return () => {
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    const t = (h ^= h >>> 16) >>> 0;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const at = (s: Float32Array, i: number): V3 => ({ x: s[i * 3], y: s[i * 3 + 1], z: s[i * 3 + 2] });
const d2 = (a: V3, b: V3) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2;

/** Oldest first; files with the same time keep a stable order by ID. */
function byAge(a: BrainFile, b: BrainFile) {
  const ta = a.createdAt ?? "";
  const tb = b.createdAt ?? "";
  return ta < tb ? -1 : ta > tb ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/**
 * Place every file. `courseIds` is the student's full course list in a stable
 * order (so showing one course, or filtering, never moves anything).
 */
export function layoutBrain(shape: BrainShape, courseIds: string[], files: BrainFile[], candidates = 24): BrainPlacement {
  const out: BrainPlacement = { files: new Map(), courses: new Map(), centres: new Map() };
  if (!courseIds.length) return out;
  const regions = shape.regions(courseIds.length);
  const face = shape.longX ? 2 : 0; // the axis pointing at the camera in the side view
  courseIds.forEach((cid, ci) => {
    const reg = (regions[ci] ?? []).filter((i) => shape.outer[i]);
    if (!reg.length) return;
    // Middle of the region.
    const c = reg.reduce((a, i) => ({ x: a.x + shape.surface[i * 3], y: a.y + shape.surface[i * 3 + 1], z: a.z + shape.surface[i * 3 + 2] }), { x: 0, y: 0, z: 0 });
    out.centres.set(cid, { x: c.x / reg.length, y: c.y / reg.length, z: c.z / reg.length });
    // The course label: camera-facing side of the middle of its region, alternating heights so labels never collide.
    const mid = reg.slice(Math.floor(reg.length * 0.3), Math.ceil(reg.length * 0.7));
    const front = [...mid].sort((p, q) => shape.surface[q * 3 + face] - shape.surface[p * 3 + face]).slice(0, Math.max(1, Math.floor(mid.length * 0.25)));
    const wantY = ci % 2 ? 0.02 : 0.24;
    const li = front.reduce((best, i) => (Math.abs(shape.surface[i * 3 + 1] - wantY) < Math.abs(shape.surface[best * 3 + 1] - wantY) ? i : best), front[0]);
    const label = at(shape.surface, li);
    out.courses.set(cid, { x: label.x * 1.1, y: label.y * 1.1, z: label.z * 1.1 });
    // Files: oldest first, each at the best of its own seeded candidates (furthest from what is already placed).
    const placed: V3[] = [label];
    for (const f of files.filter((f) => f.courseId === cid).sort(byAge)) {
      const r = seeded(f.id);
      let best: V3 | null = null;
      let bestD = -1;
      for (let k = 0; k < candidates; k++) {
        const p = at(shape.surface, reg[Math.floor(r() * reg.length)]);
        let near = Infinity;
        for (const q of placed) near = Math.min(near, d2(p, q));
        if (near > bestD) {
          bestD = near;
          best = p;
        }
      }
      // Just outside the surface, so points never sink into each other.
      const spot = { x: best!.x * 1.03, y: best!.y * 1.03, z: best!.z * 1.03 };
      placed.push(spot);
      out.files.set(f.id, spot);
    }
  });
  return out;
}

/**
 * Opening a course spreads its files out so their names are readable: wider
 * across the screen, and drawn forward into a shallow sheet facing the camera
 * (a region runs through both halves of the brain, so files at the back would
 * otherwise sit behind the ones in front). Pure: the stored spots never change.
 */
export function spreadFrom(p: V3, centre: V3, amount: number, longX = true): V3 {
  const front = 0.42; // just in front of the brain's surface, toward the camera
  return longX
    ? { x: centre.x + (p.x - centre.x) * amount * 1.6, y: centre.y + (p.y - centre.y) * amount, z: front + p.z * 0.15 }
    : { x: front + p.x * 0.15, y: centre.y + (p.y - centre.y) * amount, z: centre.z + (p.z - centre.z) * amount * 1.6 };
}
