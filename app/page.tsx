"use client";

import { useState, useRef, useEffect } from "react";

type Msg = { role: "user" | "jarvis"; text: string };

export default function Home() {
  const [messages, setMessages] = useState<Msg[]>([
    { role: "jarvis", text: "Good evening. JARVIS online. How can I help you?" },
  ]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [aiOnline, setAiOnline] = useState<boolean | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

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
