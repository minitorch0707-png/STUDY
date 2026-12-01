"use client";

import { useEffect, useRef } from "react";
import { EditorContent, useEditor, useEditorState, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Markdown } from "@tiptap/markdown";
import Highlight from "@tiptap/extension-highlight";
import TaskList from "@tiptap/extension-task-list";
import TaskItem from "@tiptap/extension-task-item";
import Placeholder from "@tiptap/extension-placeholder";
import { Bold, Code, Heading2, Heading3, Highlighter, Italic, List, ListChecks, ListOrdered, Quote, Redo2, Strikethrough, Undo2 } from "lucide-react";
import { cn } from "./ui";

/**
 * Rich note editor (Tiptap, MIT). Students format notes like a normal
 * document (headings, highlights, checklists), while notes are still saved as
 * Markdown, so the tutor, mind maps, Listen mode and exports keep working.
 */
export function RichEditor({ value, onChange, placeholder }: { value: string; onChange: (markdown: string) => void; placeholder?: string }) {
  const last = useRef(value);
  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({ link: { openOnClick: false } }),
      Markdown,
      Highlight,
      TaskList,
      TaskItem.configure({ nested: true }),
      Placeholder.configure({ placeholder: placeholder ?? "Write your notes…" }),
    ],
    content: value,
    contentType: "markdown",
    editorProps: { attributes: { class: "prose-ll rich-editor min-h-[50vh] focus:outline-none", "aria-label": "Note text" } },
    onUpdate: ({ editor }) => {
      const md = editor.getMarkdown();
      last.current = md;
      onChange(md);
    },
  });
  // Outside changes (e.g. the tutor updated the note) replace the content.
  useEffect(() => {
    if (editor && value !== last.current) {
      last.current = value;
      editor.commands.setContent(value, { contentType: "markdown", emitUpdate: false });
    }
  }, [editor, value]);

  return (
    <div className="rounded-xl border border-border bg-surface">
      {editor && <Toolbar editor={editor} />}
      <div className="px-4 py-3">
        <EditorContent editor={editor} />
      </div>
    </div>
  );
}

function Toolbar({ editor }: { editor: Editor }) {
  const s = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      h2: e.isActive("heading", { level: 2 }),
      h3: e.isActive("heading", { level: 3 }),
      bold: e.isActive("bold"),
      italic: e.isActive("italic"),
      strike: e.isActive("strike"),
      highlight: e.isActive("highlight"),
      bullet: e.isActive("bulletList"),
      ordered: e.isActive("orderedList"),
      task: e.isActive("taskList"),
      quote: e.isActive("blockquote"),
      code: e.isActive("code"),
      undo: e.can().undo(),
      redo: e.can().redo(),
    }),
  });
  const btn = (label: string, active: boolean, run: () => void, Icon: typeof Bold, disabled = false) => (
    <button
      key={label}
      type="button"
      onClick={run}
      disabled={disabled}
      aria-label={label}
      aria-pressed={active}
      title={label}
      className={cn("rounded-md p-1.5 transition-colors disabled:opacity-40", active ? "bg-primary-soft text-primary-text" : "text-muted hover:bg-surface-2 hover:text-text")}
    >
      <Icon className="size-4" />
    </button>
  );
  const c = () => editor.chain().focus();
  return (
    <div className="sticky top-0 z-10 flex flex-wrap items-center gap-0.5 rounded-t-xl border-b border-border bg-surface/95 px-2 py-1.5 backdrop-blur" role="toolbar" aria-label="Formatting">
      {btn("Heading", s.h2, () => c().toggleHeading({ level: 2 }).run(), Heading2)}
      {btn("Subheading", s.h3, () => c().toggleHeading({ level: 3 }).run(), Heading3)}
      <span className="mx-1 h-5 w-px bg-border" aria-hidden />
      {btn("Bold", s.bold, () => c().toggleBold().run(), Bold)}
      {btn("Italic", s.italic, () => c().toggleItalic().run(), Italic)}
      {btn("Strikethrough", s.strike, () => c().toggleStrike().run(), Strikethrough)}
      {btn("Highlight", s.highlight, () => c().toggleHighlight().run(), Highlighter)}
      {btn("Inline code", s.code, () => c().toggleCode().run(), Code)}
      <span className="mx-1 h-5 w-px bg-border" aria-hidden />
      {btn("Bullet list", s.bullet, () => c().toggleBulletList().run(), List)}
      {btn("Numbered list", s.ordered, () => c().toggleOrderedList().run(), ListOrdered)}
      {btn("Checklist", s.task, () => c().toggleTaskList().run(), ListChecks)}
      {btn("Quote", s.quote, () => c().toggleBlockquote().run(), Quote)}
      <span className="mx-1 h-5 w-px bg-border" aria-hidden />
      {btn("Undo", false, () => c().undo().run(), Undo2, !s.undo)}
      {btn("Redo", false, () => c().redo().run(), Redo2, !s.redo)}
    </div>
  );
}
