"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { ArrowLeft, Check, Download, Pencil, Plus, Sparkles, Trash2, X, RefreshCw } from "lucide-react";
import { Badge, Button, ButtonLink, buttonClass, Card, EmptyState, ErrorNote, Field, Skeleton, Textarea } from "@/components/ui";
import { useToast } from "@/components/overlay";
import { ImageCardsButton, OcclusionView, parseOcclusion } from "@/components/image-cards";
import { api, formatDate, useApi } from "@/lib/client";

interface CardRow {
  id: string;
  occlusion?: string | null;
  front: string;
  back: string;
  state: string;
  interval_days: number;
  due_at: string;
  reps: number;
  lapses: number;
  source_label?: string | null;
  source_document?: string | null;
  source_document_id?: string | null;
  source_section_idx?: number | null;
}
interface DeckData {
  deck: { id: string; title: string; topic_id: string | null; course_title: string; card_count: number; status: string; status_detail?: string | null } | undefined;
  cards: CardRow[];
}

function CardEditor({ initial, onSave, onCancel }: { initial?: { front: string; back: string }; onSave: (f: string, b: string) => Promise<void>; onCancel?: () => void }) {
  const [front, setFront] = useState(initial?.front ?? "");
  const [back, setBack] = useState(initial?.back ?? "");
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="grid gap-3 sm:grid-cols-2"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        await onSave(front, back);
        setBusy(false);
        if (!initial) {
          setFront("");
          setBack("");
        }
      }}
    >
      <Field label="Front (question or term)">
        <Textarea rows={3} required value={front} onChange={(e) => setFront(e.target.value)} />
      </Field>
      <Field label="Back (answer)">
        <Textarea rows={3} required value={back} onChange={(e) => setBack(e.target.value)} />
      </Field>
      <div className="flex justify-end gap-2 sm:col-span-2">
        {onCancel && (
          <Button type="button" variant="ghost" size="sm" onClick={onCancel} icon={<X className="size-3.5" />}>
            Cancel
          </Button>
        )}
        <Button type="submit" size="sm" loading={busy} icon={initial ? <Check className="size-3.5" /> : <Plus className="size-3.5" />}>
          {initial ? "Save" : "Add card"}
        </Button>
      </div>
    </form>
  );
}

const stateLabel = (c: CardRow) => (c.state === "new" ? "New" : c.state === "review" && c.interval_days >= 21 ? "Mastered" : c.state === "review" ? "Reviewing" : "Learning");

