"use client";

import { useEffect, useId, useState } from "react";

/**
 * Diagrams in answers and notes: ```mermaid code blocks are drawn as pictures
 * (Mermaid, MIT, bundled, offline). Small local models sometimes write an
 * invalid diagram, so the original text is shown instead when drawing fails.
 */
let ready: Promise<typeof import("mermaid").default> | null = null;
function loadMermaid(dark: boolean) {
  ready ??= import("mermaid").then((m) => m.default);
  return ready.then((mermaid) => {
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: "strict",
      theme: "base",
      fontFamily: "Avenir Next, Avenir, system-ui, sans-serif",
      themeVariables: dark
        ? { primaryColor: "#272c44", primaryTextColor: "#f4f1ed", primaryBorderColor: "#a0b0f4", lineColor: "#a0b0f4", background: "#151820", mainBkg: "#272c44", textColor: "#f4f1ed" }
        : { primaryColor: "#d9e0fb", primaryTextColor: "#151820", primaryBorderColor: "#3e4999", lineColor: "#3e4999", background: "#fffdfb", mainBkg: "#d9e0fb", textColor: "#151820" },
    });
    return mermaid;
  });
}

export function Diagram({ code }: { code: string }) {
  const id = "d" + useId().replace(/[^a-zA-Z0-9]/g, "");
  const [svg, setSvg] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let cancelled = false;
    const dark = document.documentElement.classList.contains("dark");
    loadMermaid(dark)
      .then(async (mermaid) => {
        await mermaid.parse(code);
        const { svg } = await mermaid.render(id, code);
        if (!cancelled) setSvg(svg);
      })
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, [code, id]);
  if (failed)
    return (
      <pre>
        <code>{code}</code>
      </pre>
    );
  if (!svg) return <div className="h-24 animate-pulse rounded-xl bg-surface-2" aria-label="Drawing diagram" />;
  return <figure className="diagram my-3 overflow-x-auto rounded-xl border border-border bg-surface p-3" role="img" aria-label="Diagram" dangerouslySetInnerHTML={{ __html: svg }} />;
}
