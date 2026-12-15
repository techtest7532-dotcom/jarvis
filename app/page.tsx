"use client";

import { useState, useRef, useEffect } from "react";

type Msg = { role: "user" | "jarvis"; text: string };

export default function Home() {
  const [messages, setMessages] = useState<Msg[]>([
    { role: "jarvis", text: "Good evening. JARVIS online. How can I help you?" },
  ]);
  const [input, setInput] = useState("");
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  function send() {
    const text = input.trim();
    if (!text) return;
    setMessages((m) => [
      ...m,
      { role: "user", text },
      { role: "jarvis", text: "AI brain abhi connected nahi hai. Phase 1C mein Groq jodenge." },
    ]);
    setInput("");
  }

  return (
    <main className="app">
      <header className="header">
        <div className="title">JARVIS</div>
        <div className="chips">
          <span className="chip"><span className="dot on" /> System</span>
          <span className="chip"><span className="dot" /> AI</span>
          <span className="chip"><span className="dot" /> Voice</span>
        </div>
      </header>

      <section className="chat">
        {messages.map((m, i) => (
          <div key={i} className={"msg " + m.role}>{m.text}</div>
        ))}
        <div ref={endRef} />
      </section>

      <div className="inputbar">
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && send()}
          placeholder="Message JARVIS..."
        />
        <button className="btn" onClick={send}>Send</button>
      </div>
    </main>
  );
}
