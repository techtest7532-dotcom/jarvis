import { NextResponse } from "next/server";
import { requireSameOrigin } from "@/lib/security/requireSameOrigin";
import { readJsonLimited, RequestBodyTooLargeError } from "@/lib/security/readJsonLimited";
import { requireUser } from "@/lib/supabase/require-user";

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  if (!requireSameOrigin(req)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const auth = await requireUser(req);

  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;

  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
    return NextResponse.json({ error: "Invalid conversation ID" }, { status: 400 });
  }

  let body: unknown;

  try {
    body = await readJsonLimited(req, 450 * 1024);
  } catch (error) {
    if (error instanceof RequestBodyTooLargeError) {
      return NextResponse.json({ error: "Request too large" }, { status: 413 });
    }
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const raw = (body as { messages?: unknown })?.messages;

  if (!Array.isArray(raw) || raw.length === 0 || raw.length > 100) {
    return NextResponse.json({ error: "Invalid messages list" }, { status: 400 });
  }

  const messages: { role: "user" | "assistant"; content: string }[] = [];

  for (const item of raw) {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      return NextResponse.json({ error: "Invalid legacy message" }, { status: 400 });
    }

    const m = item as { role?: unknown; text?: unknown };

    if (
      !["user", "jarvis", "assistant"].includes(String(m.role)) ||
      typeof m.text !== "string" ||
      !m.text.trim() ||
      m.text.length > 4000
    ) {
      return NextResponse.json({ error: "Invalid legacy message" }, { status: 400 });
    }

    messages.push({
      role: m.role === "user" ? "user" : "assistant",
      content: m.text,
    });
  }

  const { data: conversation, error: conversationError } =
    await auth.supabase
      .from("conversations")
      .select("id")
      .eq("id", id)
      .maybeSingle();

  if (conversationError) {
    return NextResponse.json({ error: "Could not verify conversation" }, { status: 500 });
  }

  if (!conversation) {
    return NextResponse.json({ error: "Conversation not found" }, { status: 404 });
  }

  const { count, error: countError } = await auth.supabase
    .from("messages")
    .select("id", { count: "exact", head: true })
    .eq("conversation_id", id);

  if (countError) {
    return NextResponse.json({ error: "Could not check existing messages" }, { status: 500 });
  }

  if ((count || 0) > 0) {
    return NextResponse.json(
      { error: "Conversation already contains messages" },
      { status: 409 }
    );
  }

  const rows = messages.map((message, index) => ({
    conversation_id: id,
    role: message.role,
    content: message.content,
    created_at: new Date(Date.now() + index * 1000).toISOString(),
  }));

  const { error: insertError } = await auth.supabase.from("messages").insert(rows);

  if (insertError) {
    console.error("[JARVIS] legacy import failed");
    return NextResponse.json({ error: "Could not import legacy messages" }, { status: 500 });
  }

  const firstUserMessage = messages.find((m) => m.role === "user");

  const { error: updateError } = await auth.supabase
    .from("conversations")
    .update({
      title: firstUserMessage?.content.slice(0, 60) || "Imported Chat",
      updated_at: new Date().toISOString(),
    })
    .eq("id", id);

  if (updateError) {
    console.error("[JARVIS] legacy import metadata update failed");
    return NextResponse.json(
      { error: "Messages imported, but conversation metadata update failed" },
      { status: 500 }
    );
  }

  return NextResponse.json({ success: true, imported: rows.length });
}
