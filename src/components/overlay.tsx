"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { Toaster, toast as sonner } from "sonner";
import { cn } from "./ui";

export function Modal({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean | "xl" }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "Tab" && ref.current) {
        const f = ref.current.querySelectorAll<HTMLElement>('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])');
        if (!f.length) return;
        const first = f[0];
        const last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", onKey);
    setTimeout(() => ref.current?.querySelector<HTMLElement>("input, textarea, select, button")?.focus(), 30);
    return () => {
      document.removeEventListener("keydown", onKey);
      prev?.focus();
    };
  }, [open, onClose]);
  if (!open || typeof document === "undefined") return null;
  // Portalled to <body> so a dialog opened from the sticky sidebar isn't trapped under the page.
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-6" role="dialog" aria-modal="true" aria-label={title}>
      <div className="absolute inset-0 bg-shade/40 backdrop-blur-[2px]" onClick={onClose} />
      <div ref={ref} className={cn("relative max-h-[92vh] w-full overflow-y-auto rounded-t-2xl border border-border bg-surface shadow-pop animate-rise sm:rounded-2xl", wide === "xl" ? "sm:max-w-5xl" : wide ? "sm:max-w-2xl" : "sm:max-w-lg")}>
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-border bg-surface px-5 py-4">
          <h2 className="text-base font-semibold">{title}</h2>
          <button onClick={onClose} className="rounded-lg p-1.5 text-muted hover:bg-surface-2 hover:text-text" aria-label="Close">
            <X className="size-4" />
          </button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>,
    document.body,
  );
}

type Tone = "success" | "error";
type ToastFn = (message: string, tone?: Tone, action?: { label: string; onClick: () => void }) => void;
const ToastCtx = createContext<ToastFn>(() => {});
export const useToast = () => useContext(ToastCtx);

/** Toasts via Sonner: they stack, can be swiped away and can carry an action (e.g. Undo). */
export function ToastProvider({ children }: { children: ReactNode }) {
  const push = useCallback<ToastFn>((message, tone = "success", action) => {
    const opts = { duration: tone === "error" ? 7000 : 3500, action: action ? { label: action.label, onClick: action.onClick } : undefined };
    if (tone === "error") sonner.error(message, opts);
    else sonner.success(message, opts);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <Toaster
        position="bottom-right"
        theme="system"
        richColors={false}
        toastOptions={{
          classNames: {
            toast: "!rounded-xl !border !border-border !bg-surface !text-text !shadow-pop !font-sans",
            description: "!text-muted",
            actionButton: "!bg-primary !text-on-primary",
            success: "[&_[data-icon]]:!text-success",
            error: "[&_[data-icon]]:!text-danger",
          },
        }}
      />
    </ToastCtx.Provider>
  );
}

export function useConfirm() {
  return (message: string) => window.confirm(message);
}
