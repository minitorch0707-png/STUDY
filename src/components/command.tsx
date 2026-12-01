"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Command } from "cmdk";
import { BookOpen, ClipboardCheck, FileText, Layers, NotebookPen, Search, Sparkles } from "lucide-react";
import { useApi } from "@/lib/client";
import { Icon, type SpriteIcon } from "./shell";

type Row = { id: string; title: string; sub: string | null };
type Index = { courses: Row[]; topics: Row[]; notes: Row[]; decks: Row[]; documents: Row[]; exams: Row[] };

const PAGES: { label: string; href: string; icon: SpriteIcon }[] = [
  { label: "Home", href: "/", icon: "home" },
  { label: "My courses", href: "/courses", icon: "courses" },
  { label: "Tutor", href: "/tutor", icon: "tutor" },
  { label: "Notes", href: "/notes", icon: "notes" },
  { label: "Knowledge map", href: "/map", icon: "map" },
  { label: "Arcade: Blitz and Match", href: "/play", icon: "arcade" },
  { label: "Record a lecture", href: "/record", icon: "mic" },
  { label: "Sketch pad", href: "/sketches", icon: "sketch" },
  { label: "Practice exams", href: "/exams", icon: "practice" },
  { label: "Flashcards", href: "/flashcards", icon: "cards" },
  { label: "Review due flashcards", href: "/flashcards/review", icon: "cards" },
  { label: "Study planner", href: "/planner", icon: "calendar" },
  { label: "Progress", href: "/progress", icon: "grades" },
  { label: "Settings", href: "/settings", icon: "settings" },
];

/** ⌘K / Ctrl+K quick search: jump to any course, topic, note, deck, file or screen. */
export function CommandPalette() {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const { data, reload } = useApi<Index>(open ? "/api/search" : null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    const onOpen = () => setOpen(true);
    document.addEventListener("keydown", onKey);
    window.addEventListener("ll-open-search", onOpen);
    return () => {
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("ll-open-search", onOpen);
    };
  }, []);
  useEffect(() => {
    if (open) void reload();
  }, [open, reload]);
  const go = (href: string) => {
    setOpen(false);
    router.push(href);
  };
  const item = (key: string, label: string, sub: string | null, icon: React.ReactNode, href: string) => (
    <Command.Item key={key} value={`${label} ${sub ?? ""} ${key}`} onSelect={() => go(href)} className="cmdk-item">
      <span className="text-muted">{icon}</span>
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {sub && <span className="max-w-[40%] truncate text-xs text-muted">{sub}</span>}
    </Command.Item>
  );
  return (
    <Command.Dialog open={open} onOpenChange={setOpen} label="Quick search" className="cmdk" overlayClassName="cmdk-overlay">
      <div className="flex items-center gap-2 border-b border-border px-4">
        <Search className="size-4 text-muted" aria-hidden />
        <Command.Input autoFocus placeholder="Jump to a course, topic, note, deck…" className="h-12 flex-1 bg-transparent text-[15px] outline-none placeholder:text-muted" />
        <kbd className="rounded-md border border-border px-1.5 text-[11px] text-muted">Esc</kbd>
      </div>
      <Command.List className="max-h-[60vh] overflow-y-auto p-2">
        {!data && <Command.Loading className="px-3 py-2 text-xs text-muted">Loading your courses…</Command.Loading>}
        <Command.Empty className="px-3 py-6 text-center text-sm text-muted">Nothing found.</Command.Empty>
        {data && (
          <>
            <Command.Group heading="Topics">{data.topics.map((t) => item(`topic-${t.id}`, t.title, t.sub, <Sparkles className="size-4" />, `/tutor/${t.id}`))}</Command.Group>
            <Command.Group heading="Courses">{data.courses.map((c) => item(`course-${c.id}`, c.title, c.sub, <BookOpen className="size-4" />, `/courses/${c.id}`))}</Command.Group>
            <Command.Group heading="Notes">{data.notes.map((n) => item(`note-${n.id}`, n.title, n.sub, <NotebookPen className="size-4" />, `/notes?id=${n.id}`))}</Command.Group>
            <Command.Group heading="Flashcard decks">{data.decks.map((d) => item(`deck-${d.id}`, d.title, d.sub, <Layers className="size-4" />, `/flashcards/${d.id}`))}</Command.Group>
            <Command.Group heading="Practice exams">{data.exams.map((x) => item(`exam-${x.id}`, x.title, x.sub, <ClipboardCheck className="size-4" />, `/exams/${x.id}`))}</Command.Group>
            <Command.Group heading="Files">{data.documents.map((d) => item(`doc-${d.id}`, d.title, d.sub, <FileText className="size-4" />, `/documents/${d.id}`))}</Command.Group>
          </>
        )}
        <Command.Group heading="Go to">{PAGES.map((p) => item(`page-${p.href}`, p.label, null, <Icon name={p.icon} className="size-4" />, p.href))}</Command.Group>
      </Command.List>
    </Command.Dialog>
  );
}