export default function DeckPage() {
  const { deckId } = useParams<{ deckId: string }>();
  const toast = useToast();
  const [editing, setEditing] = useState<string | null>(null);
  const [regenerating, setRegenerating] = useState<string | null>(null);
  const { data, error, reload } = useApi<DeckData>(`/api/decks/${deckId}`, { poll: (d) => (d?.deck?.status === "generating" ? 2000 : false) });
  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!data?.deck) return <Skeleton className="h-72" />;
  const { deck, cards } = data;

  return (
    <div className="animate-rise">
      <Link href="/flashcards" className="inline-flex items-center gap-1 text-[13px] text-muted hover:text-text">
        <ArrowLeft className="size-3.5" /> Flashcards
      </Link>
      <div className="mb-6 mt-1.5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{deck.title}</h1>
          <p className="text-sm text-muted">
            {deck.course_title} · {cards.length} cards
          </p>
        </div>
        <div className="flex gap-2">
          {deck.topic_id && (
            <Button
              variant="secondary"
              loading={deck.status === "generating"}
              onClick={async () => {
                try {
                  await api(`/api/topics/${deck.topic_id}/flashcards`, { method: "POST", json: { count: 8 } });
                  toast("Adding more cards…");
                  reload();
                } catch (e) {
                  toast((e as Error).message, "error");
                }
              }}
              icon={<Sparkles className="size-4" />}
            >
              Generate more
            </Button>
          )}
          <ImageCardsButton deckId={deck.id} onCreated={reload} />
          {cards.length > 0 && (
            <a href={`/api/decks/${deck.id}/anki`} download className={buttonClass("secondary")} title="Download this deck for Anki, AnkiDroid or AnkiMobile">
              <Download className="size-4" aria-hidden /> Export to Anki
            </a>
          )}
          {cards.length > 0 && <ButtonLink href={`/flashcards/review?deck=${deck.id}`}>Study deck</ButtonLink>}
        </div>
      </div>

      {deck.status_detail && deck.status !== "generating" && <p className="mb-4 text-sm text-muted">{deck.status_detail}</p>}
      <Card className="mb-5 p-5">
        <CardEditor
          onSave={async (front, back) => {
            await api(`/api/decks/${deckId}/cards`, { method: "POST", json: { front, back } });
            reload();
          }}
        />
      </Card>

      {!cards.length ? (
        <Card>
          <EmptyState art="no-decks" title="This deck is empty" body="Add your first card above." />
        </Card>
      ) : (
        <Card>
          <ul className="divide-y divide-border" data-animate>
            {cards.map((c) => (
              <li key={c.id} className="px-5 py-4">
                {editing === c.id ? (
                  <CardEditor
                    initial={c}
                    onCancel={() => setEditing(null)}
                    onSave={async (front, back) => {
                      await api(`/api/cards/${c.id}`, { method: "PATCH", json: { front, back } });
                      setEditing(null);
                      reload();
                    }}
                  />
                ) : (
                  <div className="group flex gap-4">
                    <div className="grid min-w-0 flex-1 gap-1 sm:grid-cols-2 sm:gap-6">
                      <div className="text-sm font-medium">
                        {parseOcclusion(c.occlusion) ? <OcclusionView occ={parseOcclusion(c.occlusion)!} className="max-w-[220px] [&_img]:max-h-28" /> : c.front}
                      </div>
                      <div className="text-sm text-text-2">
                        {c.back}
                        {c.source_document_id ? (
                          <Link href={`/documents/${c.source_document_id}${c.source_section_idx != null ? `?s=${c.source_section_idx}` : ""}`} className="mt-1 block text-[12px] text-primary-text hover:underline">
                            {c.source_document}
                            {c.source_label ? `, ${c.source_label}` : ""}
                          </Link>
                        ) : (
                          <span className="mt-1 block text-[12px] text-muted">No linked slide</span>
                        )}
                      </div>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1.5">
                      <Badge tone={stateLabel(c) === "Mastered" ? "success" : c.state === "new" ? "neutral" : "primary"}>{stateLabel(c)}</Badge>
                      {c.state !== "new" && <span className="text-[11px] text-muted">due {formatDate(c.due_at)}</span>}
                      <div className="flex gap-0.5 opacity-60 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                        <button onClick={() => setEditing(c.id)} className="rounded-md p-1 text-muted hover:bg-surface-2 hover:text-text" aria-label="Edit card" title="Edit card">
                          <Pencil className="size-3.5" />
                        </button>
                        {c.source_document_id && (
                          <button
                            onClick={async () => {
                              setRegenerating(c.id);
                              try {
                                const r = await api<{ ok: boolean; reason?: string }>(`/api/cards/${c.id}/regenerate`, { method: "POST" });
                                toast(r.ok ? "Card rewritten from its slide" : (r.reason ?? "Couldn't rewrite this card"), r.ok ? undefined : "error");
                                reload();
                              } catch (e) {
                                toast((e as Error).message, "error");
                              } finally {
                                setRegenerating(null);
                              }
                            }}
                            disabled={regenerating === c.id}
                            className="rounded-md p-1 text-muted hover:bg-surface-2 hover:text-text disabled:opacity-50"
                            aria-label="Regenerate this card"
                            title="Regenerate this card from its slide"
                          >
                            <RefreshCw className={`size-3.5 ${regenerating === c.id ? "animate-spin" : ""}`} />
                          </button>
                        )}
                        <button
                          onClick={async () => {
                            await api(`/api/cards/${c.id}`, { method: "DELETE" });
                            reload();
                          }}
                          className="rounded-md p-1 text-muted hover:bg-surface-2 hover:text-danger"
                          aria-label="Delete card"
                        >
                          <Trash2 className="size-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
