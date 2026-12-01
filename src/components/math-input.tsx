"use client";

import { useEffect, useRef, useState } from "react";
import { Sigma } from "lucide-react";
import { Button } from "./ui";

/**
 * "Insert formula": a visual maths editor (MathLive, MIT) with an on-screen
 * maths keyboard. The formula goes into the answer as $LaTeX$, which the
 * marker and the app's KaTeX renderer understand. Works offline: MathLive
 * reuses the KaTeX fonts the app already bundles, and plays no sounds.
 */
type MathField = HTMLElement & { value: string; executeCommand?: (c: string) => void };

export function MathInsert({ onInsert, disabled }: { onInsert: (latex: string) => void; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  const host = useRef<HTMLDivElement>(null);
  const field = useRef<MathField | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || field.current) return;
    let cancelled = false;
    (async () => {
      try {
        const ml = await import("mathlive");
        ml.MathfieldElement.fontsDirectory = null; // fonts come from the bundled KaTeX CSS
        ml.MathfieldElement.soundsDirectory = null;
        if (cancelled || !host.current) return;
        const mf = new ml.MathfieldElement() as unknown as MathField;
        mf.setAttribute("aria-label", "Formula editor");
        mf.style.cssText = "width:100%;font-size:1.4rem;padding:10px;border-radius:12px;border:1px solid var(--border);background:var(--surface);color:var(--text)";
        mf.setAttribute("math-virtual-keyboard-policy", "auto");
        host.current.appendChild(mf);
        field.current = mf;
        setReady(true);
        setTimeout(() => mf.focus(), 50);
      } catch (e) {
        setError((e as Error).message);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open]);

  const insert = () => {
    const latex = field.current?.value.trim();
    if (latex) onInsert(latex);
    if (field.current) field.current.value = "";
    setOpen(false);
    (globalThis as { mathVirtualKeyboard?: { hide(): void } }).mathVirtualKeyboard?.hide();
  };

  return (
    <div className="mt-2">
      {!open ? (
        <Button variant="ghost" size="sm" disabled={disabled} onClick={() => setOpen(true)} icon={<Sigma className="size-3.5" />}>
          Insert formula
        </Button>
      ) : (
        <div className="space-y-2 rounded-xl border border-border bg-surface-2 p-3">
          <div className="text-xs text-muted">Type a formula, or use the maths keyboard (fractions, powers, roots, Greek letters…).</div>
          <div ref={host} />
          {!ready && !error && <div className="h-12 animate-pulse rounded-xl bg-surface-3" />}
          {error && <p className="text-xs text-danger">The formula editor couldn&apos;t load: {error}</p>}
          <div className="flex gap-2">
            <Button size="sm" onClick={insert} disabled={!ready}>
              Insert
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
