import { NextResponse } from "next/server";
import { askJarvis } from "@/lib/ai";
import type { ChatMessage } from "@/lib/ai/groq";

export async function POST(req: Request) {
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

  try {
    const reply = await askJarvis(history);
    return NextResponse.json({ reply });
  } catch (e) {
    console.error("[JARVIS] chat failed: " + String(e));
    return NextResponse.json(
      { error: "AI service unavailable" },
      { status: 502 }
    );
  }
}
