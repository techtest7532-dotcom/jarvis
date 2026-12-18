"use client";

import { useEffect, useRef, useState } from "react";
import VoiceControls from "@/components/VoiceInterface";
import { speak } from "@/lib/voice/speech";

type ResearchSource = {
  title: string;
  url: string;
  domain?: string;
  sourceType?: "likely-official" | "other-publisher";
  publishedDate?: string | null;
};

type ResearchMeta = {
  searchStatus: "complete" | "partial" | "unavailable";
  reportStatus: "completed" | "not_requested" | "unavailable";
  creditsUsed: number;
  failedQueries: string[];
  sources: ResearchSource[];
};

type Msg = {
  role: "user" | "jarvis";
  text: string;
  research?: ResearchMeta;
};
type Conversation = {
  id: string;
  title: string;
  created_at: string;
  updated_at: string;
};

type MemorySuggestion = { category: string; content: string };

const GREETING: Msg = {
  role: "jarvis",
  text: "Good evening. JARVIS online. How can I help you?",
};

export default function ChatInterface({ onLogout }: { onLogout: () => void }) {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeId, setActiveId] = useState("");
  const [messages, setMessages] = useState<Msg[]>([GREETING]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [researchMode, setResearchMode] = useState(false);
  const [initializing, setInitializing] = useState(true);
  const [aiOnline, setAiOnline] = useState<boolean | null>(null);
  const [error, setError] = useState("");
  const [memorySuggestions, setMemorySuggestions] = useState<MemorySuggestion[]>([]);
  const [savingMemory, setSavingMemory] = useState("");
  const [voiceOn, setVoiceOn] = useState(false);
  const [convoOn, setConvoOn] = useState(false);
  const [listenTick, setListenTick] = useState(0);
  const voiceRef = useRef(false);
  const convoRef = useRef(false);
  const sendRef = useRef<(text?: string) => void>(() => {});
  const endRef = useRef<HTMLDivElement>(null);
  const initializationStarted = useRef(false);
  const renamingChats = useRef(new Set<string>());
  const deletingChats = useRef(new Set<string>());
  const conversationRequest = useRef(0);
  const creatingChat = useRef(false);

  async function openConversation(id: string) {
    const requestId = ++conversationRequest.current;
    setError("");
    setLoading(false);
    setMemorySuggestions([]);
    setActiveId("");

    const res = await fetch(`/api/conversations/${id}/messages`);
    const data = await res.json();

    if (!res.ok) throw new Error(data.error || "Could not load chat");
    if (requestId !== conversationRequest.current) return;

    const loaded: Msg[] = (data.messages || []).map(
      (m: { role: string; content: string }) => ({
        role: m.role === "user" ? "user" : "jarvis",
        text: m.content,
      })
    );

    setActiveId(id);
    setMessages(loaded.length ? loaded : [GREETING]);
    setLoading(false);
  }

  async function createChat() {
    if (creatingChat.current) return;

    creatingChat.current = true;
    const requestId = ++conversationRequest.current;
    setError("");

    try {
      const res = await fetch("/api/conversations", { method: "POST" });
      const data = await res.json();

      if (!res.ok) throw new Error(data.error || "Could not create chat");

      const conversation: Conversation = data.conversation;
      if (!conversation?.id) throw new Error("Invalid conversation response");

      setConversations((old) => [
        conversation,
        ...old.filter((c) => c.id !== conversation.id),
      ]);

      if (requestId === conversationRequest.current) {
        setMemorySuggestions([]);
        setActiveId(conversation.id);
        setMessages([GREETING]);
        setLoading(false);
      }
    } finally {
      creatingChat.current = false;
    }
  }

  async function refreshConversations() {
    const res = await fetch("/api/conversations");
    const data = await res.json();

    if (!res.ok) throw new Error(data.error || "Could not load chat history");

    setConversations(data.conversations || []);
    return data.conversations as Conversation[];
  }

  useEffect(() => {
    async function initialize() {
      if (initializationStarted.current) return;
      initializationStarted.current = true;

      try {
        const list = await refreshConversations();

        if (list.length > 0) {
          await openConversation(list[0].id);
        } else {
          await createChat();
        }
      } catch (e) {
        setError(e instanceof Error ? e.message : "Initialization failed");
      } finally {
        setInitializing(false);
      }
    }

    initialize();
  }, []);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

  async function logout() {
    try {
      const res = await fetch("/api/auth/logout", { method: "POST" });
      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        throw new Error(data.error || "Logout failed");
      }

      onLogout();
    } catch {
      setError("Logout request failed. Please try again.");
    }
  }

  async function send(override?: string) {
    const text = (override ?? input).trim();
    const conversationId = activeId;
    const requestId = conversationRequest.current;
    const useResearch = researchMode;

    if (!text || loading || !conversationId) return;

    const updated: Msg[] = [...messages, { role: "user", text }];
    setMessages(updated);
    setInput("");
    setLoading(true);
    setError("");

    try {
      let reply = "";
      let researchMeta: ResearchMeta | undefined;

      if (useResearch) {
        const res = await fetch("/api/research", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            topic: text,
            report: true,
            conversationId,
          }),
        });

        const data = await res.json().catch(() => ({}));

        if (!res.ok) {
          throw new Error(data.error || "Research request failed");
        }

        const sources: ResearchSource[] = Array.isArray(data.sources)
          ? data.sources.flatMap((source: unknown): ResearchSource[] => {
              if (!source || typeof source !== "object") return [];
              const item = source as Record<string, unknown>;

              if (
                typeof item.title !== "string" ||
                typeof item.url !== "string"
              ) return [];

              try {
                const url = new URL(item.url.trim());
                if (
                  (url.protocol !== "https:" && url.protocol !== "http:") ||
                  url.username ||
                  url.password
                ) return [];

                const title = item.title.trim().slice(0, 180);
                if (!title) return [];

                return [{
                  title,
                  url: url.toString(),
                  domain:
                    typeof item.domain === "string"
                      ? item.domain.slice(0, 253)
                      : url.hostname,
                  sourceType:
                    item.sourceType === "likely-official"
                      ? "likely-official"
                      : "other-publisher",
                  publishedDate:
                    typeof item.publishedDate === "string"
                      ? item.publishedDate.slice(0, 80)
                      : null,
                }];
              } catch {
                return [];
              }
            })
          : [];

        researchMeta = {
          searchStatus:
            data.searchStatus === "complete" ||
            data.searchStatus === "partial"
              ? data.searchStatus
              : "unavailable",
          reportStatus:
            data.reportStatus === "completed" ||
            data.reportStatus === "not_requested"
              ? data.reportStatus
              : "unavailable",
          creditsUsed:
            typeof data.creditsUsed === "number" &&
            Number.isFinite(data.creditsUsed)
              ? Math.max(0, Math.floor(data.creditsUsed))
              : 0,
          failedQueries: Array.isArray(data.failedQueries)
            ? data.failedQueries.filter(
                (item: unknown): item is string => typeof item === "string"
              ).slice(0, 3)
            : [],
          sources,
        };

        if (typeof data.report === "string" && data.report.trim()) {
          reply = data.report.trim();
        } else if (sources.length > 0) {
          const sourceList = sources
            .map((source, index) =>
              `[${index + 1}] ${source.title}\n${source.url}`
            )
            .join("\n\n");

          reply =
            "## Research report unavailable\n" +
            "Sources were collected, but report generation was unavailable.\n\n" +
            "## Sources\n" +
            sourceList;
        } else {
          reply =
            "JARVIS could not find usable sources for this topic. " +
            "Try a more specific research question.";
        }

        // Persist execution metadata alongside the report for chat history.
        if (researchMeta) {
          const searchLabel =
            researchMeta.searchStatus === "complete"
              ? "Complete"
              : researchMeta.searchStatus === "partial"
                ? "Partial"
                : "Unavailable";

          const reportLabel =
            researchMeta.reportStatus === "completed"
              ? "Generated"
              : "Unavailable";

          const executionNotes = [
            "",
            "## Research execution",
            `- Search status: ${searchLabel}`,
            `- Report status: ${reportLabel}`,
            `- Sources collected: ${researchMeta.sources.length}`,
            `- Search requests: ${researchMeta.creditsUsed}`,
            ...(
              researchMeta.failedQueries.length
                ? [
                    "- Failed searches:",
                    ...researchMeta.failedQueries.map((query) => `  - ${query}`),
                  ]
                : []
            ),
          ];

          reply += "\n" + executionNotes.join("\n");
        }

        // Save the original question and complete report in this conversation.
        const saveRes = await fetch("/api/research/save", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ conversationId, topic: text, reply }),
        });

        if (!saveRes.ok) {
          reply +=
            "\n\n[Note: This research could not be saved to conversation history.]";
        }
      } else {
        const history = updated.slice(-40).map((m) => ({
          role: m.role === "user" ? "user" : "assistant",
          content: m.text,
        }));

        const res = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ conversationId, messages: history }),
        });

        const data = await res.json();

        if (!res.ok) {
          throw new Error(data.error || "Request failed");
        }

        if (typeof data.reply !== "string") {
          throw new Error("Invalid chat response");
        }

        reply = data.reply;
      }

      if (
        requestId !== conversationRequest.current ||
        conversationId !== activeId
      ) return;

      setMessages((old) => [
        ...old,
        { role: "jarvis", text: reply, research: researchMeta },
      ]);

      // Memory suggestions remain part of normal chat, not research requests.
      if (!useResearch) {
        void fetch("/api/memories/suggestions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ conversationId }),
        })
          .then(async (response) => {
            if (!response.ok) return;
            const result = await response.json();

            if (
              requestId !== conversationRequest.current ||
              conversationId !== activeId
            ) return;

            const incoming: MemorySuggestion[] = Array.isArray(result.suggestions)
              ? result.suggestions
              : [];

            setMemorySuggestions((old) => {
              const merged = [...old];
              for (const item of incoming) {
                if (
                  item &&
                  typeof item.content === "string" &&
                  !merged.some(
                    (saved) =>
                      saved.content.toLowerCase() === item.content.toLowerCase()
                  )
                ) merged.push(item);
              }
              return merged.slice(0, 5);
            });
          })
          .catch(() => {});
      }

      if (voiceRef.current) {
        const spokenReply =
          useResearch && reply.length > 900
            ? reply.slice(0, 900) + "... Full report is displayed in chat."
            : reply;

        speak(spokenReply, () => {
          if (convoRef.current) setListenTick((t) => t + 1);
        });
      } else if (convoRef.current) {
        setListenTick((t) => t + 1);
      }

      setAiOnline(true);

      try {
        await refreshConversations();
      } catch {
        setError("Reply sent, but conversation list could not refresh.");
      }
    } catch (e) {
      if (
        requestId === conversationRequest.current &&
        conversationId === activeId
      ) {
        setAiOnline(false);
        setInput(text);
        setError(e instanceof Error ? e.message : "Chat failed");
        setConvoOn(false);
      }
    } finally {
      if (requestId === conversationRequest.current) {
        setLoading(false);
      }
    }
  }

  async function saveMemory(suggestion: MemorySuggestion) {
    if (savingMemory) return;
    setSavingMemory(suggestion.content);

    try {
      const res = await fetch("/api/memories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(suggestion),
      });
      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || "Could not save memory");
      }

      setMemorySuggestions((old) =>
        old.filter((item) => item.content !== suggestion.content)
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save memory");
    } finally {
      setSavingMemory("");
    }
  }

  function dismissMemory(suggestion: MemorySuggestion) {
    setMemorySuggestions((old) =>
      old.filter((item) => item.content !== suggestion.content)
    );
  }

  async function renameChat(chat: Conversation) {
    if (renamingChats.current.has(chat.id)) return;

    const title = window.prompt("New chat name:", chat.title);
    if (title === null) return;

    const cleanTitle = title.trim();

    if (!cleanTitle || cleanTitle.length > 80) {
      setError("Chat name must contain 1–80 characters.");
      return;
    }

    renamingChats.current.add(chat.id);

    try {
      const res = await fetch(`/api/conversations/${chat.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: cleanTitle }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Rename failed");

      setConversations((old) =>
        old.map((c) => c.id === chat.id ? data.conversation : c)
      );
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Rename failed");
    } finally {
      renamingChats.current.delete(chat.id);
    }
  }

  async function deleteChat(chat: Conversation) {
    if (deletingChats.current.has(chat.id)) return;
    if (!window.confirm(`Delete "${chat.title}" permanently?`)) return;

    deletingChats.current.add(chat.id);

    try {
      const res = await fetch(`/api/conversations/${chat.id}`, {
        method: "DELETE",
      });
      const data = await res.json();

      if (!res.ok) throw new Error(data.error || "Delete failed");

      const remaining = conversations.filter((c) => c.id !== chat.id);
      setConversations((old) => old.filter((c) => c.id !== chat.id));

      if (activeId === chat.id) {
        if (remaining.length) {
          await openConversation(remaining[0].id);
        } else {
          setActiveId("");
          setMessages([GREETING]);
          await createChat();
        }
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Delete failed");
    } finally {
      deletingChats.current.delete(chat.id);
    }
  }

  useEffect(() => {
    sendRef.current = send;
    voiceRef.current = voiceOn;
    convoRef.current = convoOn;
  });

  return (
    <main className="jarvis-shell">
      <aside className="history-panel">
        <div className="history-brand">JARVIS</div>
        <button
          className="history-new"
          onClick={() => createChat().catch((e) => setError(e.message))}
          disabled={loading || initializing}
        >
          + New chat
        </button>

        <div className="history-heading">YOUR CONVERSATIONS</div>

        <div className="history-list">
          {conversations.map((chat) => (
            <div
              key={chat.id}
              className={`history-item ${activeId === chat.id ? "active" : ""}`}
            >
              <button
                className="history-select"
                onClick={() =>
                  openConversation(chat.id).catch((e) => setError(e.message))
                }
                disabled={initializing}
              >
                {chat.title}
              </button>
              <button
                className="history-action"
                title="Rename"
                onClick={() => renameChat(chat)}
              >
                ✎
              </button>
              <button
                className="history-action"
                title="Delete"
                onClick={() => deleteChat(chat)}
              >
                ×
              </button>
            </div>
          ))}
        </div>
        <div className="history-footer">Private workspace</div>
      </aside>

      <section className="jarvis-main">
        <header className="header">
          <div className="title">JARVIS</div>
          <div className="chips">
            <span className="chip"><span className="dot on" /> System</span>
            <span className="chip">
              <span className={aiOnline ? "dot on" : "dot"} /> AI
            </span>
            <span className="chip"><span className="dot" /> Voice (coming soon)</span>
          </div>
          <button className="btn" onClick={logout} disabled={loading}>
            Logout
          </button>
        </header>

        <section className="chat">
          {initializing && <div className="msg jarvis">Loading conversations...</div>}
          {messages.map((m, i) => (
            <div key={i} className={"msg " + m.role}>
              <div>{m.text}</div>

              {m.research && (
                <div className="research-details">
                  <div className="research-status">
                    <span className={`research-status-dot ${m.research.searchStatus}`} />
                    {m.research.searchStatus === "complete"
                      ? "Research complete"
                      : m.research.searchStatus === "partial"
                        ? "Partial research"
                        : "Sources unavailable"}
                    <span className="research-meta">
                      {m.research.sources.length} sources · {m.research.creditsUsed} searches
                    </span>
                  </div>

                  {m.research.reportStatus === "unavailable" && (
                    <p className="research-warning">
                      Report generation was unavailable. Showing collected sources instead.
                    </p>
                  )}

                  {m.research.failedQueries.length > 0 && (
                    <p className="research-warning">
                      {m.research.failedQueries.length} search request(s) failed. Results may be incomplete.
                    </p>
                  )}

                  {m.research.sources.length > 0 && (
                    <div className="research-sources">
                      <div className="research-sources-heading">RESEARCH SOURCES</div>
                      {m.research.sources.map((source, index) => (
                        <a
                          className="research-source"
                          href={source.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          key={`${source.url}-${index}`}
                        >
                          <span className="research-source-number">[{index + 1}]</span>
                          <span className="research-source-info">
                            <span className="research-source-title">{source.title}</span>
                            <span className="research-source-domain">
                              {source.domain || (() => {
                                try { return new URL(source.url).hostname; }
                                catch { return "External source"; }
                              })()}
                              {source.sourceType === "likely-official" && (
                                <span className="research-source-tag">Likely official domain</span>
                              )}
                              {source.publishedDate && (
                                <span> · {source.publishedDate}</span>
                              )}
                            </span>
                          </span>
                          <span className="research-source-open">↗</span>
                        </a>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          ))}
          {loading && <div className="msg jarvis">Thinking...</div>}

          {memorySuggestions.length > 0 && (
            <div className="memory-suggestions">
              <div className="memory-suggestions-title">
                JARVIS noticed something worth remembering
              </div>
              <div className="memory-suggestions-note">
                Nothing is saved until you approve it.
              </div>
              {memorySuggestions.map((suggestion, index) => (
                <div className="memory-suggestion" key={`${suggestion.category}-${index}`}>
                  <div className="memory-suggestion-category">
                    {suggestion.category}
                  </div>
                  <div className="memory-suggestion-content">
                    {suggestion.content}
                  </div>
                  <div className="memory-suggestion-actions">
                    <button
                      className="btn"
                      onClick={() => void saveMemory(suggestion)}
                      disabled={!!savingMemory}
                    >
                      {savingMemory === suggestion.content ? "Saving..." : "Save"}
                    </button>
                    <button
                      className="btn memory-dismiss"
                      onClick={() => dismissMemory(suggestion)}
                      disabled={!!savingMemory}
                    >
                      Dismiss
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
          {error && <div className="history-error">{error}</div>}
          <div ref={endRef} />
        </section>

        <div className="inputbar">
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && send()}
            placeholder={researchMode ? "Research a topic..." : "Message JARVIS..."}
            disabled={initializing || !activeId}
          />
          <button
            type="button"
            className={`btn research-toggle${researchMode ? " active" : ""}`}
            onClick={() => setResearchMode((value) => !value)}
            disabled={loading || initializing}
            aria-pressed={researchMode}
            title="Toggle source-based web research"
          >
            {researchMode ? "Research ON" : "Research OFF"}
          </button>
          <VoiceControls
            onTranscript={(t) => sendRef.current(t)}
            onError={setError}
            disabled={loading || initializing || !activeId}
            voiceOn={voiceOn}
            onToggleVoice={() => {
              if (voiceOn) setConvoOn(false);
              setVoiceOn((v) => !v);
            }}
            convoOn={convoOn}
            onConvoChange={(on) => {
              setConvoOn(on);
              if (on) setVoiceOn(true);
            }}
            listenTick={listenTick}
          />
          <button
            className="btn"
            onClick={() => send()}
            disabled={loading || initializing || !activeId}
          >
            {researchMode ? "Research" : "Send"}
          </button>
        </div>
      </section>
    </main>
  );
}
