"use client";

import { useState, useRef, useEffect } from "react";

type Msg = { role: "user" | "jarvis"; text: string };

const STORAGE_KEY = "jarvis_chat_v1";
const GREETING: Msg = {
  role: "jarvis",
  text: "Good evening. JARVIS online. How can I help you?",
};

export default function ChatInterface() {
  const [messages, setMessages] = useState<Msg[]>([GREETING]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [aiOnline, setAiOnline] = useState<boolean | null>(null);
  const [loaded, setLoaded] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  // Load saved chat once
  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const valid = parsed.filter(
            (m) =>
              m &&
              (m.role === "user" || m.role === "jarvis") &&
              typeof m.text === "string"
          );
          if (valid.length > 0) setMessages(valid);
        }
      }
    } catch {
      // ignore broken storage
    }
    setLoaded(true);
  }, []);

  // Save chat whenever it changes
  useEffect(() => {
    if (!loaded) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(messages.slice(-100)));
    } catch {
      // ignore storage errors
    }
  }, [messages, loaded]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

  function newChat() {
    if (loading) return;
    setMessages([GREETING]);
  }

  async function send() {
    const text = input.trim();
    if (!text || loading) return;

    const updated: Msg[] = [...messages, { role: "user", text }];
    setMessages(updated);
    setInput("");
    setLoading(true);

    const history = updated.slice(-20).map((m) => ({
      role: m.role === "user" ? "user" : "assistant",
      content: m.text,
    }));

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: history }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Request failed");
      setMessages((m) => [...m, { role: "jarvis", text: data.reply }]);
      setAiOnline(true);
    } catch {
      setAiOnline(false);
      setMessages((m) => [
        ...m,
        { role: "jarvis", text: "Sorry, AI se connect nahi ho paya. Thodi der baad try karo." },
      ]);
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="app">
      <header className="header">
        <div className="title">JARVIS</div>
        <div className="chips">
          <span className="chip"><span className="dot on" /> System</span>
          <span className="chip">
            <span className={aiOnline ? "dot on" : "dot"} /> AI
          </span>
          <span className="chip"><span className="dot" /> Voice</span>
          <button className="btn small" onClick={newChat}>New chat</button>
        </div>
      </header>

      <section className="chat">
        {messages.map((m, i) => (
          <div key={i} className={"msg " + m.role}>{m.text}</div>
        ))}
        {loading && <div className="msg jarvis">Thinking...</div>}
        <div ref={endRef} />
      </section>

      <div className="inputbar">
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && send()}
          placeholder="Message JARVIS..."
        />
        <button className="btn" onClick={send} disabled={loading}>Send</button>
      </div>
    </main>
  );
}
