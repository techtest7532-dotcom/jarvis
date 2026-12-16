"use client";

import { useState, useEffect } from "react";
import ChatInterface from "@/components/ChatInterface";

export default function Page() {
  const [authed, setAuthed] = useState<boolean | null>(null);
  const [passcode, setPasscode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetch("/api/auth/status", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => setAuthed(Boolean(d.authed)))
      .catch(() => setAuthed(false));
  }, []);

  async function login() {
    if (!passcode || busy) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ passcode }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Login failed");
      setPasscode("");
      setAuthed(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Login failed");
    } finally {
      setBusy(false);
    }
  }

  if (authed === null) return <main className="app" />;
  if (authed) {
    return (
      <ChatInterface
        onLogout={() => {
          setAuthed(false);
          setError("");
        }}
      />
    );
  }

  return (
    <main className="app">
      <div className="login">
        <div className="title">JARVIS</div>
        <input
          type="password"
          value={passcode}
          onChange={(e) => setPasscode(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && login()}
          placeholder="Passcode"
        />
        {error && <div className="err">{error}</div>}
        <button className="btn" onClick={login} disabled={busy}>
          Unlock
        </button>
      </div>
    </main>
  );
}
