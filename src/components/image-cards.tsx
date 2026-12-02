"use client";

import { useEffect, useRef, useState } from "react";
import { ImagePlus, Trash2 } from "lucide-react";
import { Modal, useToast } from "./overlay";
import { Button, Input, cn } from "./ui";

/**
 * "Hide the label" image cards (like Anki's Image Occlusion, our own code):
 * draw boxes over a diagram's labels; each box becomes a card.
 */
export type Box = { x: number; y: number; w: number; h: number };
export type Occlusion = { image: string; boxes: Box[]; target: number };

export function parseOcclusion(json: string | null | undefined): Occlusion | null {
  if (!json) return null;
  try {
    const o = JSON.parse(json) as Occlusion;
    return o && Array.isArray(o.boxes) ? o : null;
  } catch {
    return null;
  }
}

const pos = (b: Box) => ({ left: `${b.x * 100}%`, top: `${b.y * 100}%`, width: `${b.w * 100}%`, height: `${b.h * 100}%` });

/** The picture with every box covered; the asked-about box in orange with "?", revealed on the answer side. */
export function OcclusionView({ occ, revealed, className }: { occ: Occlusion; revealed?: boolean; className?: string }) {
  return (
    <div className={cn("relative inline-block max-w-full", className)}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={`/api/card-images/${occ.image}`} alt="Diagram with labels hidden" className="block max-h-[17rem] max-w-full rounded-lg sm:max-h-[19rem]" draggable={false} />
      {occ.boxes.map((b, i) => {
        const target = i === occ.target;
        if (target && revealed) return <div key={i} className="absolute rounded border-[3px] border-success" style={pos(b)} aria-label="The hidden label" />;
        return (
          <div key={i} className={cn("absolute grid place-items-center rounded text-sm font-bold", target ? "bg-accent-2 text-accent-ink shadow-pop" : "bg-primary/85")} style={pos(b)}>
            {target ? "?" : null}
          </div>
        );
      })}
    </div>
  );
}

/** Upload a picture, drag boxes over the labels, name each one, create the cards. */
export function ImageCardsButton({ deckId, onCreated }: { deckId: string; onCreated: () => void }) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [boxes, setBoxes] = useState<(Box & { label: string })[]>([]);
  const [drag, setDrag] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const imgRef = useRef<HTMLImageElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => () => void (url && URL.revokeObjectURL(url)), [url]);
  const pick = (f: File | undefined | null) => {
    if (!f || !f.type.startsWith("image/")) return;
    setFile(f);
    setBoxes([]);
    setUrl((old) => {
      if (old) URL.revokeObjectURL(old);
      return URL.createObjectURL(f);
    });
  };
  useEffect(() => {
    if (!open) return;
    const onPaste = (e: ClipboardEvent) => pick([...(e.clipboardData?.files ?? [])].find((f) => f.type.startsWith("image/")));
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [open]);

  const rel = (e: React.PointerEvent) => {
    const r = imgRef.current!.getBoundingClientRect();
    return { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) };
  };
  const live = drag && { x: Math.min(drag.x0, drag.x1), y: Math.min(drag.y0, drag.y1), w: Math.abs(drag.x1 - drag.x0), h: Math.abs(drag.y1 - drag.y0) };

  const create = async () => {
    if (!file || !boxes.length) return;
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append("image", file);
      fd.append("boxes", JSON.stringify(boxes));
      fd.append("width", String(imgRef.current?.naturalWidth ?? ""));
      fd.append("height", String(imgRef.current?.naturalHeight ?? ""));
      const res = await fetch(`/api/decks/${deckId}/image-cards`, { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Couldn't create the cards");
      toast(`${data.cardIds.length} image card${data.cardIds.length === 1 ? "" : "s"} added`);
      setOpen(false);
      setFile(null);
      setUrl(null);
      setBoxes([]);
      onCreated();
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)} icon={<ImagePlus className="size-4" />}>
        Image cards
      </Button>
      <Modal open={open} onClose={() => setOpen(false)} title="Hide-the-label image cards" wide="xl">
        {!url ? (
          <button
            onClick={() => fileRef.current?.click()}
            className="flex w-full flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-border p-10 text-center hover:border-primary/50 hover:bg-surface-2"
          >
            <ImagePlus className="size-8 text-primary-text" />
            <span className="font-semibold">Choose a diagram or slide picture</span>
            <span className="text-sm text-muted">or paste one (⌘V / Ctrl+V). Then drag boxes over the labels you want to learn.</span>
          </button>
        ) : (
          <div className="grid gap-5 lg:grid-cols-[1fr_260px]">
            <div>
              <p className="mb-2 text-sm text-muted">Drag to draw a box over each label. Each box becomes one card.</p>
              <div
                className="relative inline-block max-w-full cursor-crosshair touch-none select-none"
                onPointerDown={(e) => {
                  (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
                  const p = rel(e);
                  setDrag({ x0: p.x, y0: p.y, x1: p.x, y1: p.y });
                }}
                onPointerMove={(e) => drag && setDrag({ ...drag, ...((p) => ({ x1: p.x, y1: p.y }))(rel(e)) })}
                onPointerUp={() => {
                  if (live && live.w > 0.01 && live.h > 0.01) setBoxes((b) => [...b, { ...live, label: "" }]);
                  setDrag(null);
                }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img ref={imgRef} src={url} alt="Your picture" className="block max-h-[60vh] max-w-full rounded-lg" draggable={false} />
                {boxes.map((b, i) => (
                  <div key={i} className="absolute grid place-items-center rounded bg-primary/80 text-xs font-bold text-on-primary" style={pos(b)}>
                    {i + 1}
                  </div>
                ))}
                {live && <div className="absolute rounded border-2 border-dashed border-primary bg-primary/20" style={pos(live)} />}
              </div>
            </div>
            <div className="space-y-3">
              <div className="text-sm font-semibold">{boxes.length ? `${boxes.length} box${boxes.length === 1 ? "" : "es"}` : "No boxes yet"}</div>
              <ol className="max-h-[45vh] space-y-2 overflow-y-auto">
                {boxes.map((b, i) => (
                  <li key={i} className="flex items-center gap-2">
                    <span className="grid size-6 shrink-0 place-items-center rounded bg-primary text-xs font-bold text-on-primary">{i + 1}</span>
                    <Input
                      value={b.label}
                      onChange={(e) => setBoxes((all) => all.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))}
                      placeholder="What's the label? (answer)"
                      aria-label={`Answer for box ${i + 1}`}
                      className="h-9"
                    />
                    <button onClick={() => setBoxes((all) => all.filter((_, j) => j !== i))} className="rounded-md p-1.5 text-muted hover:text-danger" aria-label={`Remove box ${i + 1}`}>
                      <Trash2 className="size-3.5" />
                    </button>
                  </li>
                ))}
              </ol>
              <div className="flex flex-wrap gap-2">
                <Button onClick={create} loading={busy} disabled={!boxes.length}>
                  Create {boxes.length || ""} card{boxes.length === 1 ? "" : "s"}
                </Button>
                <Button variant="ghost" onClick={() => fileRef.current?.click()}>
                  Change picture
                </Button>
              </div>
            </div>
          </div>
        )}
        <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="hidden" onChange={(e) => pick(e.target.files?.[0])} />
      </Modal>
    </>
  );
}
