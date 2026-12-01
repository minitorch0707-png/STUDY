"use client";

import { useState } from "react";
import { Download, Share2 } from "lucide-react";
import { Modal } from "./overlay";
import { Button } from "./ui";
import { formatBytes, useApi } from "@/lib/client";

/**
 * Export a course as a ZIP (Markdown notes, copies of your files, flashcards)
 * or a small quiz pack for classmates (questions and answers only).
 */
export function ExportCourse({ courseId, open, onClose }: { courseId: string; open: boolean; onClose: () => void }) {
  const { data } = useApi<{ notes: number; topics: number; files: number; fileBytes: number; cards: number }>(open ? `/api/courses/${courseId}/export?preview=1` : null);
  const [attachments, setAttachments] = useState(true);
  return (
    <Modal open={open} onClose={onClose} title="Export this course">
      <p className="text-sm text-muted">
        A ZIP you can open with Finder or Explorer. Notes are ordinary Markdown files, so they also open in Obsidian or any text editor. It&apos;s a snapshot: changes you make later stay with the copy you edit.
      </p>
      {data && (
        <ul className="mt-4 space-y-1.5 rounded-xl border border-border bg-surface-2 p-4 text-sm">
          <li>✓ {data.topics} topics, listed in README.md</li>
          <li>✓ {data.notes} notes as Markdown</li>
          <li>✓ {data.cards} flashcards as a spreadsheet (CSV)</li>
          <li>
            <label className="flex cursor-pointer items-center gap-2">
              <input type="checkbox" checked={attachments} onChange={(e) => setAttachments(e.target.checked)} className="size-4 accent-[var(--primary)]" />
              Include {data.files} file{data.files === 1 ? "" : "s"} ({formatBytes(data.fileBytes)})
            </label>
          </li>
          <li className="text-muted">Left out: tutor chats, grades and AI settings.</li>
        </ul>
      )}
      <div className="mt-5 flex flex-wrap gap-2">
        <a href={`/api/courses/${courseId}/export${attachments ? "" : "?attachments=0"}`} download onClick={onClose}>
          <Button icon={<Download className="size-4" />}>Download ZIP</Button>
        </a>
        <a href={`/api/courses/${courseId}/quiz-pack`} download>
          <Button variant="secondary" icon={<Share2 className="size-4" />}>
            Share quiz pack
          </Button>
        </a>
      </div>
      <p className="mt-3 text-xs text-muted">The quiz pack has only your flashcard questions and answers, for classmates. No slides, notes, recordings or grades.</p>
    </Modal>
  );
}
