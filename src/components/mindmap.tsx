"use client";

import { useEffect, useRef, useState } from "react";
import { Network } from "lucide-react";
import { Modal } from "./overlay";
import { Button, Spinner } from "./ui";

/**
 * Mind maps from lessons and notes (markmap, MIT). The Markdown the tutor
 * already writes becomes a zoomable, collapsible map; no extra AI work needed.
 */

/** Turn lesson/note Markdown into a tidy outline: headings and bullets, short labels, no citations. */
export function toOutline(title: string, md: string): string {
  const clean = (s: string) =>
    s
      .replace(/\s*\[S\d+(?:\s*,\s*S?\d+)*\]/g, "")
      .replace(/\s*\[\?\]\(#uncertain\)/g, "")
      .replace(/\s+/g, " ")
      .replace(/\s+([.,;:!?])/g, "$1")
      .trim();
  const short = (s: string) => {
    const first = s.split(/(?<=[.!?])\s/)[0];
    return first.length > 110 ? first.slice(0, 107).trimEnd() + "…" : first;
  };
  const out = [`# ${clean(title)}`];
  let inFence = false;
  for (const raw of md.split("\n")) {
    if (/^\s*```/.test(raw)) {
      inFence = !inFence;
      continue;
    }
    if (inFence || !raw.trim() || /^\s*\|/.test(raw)) continue;
    const h = /^(#{1,6})\s+(.*)$/.exec(raw);
    if (h) {
      out.push(`${"#".repeat(Math.max(2, Math.min(6, h[1].length)))} ${clean(h[2])}`);
      continue;
    }
    const li = /^(\s*)(?:[-*+]|\d+[.)])\s+(.*)$/.exec(raw);
    if (li) {
      out.push(`${li[1]}- ${short(clean(li[2]))}`);
      continue;
    }
    const text = clean(raw.replace(/^>\s*/, ""));
    if (text) out.push(`- ${short(text)}`);
  }
  return out.join("\n");
}

function MindMapView({ markdown }: { markdown: string }) {
  const ref = useRef<SVGSVGElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let mm: { destroy?: () => void; fit?: () => void } | null = null;
    let cancelled = false;
    (async () => {
      try {
        const [{ Transformer }, { Markmap }] = await Promise.all([import("markmap-lib"), import("markmap-view")]);
        if (cancelled || !ref.current) return;
        const { root } = new Transformer().transform(markdown);
        ref.current.innerHTML = "";
        const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        mm = Markmap.create(ref.current, { duration: reduce ? 0 : 400, maxWidth: 260, paddingX: 12, spacingVertical: 8, initialExpandLevel: 3 }, root);
        setReady(true);
      } catch (e) {
        setError((e as Error).message);
      }
    })();
    return () => {
      cancelled = true;
      mm?.destroy?.();
    };
  }, [markdown]);
  if (error) return <p className="text-sm text-danger">Couldn&apos;t draw the mind map: {error}</p>;
  return (
    <div className="relative">
      {!ready && (
        <div className="absolute inset-0 grid place-items-center">
          <Spinner />
        </div>
      )}
      <svg ref={ref} className="mindmap h-[65vh] w-full rounded-xl border border-border bg-surface" aria-label="Mind map" role="img" />
      <p className="mt-2 text-xs text-muted">Scroll or pinch to zoom, drag to move, click a dot to fold a branch.</p>
    </div>
  );
}

/** "Mind map" button that opens the map in a large dialog. */
export function MindMapButton({ title, markdown, size = "sm" }: { title: string; markdown: string; size?: "sm" | "md" }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="ghost" size={size} onClick={() => setOpen(true)} icon={<Network className="size-3.5" />} disabled={!markdown.trim()}>
        Mind map
      </Button>
      <Modal open={open} onClose={() => setOpen(false)} title={`Mind map · ${title}`} wide="xl">
        {open && <MindMapView markdown={toOutline(title, markdown)} />}
      </Modal>
    </>
  );
}

