"use client";

import clsx, { type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import Link from "next/link";
import { Loader2 } from "lucide-react";
import { forwardRef, type ComponentProps, type ReactNode } from "react";
import { Margin } from "./margin";

/** Join class names; later Tailwind classes win (so a passed `w-24` beats a default `w-full`). */
export const cn = (...c: ClassValue[]) => twMerge(clsx(c));

type Variant = "primary" | "secondary" | "ghost" | "danger" | "soft";
type Size = "sm" | "md" | "lg";

const variants: Record<Variant, string> = {
  primary: "bg-primary text-on-primary hover:bg-primary-hover shadow-[inset_0_1px_0_color-mix(in_oklab,var(--color-light)_35%,transparent)]",
  secondary: "bg-surface text-text border border-border hover:bg-surface-2 hover:border-border-strong",
  ghost: "text-text-2 hover:bg-surface-2 hover:text-text",
  danger: "bg-danger text-on-primary hover:opacity-90",
  soft: "bg-primary-soft text-primary-text hover:bg-primary-soft/80",
};
const sizes: Record<Size, string> = {
  sm: "h-8 px-3.5 text-[13px] gap-1.5 rounded-full",
  md: "h-10 px-5 text-sm gap-2 rounded-full",
  lg: "h-12 px-6 text-[15px] gap-2 rounded-full",
};

export function buttonClass(variant: Variant = "primary", size: Size = "md", extra?: string) {
  return cn(
    "inline-flex items-center justify-center font-semibold whitespace-nowrap transition-[color,background-color,border-color,transform] duration-150 active:translate-y-px disabled:opacity-50 disabled:pointer-events-none select-none",
    variants[variant],
    sizes[size],
    extra,
  );
}

export const Button = forwardRef<HTMLButtonElement, ComponentProps<"button"> & { variant?: Variant; size?: Size; loading?: boolean; icon?: ReactNode }>(
  function Button({ variant = "primary", size = "md", loading, icon, className, children, disabled, ...rest }, ref) {
    return (
      <button ref={ref} className={buttonClass(variant, size, className)} disabled={disabled || loading} {...rest}>
        {loading ? <Loader2 className="size-4 animate-spin" aria-hidden /> : icon}
        {children}
      </button>
    );
  },
);

export function ButtonLink({ href, variant = "primary", size = "md", className, icon, children }: { href: string; variant?: Variant; size?: Size; className?: string; icon?: ReactNode; children: ReactNode }) {
  return (
    <Link href={href} className={buttonClass(variant, size, className)}>
      {icon}
      {children}
    </Link>
  );
}

export function Card({ className, children, ...rest }: ComponentProps<"div">) {
  return (
    <div className={cn("rounded-card border border-border bg-surface shadow-card", className)} {...rest}>
      {children}
    </div>
  );
}

export function CardHeader({ title, subtitle, action, icon }: { title: ReactNode; subtitle?: ReactNode; action?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3 px-5 pt-5">
      <div className="flex items-start gap-3 min-w-0">
        {icon && <div className="mt-0.5 text-muted">{icon}</div>}
        <div className="min-w-0">
          <h2 className="text-[15px] font-semibold tracking-tight">{title}</h2>
          {subtitle && <p className="text-[13px] text-muted mt-0.5">{subtitle}</p>}
        </div>
      </div>
      {action}
    </div>
  );
}

type Tone = "neutral" | "primary" | "success" | "warning" | "danger";
const tones: Record<Tone, string> = {
  neutral: "bg-surface-2 text-text-2",
  primary: "bg-primary-soft text-primary-text",
  success: "bg-success-soft text-success",
  warning: "bg-warning-soft text-warning",
  danger: "bg-danger-soft text-danger",
};
export function Badge({ tone = "neutral", className, children }: { tone?: Tone; className?: string; children: ReactNode }) {
  return <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11.5px] font-medium whitespace-nowrap", tones[tone], className)}>{children}</span>;
}

const field = "w-full rounded-inner border border-field bg-surface px-3 text-sm text-text placeholder:text-muted/80 transition-colors hover:border-text-2 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/25 disabled:opacity-60";
export const Input = forwardRef<HTMLInputElement, ComponentProps<"input">>(function Input({ className, ...rest }, ref) {
  return <input ref={ref} className={cn(field, "h-10", className)} {...rest} />;
});
export const Textarea = forwardRef<HTMLTextAreaElement, ComponentProps<"textarea">>(function Textarea({ className, ...rest }, ref) {
  return <textarea ref={ref} className={cn(field, "py-2.5 leading-relaxed", className)} {...rest} />;
});
export function Select({ className, children, ...rest }: ComponentProps<"select">) {
  return (
    <select className={cn(field, "h-10 pr-8 appearance-none bg-[length:16px] bg-[right_10px_center] bg-no-repeat", className)} style={{ backgroundImage: "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%236e7389' stroke-width='2'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E\")" }} {...rest}>
      {children}
    </select>
  );
}
export function Field({ label, hint, children, htmlFor }: { label: string; hint?: ReactNode; children: ReactNode; htmlFor?: string }) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={htmlFor} className="block text-[13px] font-medium text-text-2">
        {label}
      </label>
      {children}
      {hint && <p className="text-xs text-muted">{hint}</p>}
    </div>
  );
}

