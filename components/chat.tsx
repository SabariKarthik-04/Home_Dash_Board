"use client";
import { useEffect, useRef, useState } from "react";
import { removeMessage, sendMessage } from "@/lib/actions/home";
import type { Message } from "@/lib/types";
import { ActionButton } from "./forms";
import { Icon } from "./icon";
import { usePoll } from "./use-poll";

const day = (t: number) => new Date(t).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
const time = (t: number) => new Date(t).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });

export function Chat({ me, admin }: { me: number; admin: boolean }) {
  const { data: messages, failed, reload } = usePoll<Message[]>("/api/chat", 3000);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string>();
  const list = useRef<HTMLDivElement>(null);
  const follow = useRef(true); // stay at the newest message unless the reader scrolled up
  const newest = messages?.at(-1)?.id;
  useEffect(() => {
    if (follow.current) list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [newest]);

  async function send() {
    if (sending || !draft.trim()) return;
    setSending(true);
    try {
      const result = await sendMessage(draft);
      setError(result.error);
      if (result.ok) { setDraft(""); follow.current = true; await reload(); }
    } catch {
      setError("Not sent. Check your connection and try again.");
    }
    setSending(false);
  }

  return (
    <section className="card chat">
      <div className="messages" ref={list} role="log" aria-label="Messages" tabIndex={0}
        onScroll={(e) => { const el = e.currentTarget; follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80; }}>
        {!messages && <p className="muted">{failed ? "Can’t load messages. Trying again." : "Loading messages…"}</p>}
        {messages?.length === 0 && <p className="muted">No messages yet. Say hello to everyone at home.</p>}
        {messages?.map((m, i) => {
          const before = messages[i - 1];
          const newDay = !before || day(before.created_at) !== day(m.created_at);
          const grouped = !newDay && before.user_id === m.user_id && m.created_at - before.created_at < 5 * 60_000;
          return (
            <div key={m.id}>
              {newDay && <p className="day-break muted small">{day(m.created_at)}</p>}
              <div className={`bubble ${m.user_id === me ? "mine" : ""} ${grouped ? "grouped" : ""}`}>
                {!grouped && <p className="small"><b>{m.user_id === me ? "You" : m.username ?? "Former member"}</b> <span className="muted">{time(m.created_at)}</span></p>}
                <div className="row">
                  <p className="text">{m.body}</p>
                  {(admin || m.user_id === me) && (
                    <ActionButton className="icon-button faint" aria-label="Delete message" confirm="Delete this message for everyone?"
                      action={async () => { const r = await removeMessage(m.id); await reload(); return r; }}>
                      <Icon name="close" size={14} />
                    </ActionButton>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
      {(error || (failed && messages)) && <p className="message bad" role="alert">{error ?? "Connection lost. Trying again."}</p>}
      <form className="row composer" onSubmit={(e) => { e.preventDefault(); void send(); }}>
        <textarea aria-label="Message" placeholder="Message everyone at home" rows={1} maxLength={2000} value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send(); } }} />
        <button className="button primary" disabled={sending || !draft.trim()}>Send</button>
      </form>
    </section>
  );
}
