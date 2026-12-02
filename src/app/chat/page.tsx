"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowUp, BookOpen, MessageSquarePlus, Square, Trash2 } from "lucide-react";
import { Button, Skeleton, cn } from "@/components/ui";
import { Markdown, SourceList } from "@/components/learning";
import { Margin } from "@/components/margin";
import { api, useApi } from "@/lib/client";
import type { SourceRef } from "@/lib/rag/retrieve";

/**
 * Chat: an open conversation like ChatGPT, separate from the topic Tutor.
 * With "Use my courses" on, answers draw on your slides and cite them.
 */
interface Turn {
  id: string;
  role: "user" | "assistant";
  content: string;
  sources: SourceRef[];
}

const SUGGESTIONS = ["Quiz me on what I studied this week", "Explain the difference between two ideas from my courses", "Make me a study plan for my next exam", "Summarise my last lecture in 5 bullet points"];

function ChatInner() {
  const router = useRouter();
  const params = useSearchParams();
  const { data: list, reload: reloadList } = useApi<{ chats: { id: string; title: string; updated_at: string }[] }>("/api/chats");
  const [chatId, setChatId] = useState<string | null>(params.get("c"));
  const [turns, setTurns] = useState<Turn[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [useCourses, setUseCourses] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const started = useRef(false);

  // Open a conversation.
  useEffect(() => {
    if (!chatId) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setTurns([]);
      return;
    }
    if (busy) return;
    void api<{ turns: Turn[] }>(`/api/chats/${chatId}`)
      .then((c) => setTurns(c.turns))
      .catch(() => setChatId(null));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chatId]);

  // A question passed from Home's "Ask anything" bar.
  useEffect(() => {
    const q = params.get("q");
    if (q && !started.current) {
      started.current = true;
      void send(q, true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [turns]);

  async function send(text: string, fresh = false) {
    const message = text.trim();
    if (!message || busy) return;
    setErr(null);
    setInput("");
    setBusy(true);
    let id = fresh ? null : chatId;
    if (!id) {
      id = (await api<{ id: string }>("/api/chats", { method: "POST", json: {} })).id;
      setChatId(id);
      router.replace(`/chat?c=${id}`);
    }
    const userTurn: Turn = { id: `u-${Date.now()}`, role: "user", content: message, sources: [] };
    const reply: Turn = { id: `a-${Date.now()}`, role: "assistant", content: "", sources: [] };
    setTurns((t) => [...(fresh ? [] : t), userTurn, reply]);
    abort.current = new AbortController();
    try {
      const res = await fetch(`/api/chats/${id}/messages`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message, useCourses }), signal: abort.current.signal });
      if (!res.ok || !res.body) throw new Error((await res.json().catch(() => ({}))).error ?? "The AI couldn't answer right now.");
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let nl;
        while ((nl = buf.indexOf("\n")) >= 0) {
          const ev = JSON.parse(buf.slice(0, nl));
          buf = buf.slice(nl + 1);
          if (ev.type === "sources") reply.sources = ev.sources;
          if (ev.type === "text") reply.content += ev.text;
          if (ev.type === "error") throw new Error(ev.message);
          setTurns((t) => t.map((x) => (x.id === reply.id ? { ...reply } : x)));
        }
      }
    } catch (e) {
      if ((e as Error).name !== "AbortError") setErr((e as Error).message);
    } finally {
      setBusy(false);
      abort.current = null;
      reloadList();
    }
  }

  async function remove(id: string) {
    await api(`/api/chats/${id}`, { method: "DELETE" });
    if (id === chatId) {
      setChatId(null);
      router.replace("/chat");
    }
    reloadList();
  }

  return (
    <div className="-my-2 flex h-[calc(100vh-7rem)] min-h-[520px] gap-5 lg:h-[calc(100vh-5rem)]">
      {/* Conversations */}
      <aside className="hidden w-60 shrink-0 flex-col lg:flex">
        <Button
          variant="secondary"
          icon={<MessageSquarePlus className="size-4" />}
          onClick={() => {
            setChatId(null);
            router.replace("/chat");
          }}
        >
          New chat
        </Button>
        <div className="mt-3 flex-1 space-y-0.5 overflow-y-auto">
          {!list ? (
            <Skeleton className="h-24" />
          ) : (
            list.chats.map((c) => (
              <div key={c.id} className={cn("group flex items-center rounded-lg", c.id === chatId ? "bg-primary-soft" : "hover:bg-surface-2")}>
                <button
                  onClick={() => {
                    setChatId(c.id);
                    router.replace(`/chat?c=${c.id}`);
                  }}
                  className={cn("min-w-0 flex-1 truncate px-3 py-2 text-left text-sm", c.id === chatId ? "font-medium text-primary-text" : "text-text-2")}
                >
                  {c.title}
                </button>
                <button onClick={() => remove(c.id)} className="mr-1 hidden rounded p-1 text-muted hover:text-danger group-hover:block" aria-label={`Delete "${c.title}"`}>
                  <Trash2 className="size-3.5" />
                </button>
              </div>
            ))
          )}
        </div>
      </aside>

      {/* Conversation */}
      <section className="flex min-w-0 flex-1 flex-col">
        <div className="flex-1 overflow-y-auto pr-1">
          {turns.length === 0 ? (
            <div className="mx-auto flex max-w-xl flex-col items-center pt-[10vh] text-center">
              <Margin state="ready" size={72} />
              <h1 className="mt-3 text-3xl font-semibold tracking-tight">What can I help with?</h1>
              <p className="mt-2 text-sm text-muted">Ask anything. With “Use my courses” on, I&apos;ll look through your slides and show where each answer comes from.</p>
              <div className="mt-6 grid w-full gap-2">
                {SUGGESTIONS.map((s) => (
                  <button key={s} onClick={() => send(s, true)} className="truncate rounded-inner border border-border bg-surface px-4 py-3 text-left text-sm transition-colors hover:border-primary hover:bg-surface-2">
                    {s}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="mx-auto max-w-3xl space-y-6 py-4">
              {turns.map((t) =>
                t.role === "user" ? (
                  <div key={t.id} className="flex justify-end">
                    <div className="max-w-[80%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-primary px-4 py-2.5 text-[15px] text-on-primary">{t.content}</div>
                  </div>
                ) : (
                  <div key={t.id} className="flex gap-3">
                    <Margin state={busy && !t.content ? "thinking" : "ready"} size={32} className="mt-0.5 shrink-0" />
                    <div className="min-w-0 flex-1">
                      {t.content ? <Markdown text={t.content} sources={t.sources} /> : <p className="text-sm text-muted">{useCourses ? "Looking through your courses…" : "Thinking…"}</p>}
                      {t.sources.length > 0 && t.content && (
                        <div className="mt-3">
                          <SourceList sources={t.sources.filter((s) => t.content.includes(`S${s.n}`))} />
                        </div>
                      )}
                    </div>
                  </div>
                ),
              )}
              {err && <p className="rounded-xl bg-danger/10 px-4 py-3 text-sm text-danger">{err}</p>}
              <div ref={end} />
            </div>
          )}
        </div>

        <form
          className="mx-auto mt-3 w-full max-w-3xl"
          onSubmit={(e) => {
            e.preventDefault();
            void send(input);
          }}
        >
          <div className="rounded-card border border-border bg-surface p-2 shadow-card">
            <textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void send(input);
                }
              }}
              rows={2}
              placeholder="Message LectureLab…"
              aria-label="Message"
              className="w-full resize-none rounded-inner border border-field bg-transparent px-3 py-2 text-[15px] outline-none transition-colors focus:border-primary"
            />
            <div className="flex items-center justify-between px-1">
              <button type="button" onClick={() => setUseCourses((v) => !v)} aria-pressed={useCourses} className={cn("inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium", useCourses ? "border-primary/40 bg-primary-soft text-primary-text" : "border-border text-muted")}>
                <BookOpen className="size-3.5" /> {useCourses ? "Using my courses" : "General chat"}
              </button>
              {busy ? (
                <button type="button" onClick={() => abort.current?.abort()} className="grid size-8 place-items-center rounded-full bg-text text-surface" aria-label="Stop">
                  <Square className="size-3.5" />
                </button>
              ) : (
                <button disabled={!input.trim()} className="grid size-8 place-items-center rounded-full bg-primary text-on-primary disabled:opacity-40" aria-label="Send">
                  <ArrowUp className="size-4" />
                </button>
              )}
            </div>
          </div>
          <p className="mt-1.5 text-center text-[11px] text-muted">Runs on this computer. Check important facts against your slides.</p>
        </form>
      </section>
    </div>
  );
}

export default function ChatPage() {
  return (
    <Suspense>
      <ChatInner />
    </Suspense>
  );
}
