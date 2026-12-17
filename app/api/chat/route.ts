import { NextResponse } from "next/server";
import { requireSameOrigin } from "@/lib/security/requireSameOrigin";
import { readJsonLimited, RequestBodyTooLargeError } from "@/lib/security/readJsonLimited";
import { askJarvis } from "@/lib/ai";
import type { ChatMessage } from "@/lib/ai/groq";
import { rateLimit } from "@/lib/security/rateLimit";
import { requireUser } from "@/lib/supabase/require-user";

export async function POST(req: Request) {
  if (!requireSameOrigin(req)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const ip =
    req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";

  if (!rateLimit(ip)) {
    return NextResponse.json(
      { error: "Too many requests. Thoda ruko." },
      { status: 429 }
    );
  }

  let body: unknown;

  try {
    body = await readJsonLimited(req, 180 * 1024);
  } catch (error) {
    if (error instanceof RequestBodyTooLargeError) {
      return NextResponse.json({ error: "Request too large" }, { status: 413 });
    }
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  const payload = body as {
    messages?: unknown;
    conversationId?: unknown;
    research?: unknown;
  };

  if (payload.research !== undefined && typeof payload.research !== "boolean") {
    return NextResponse.json({ error: "Invalid research mode" }, { status: 400 });
  }

  const researchMode = payload.research === true;
  const raw = payload.messages;

  if (!Array.isArray(raw) || raw.length === 0 || raw.length > 40) {
    return NextResponse.json({ error: "Invalid messages" }, { status: 400 });
  }

  const clientHistory: ChatMessage[] = [];

  for (const m of raw) {
    if (!m || typeof m !== "object" || Array.isArray(m)) {
      return NextResponse.json({ error: "Invalid message" }, { status: 400 });
    }

    const item = m as { role?: unknown; content?: unknown };

    if (
      (item.role !== "user" && item.role !== "assistant") ||
      typeof item.content !== "string" ||
      item.content.length === 0 ||
      item.content.length > 4000
    ) {
      return NextResponse.json({ error: "Invalid message" }, { status: 400 });
    }

    clientHistory.push({
      role: item.role,
      content: item.content,
    });
  }

  const conversationId = payload.conversationId;
  const persistent = conversationId !== undefined && conversationId !== null;

  if (persistent && (
    typeof conversationId !== "string" ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(conversationId)
  )) {
    return NextResponse.json({ error: "Invalid conversation ID" }, { status: 400 });
  }

  const auth = await requireUser(req);

  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (researchMode && !rateLimit("research:" + auth.user.id, 3, 60_000)) {
    return NextResponse.json(
      { error: "Research limit reached. Please wait a minute before trying again." },
      { status: 429, headers: { "Cache-Control": "private, no-store" } }
    );
  }

  let history: ChatMessage[] = clientHistory;
  let conversationTitle = "";

  if (persistent) {
    const { data: conversation, error: conversationError } =
      await auth.supabase
        .from("conversations")
        .select("id,title")
        .eq("id", conversationId as string)
        .maybeSingle();

    if (conversationError) {
      return NextResponse.json({ error: "Could not verify conversation" }, { status: 500 });
    }

    if (!conversation) {
      return NextResponse.json({ error: "Conversation not found" }, { status: 404 });
    }

    const lastMessage = clientHistory[clientHistory.length - 1];

    if (lastMessage.role !== "user") {
      return NextResponse.json({ error: "Latest message must be from user" }, { status: 400 });
    }

    conversationTitle = conversation.title;

    const { data: savedMessages, error: messagesError } =
      await auth.supabase
        .from("messages")
        .select("role,content")
        .eq("conversation_id", conversationId as string)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(19);

    if (messagesError) {
      return NextResponse.json({ error: "Could not load chat history" }, { status: 500 });
    }

    history = (savedMessages || [])
      .reverse()
      .map((m) => ({
        role: m.role as "user" | "assistant",
        content: m.content,
      }));

    history.push(lastMessage);
  }

  // Load only the authenticated user's saved memories.
  const { data: savedMemories, error: memoryError } = await auth.supabase
    .from("memories")
    .select("category,content,updated_at")
    .order("updated_at", { ascending: false })
    .limit(50);

  if (memoryError) {
    console.error("[JARVIS] memory retrieval failed");
    return NextResponse.json(
      { error: "Could not load your memories" },
      { status: 503, headers: { "Cache-Control": "private, no-store" } }
    );
  }

  // Bound memory context to avoid oversized prompts.
  const memoryContext: { category: string; content: string }[] = [];
  let memoryCharacters = 0;
  const MAX_MEMORY_CONTEXT_CHARS = 12000;

  for (const memory of savedMemories || []) {
    const content = typeof memory.content === "string"
      ? memory.content
      : "";

    if (
      !content ||
      content.length + memoryCharacters > MAX_MEMORY_CONTEXT_CHARS
    ) {
      continue;
    }

    memoryContext.push({
      category: memory.category,
      content,
    });
    memoryCharacters += content.length;
  }

  const start = Date.now();

  try {
    const reply = await askJarvis(history, memoryContext, { webSearch: researchMode });

    if (persistent) {
      const { error: saveError } = await auth.supabase
        .from("messages")
        .insert([
          {
            conversation_id: conversationId as string,
            role: "user",
            content: history[history.length - 1].content,
          },
          {
            conversation_id: conversationId as string,
            role: "assistant",
            content: reply,
          },
        ]);

      if (saveError) {
        console.error("[JARVIS] message persistence failed");
        return NextResponse.json({ error: "Reply generated but could not save messages" }, { status: 500 });
      }

      const firstMessage = history.find((m) => m.role === "user");
      const title =
        conversationTitle === "New Chat" && firstMessage
          ? firstMessage.content.slice(0, 60)
          : conversationTitle;

      const { error: updateError } = await auth.supabase
        .from("conversations")
        .update({
          title,
          updated_at: new Date().toISOString(),
        })
        .eq("id", conversationId as string);

      if (updateError) {
        console.error("[JARVIS] conversation update failed");
      }
    }

    console.info("[JARVIS] " + (researchMode ? "research" : "chat") + " ok in " + (Date.now() - start) + "ms");
    return NextResponse.json({ reply }, { headers: {"Cache-Control": "private, no-store"} });
  } catch (e) {
    console.error("[JARVIS] chat failed: " + String(e));
    return NextResponse.json(
      { error: "AI service unavailable" },
      { status: 502 }
    );
  }
}
