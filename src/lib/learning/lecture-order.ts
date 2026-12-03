/**
 * Lecture order: manual position first (when the student has reordered),
 * otherwise natural order by file name, so "Lecture 2" sorts before
 * "Lecture 10" and "Week 3" before "Week 12".
 */
const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

export function naturalCompare(a: string, b: string) {
  return collator.compare(a, b);
}

export function lectureCompare(a: { position?: number | null; name: string }, b: { position?: number | null; name: string }) {
  const pa = a.position ?? null;
  const pb = b.position ?? null;
  if (pa !== null && pb !== null && pa !== pb) return pa - pb;
  if (pa !== null && pb === null) return -1;
  if (pa === null && pb !== null) return 1;
  return naturalCompare(a.name, b.name);
}

export function sortLectures<T extends { position?: number | null; name: string }>(items: T[]) {
  return [...items].sort(lectureCompare);
}