export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={cn("size-4 animate-spin text-muted", className)} aria-label="Loading" />;
}

export function ProgressBar({ value, tone = "primary", className, label }: { value: number; tone?: "primary" | "success" | "warning" | "danger"; className?: string; label?: string }) {
  const color = { primary: "bg-primary", success: "bg-success", warning: "bg-warning", danger: "bg-danger" }[tone];
  const pct = Math.max(0, Math.min(100, value * 100));
  return (
    <div className={cn("h-1.5 w-full overflow-hidden rounded-full bg-surface-3", className)} role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
      <div className={cn("h-full w-full origin-left rounded-full transition-transform duration-500", color)} style={{ transform: `scaleX(${pct / 100})` }} />
    </div>
  );
}

export type EmptyArt = "no-activity" | "no-cards-due" | "no-courses" | "no-decks" | "no-documents" | "no-events" | "no-exams" | "no-grades" | "no-notes" | "no-plan" | "no-progress" | "no-topics";

/**
 * Empty screens: the illustration from public/brand/empty.svg with Margin
 * peeking in, a plain title, and one real next action.
 */
export function EmptyState({ icon, art, hero, title, body, action, className }: { icon?: ReactNode; art?: EmptyArt; hero?: ReactNode; title: string; body?: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-col items-center justify-center text-center px-6 py-12", className)}>
      {hero ? (
        <div className="mb-3">{hero}</div>
      ) : art ? (
        <div className="empty-art relative mb-5" aria-hidden>
          <svg viewBox="0 0 96 96" className="size-20">
            <use href={`/brand/empty.svg#${art}`} />
          </svg>
          <Margin state={art === "no-cards-due" ? "saved" : "ready"} size={40} className="absolute -bottom-2 -right-6" />
        </div>
      ) : (
        <div className="mb-4 grid size-12 place-items-center rounded-2xl bg-primary-soft text-primary-text">{icon}</div>
      )}
      <h3 className="text-[15px] font-semibold">{title}</h3>
      {body && <p className="mt-1.5 max-w-sm text-sm text-muted leading-relaxed">{body}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function PageHeader({ title, subtitle, actions, eyebrow }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode; eyebrow?: ReactNode }) {
  return (
    <div className="mb-7 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {/* eyebrow: kept as a prop for callers, no longer drawn (Dusk opens with the heading) */}
        <h1 className="text-[32px] leading-[1.06] sm:text-[40px]" data-eyebrow={typeof eyebrow === "string" ? eyebrow : undefined}>{title}</h1>
        {subtitle && <p className="mt-2 max-w-2xl text-[15.5px] text-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("skeleton rounded-xl", className)} />;
}

export function ErrorNote({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("rounded-xl border border-danger/25 bg-danger-soft px-4 py-3 text-sm text-danger", className)} role="alert">{children}</div>;
}

export function InfoNote({ children, tone = "neutral", className, icon }: { children: ReactNode; tone?: "neutral" | "warning" | "primary" | "success"; className?: string; icon?: ReactNode }) {
  const t = { neutral: "bg-surface-2 text-text-2 border-border", warning: "bg-warning-soft text-warning border-warning/20", primary: "bg-primary-soft text-primary-text border-primary/15", success: "bg-success-soft text-success border-success/20" }[tone];
  return (
    <div className={cn("flex gap-2.5 rounded-xl border px-4 py-3 text-sm leading-relaxed", t, className)}>
      {icon && <div className="mt-0.5 shrink-0">{icon}</div>}
      <div className="min-w-0">{children}</div>
    </div>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="inline-flex min-w-5 items-center justify-center rounded-md border border-border-strong bg-surface px-1.5 text-[11px] text-muted">{children}</kbd>;
}

export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: { id: T; label: string; count?: number }[]; value: T; onChange: (v: T) => void }) {
  return (
    <div role="tablist" className="flex gap-5 overflow-x-auto border-b border-border">
      {tabs.map((t) => (
        <button
          key={t.id}
          role="tab"
          aria-selected={value === t.id}
          onClick={() => onChange(t.id)}
          className={cn(
            "-mb-px flex items-center gap-2 whitespace-nowrap border-b-2 py-2.5 text-[14px] font-medium transition-colors",
            value === t.id ? "border-primary text-text" : "border-transparent text-muted hover:text-text",
          )}
        >
          <span className={cn("size-1.5 rounded-full", value === t.id ? "bg-primary" : "bg-transparent")} aria-hidden />
          {t.label}
          {t.count !== undefined && <span className="text-[11px] text-muted">{t.count}</span>}
        </button>
      ))}
    </div>
  );
}
