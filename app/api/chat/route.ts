import { NextResponse } from "next/server";
import { askJarvis } from "@/lib/ai";
import type { ChatMessage } from "@/lib/ai/groq";
import { rateLimit } from "@/lib/security/rateLimit";
import { isAuthed } from "@/lib/security/auth";

export async function POST(req: Request) {
  const ip =
    req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";
  if (!rateLimit(ip)) {
    console.warn("[JARVIS] rate limit hit: " + ip);
    return NextResponse.json(
      { error: "Too many requests. Thoda ruko." },
      { status: 429 }
    );
  }

  if (!isAuthed(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const raw = (body as { messages?: unknown })?.messages;
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > 40) {
    return NextResponse.json({ error: "Invalid messages" }, { status: 400 });
  }

  const history: ChatMessage[] = [];
  for (const m of raw) {
    const item = m as { role?: unknown; content?: unknown };
    const role = item.role;
    const content = item.content;
    if (
      (role !== "user" && role !== "assistant") ||
      typeof content !== "string" ||
      content.length === 0 ||
      content.length > 4000
    ) {
      return NextResponse.json({ error: "Invalid message" }, { status: 400 });
    }
    history.push({ role, content });
  }

  const start = Date.now();
  try {
    const reply = await askJarvis(history);
    console.info("[JARVIS] chat ok in " + (Date.now() - start) + "ms");
    return NextResponse.json({ reply });
  } catch (e) {
    console.error("[JARVIS] chat failed: " + String(e));
    return NextResponse.json(
      { error: "AI service unavailable" },
      { status: 502 }
    );
  }
}
