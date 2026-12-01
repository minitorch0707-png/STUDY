"use client";


import { useEffect, useRef, useState } from "react";
import { Excalidraw, exportToSvg } from "@excalidraw/excalidraw";

/**
 * Sketch pad (Excalidraw, MIT). Drawings save automatically on this computer.
 * Fonts are served from the app itself (public/vendor), never from a CDN.
 */
type Scene = { elements?: unknown[]; appState?: Record<string, unknown>; files?: Record<string, unknown> };

if (typeof window !== "undefined") (window as unknown as { EXCALIDRAW_ASSET_PATH: string }).EXCALIDRAW_ASSET_PATH = "/vendor/excalidraw/";

function useIsDark() {
  const [dark, setDark] = useState(false);
  useEffect(() => {
    const el = document.documentElement;
    const read = () => setDark(el.classList.contains("dark"));
    read();
    const mo = new MutationObserver(read);
    mo.observe(el, { attributes: true, attributeFilter: ["class"] });
    return () => mo.disconnect();
  }, []);
  return dark;
}

export default function SketchEditor({ initial, onSave }: { initial: string; onSave: (scene: string, thumbnail: string | null) => Promise<void> }) {
  const dark = useIsDark();
  const [data] = useState<Scene>(() => {
    try {
      const s = JSON.parse(initial || "{}") as Scene;
      return { elements: s.elements ?? [], appState: { ...(s.appState ?? {}), collaborators: new Map() }, files: s.files ?? {} };
    } catch {
      return { elements: [], appState: {}, files: {} };
    }
  });
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const lastSaved = useRef<string>("");

  const save = (elements: readonly unknown[], appState: Record<string, unknown>, files: Record<string, unknown>) => {
    clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      const live = (elements as { isDeleted?: boolean }[]).filter((e) => !e.isDeleted);
      const scene = JSON.stringify({ elements: live, appState: { viewBackgroundColor: appState.viewBackgroundColor, gridSize: appState.gridSize }, files });
      if (scene === lastSaved.current) return;
      lastSaved.current = scene;
      let thumb: string | null = null;
      try {
        if (live.length) {
          const svg = await exportToSvg({ elements: live as never, appState: { exportBackground: true, viewBackgroundColor: "#fffdf8", exportWithDarkMode: false } as never, files: files as never });
          thumb = svg.outerHTML.length < 1_500_000 ? svg.outerHTML : null;
        }
      } catch {
        /* the drawing still saves without a preview */
      }
      await onSave(scene, thumb);
    }, 1000);
  };
  useEffect(() => () => clearTimeout(timer.current), []);

  return (
    <div className="h-[calc(100vh-15rem)] min-h-[460px] overflow-hidden rounded-2xl border border-border">
      {/* Excalidraw's stylesheet, bundled with the app (scripts/vendor-assets.mjs). */}
      <link rel="stylesheet" href="/vendor/excalidraw/index.css" precedence="default" />
      <Excalidraw
        initialData={data as never}
        theme={dark ? "dark" : "light"}
        onChange={(elements, appState, files) => save(elements, appState as unknown as Record<string, unknown>, files as unknown as Record<string, unknown>)}
        UIOptions={{ canvasActions: { loadScene: true, saveToActiveFile: false, export: { saveFileToDisk: true } } }}
      />
    </div>
  );
}
