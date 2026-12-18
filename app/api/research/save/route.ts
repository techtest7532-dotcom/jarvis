import { NextResponse } from "next/server";
import { requireSameOrigin } from "@/lib/security/requireSameOrigin";
import {
  readJsonLimited,
  RequestBodyTooLargeError,
} from "@/lib/security/readJsonLimited";
import { rateLimit } from "@/lib/security/rateLimit";
import { requireUser } from "@/lib/supabase/require-user";

const PRIVATE_HEADERS = { "Cache-Control": "private, no-store" };

export async function POST(req: Request) {
  if (!requireSameOrigin(req)) {
    return NextResponse.json(
      { error: "Forbidden" },
      { status: 403, headers: PRIVATE_HEADERS }
    );
  }

  let body: unknown;

  try {
    body = await readJsonLimited(req, 48 * 1024);
  } catch (error) {
    const status = error instanceof RequestBodyTooLargeError ? 413 : 400;
    return NextResponse.json(
      { error: status === 413 ? "Request too large" : "Invalid JSON" },
      { status, headers: PRIVATE_HEADERS }
    );
  }

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json(
      { error: "Invalid request body" },
      { status: 400, headers: PRIVATE_HEADERS }
    );
  }

  const payload = body as {
    conversationId?: unknown;
    topic?: unknown;
    reply?: unknown;
  };

  const { conversationId, topic, reply } = payload;

  if (
    typeof conversationId !== "string" ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(conversationId) ||
    typeof topic !== "string" ||
    topic.length < 3 ||
    topic.length > 200 ||
    typeof reply !== "string" ||
    !reply.trim() ||
    reply.length > 24000
  ) {
    return NextResponse.json(
      { error: "Invalid research history data" },
      { status: 400, headers: PRIVATE_HEADERS }
    );
  }

  try {
    const auth = await requireUser(req);

    if (!auth) {
      return NextResponse.json(
        { error: "Unauthorized" },
        { status: 401, headers: PRIVATE_HEADERS }
      );
    }

    if (!rateLimit(`research-save:${auth.user.id}`, 10, 60_000)) {
      return NextResponse.json(
        { error: "Too many save requests" },
        { status: 429, headers: PRIVATE_HEADERS }
      );
    }

    const { data: conversation, error: conversationError } =
      await auth.supabase
        .from("conversations")
        .select("id,title")
        .eq("id", conversationId)
        .maybeSingle();

    if (conversationError) {
      return NextResponse.json(
        { error: "Could not verify conversation" },
        { status: 500, headers: PRIVATE_HEADERS }
      );
    }

    if (!conversation) {
      return NextResponse.json(
        { error: "Conversation not found" },
        { status: 404, headers: PRIVATE_HEADERS }
      );
    }

    const { error: saveError } = await auth.supabase
      .from("messages")
      .insert([
        { conversation_id: conversationId, role: "user", content: topic },
        { conversation_id: conversationId, role: "assistant", content: reply },
      ]);

    if (saveError) {
      console.error("[JARVIS] research history persistence failed");
      return NextResponse.json(
        { error: "Could not save research history" },
        { status: 500, headers: PRIVATE_HEADERS }
      );
    }

    const title =
      conversation.title === "New Chat"
        ? topic.slice(0, 60)
        : conversation.title;

    const { error: updateError } = await auth.supabase
      .from("conversations")
      .update({
        title,
        updated_at: new Date().toISOString(),
      })
      .eq("id", conversationId);

    if (updateError) {
      console.error("[JARVIS] research conversation title update failed");
    }

    return NextResponse.json(
      { saved: true },
      { headers: PRIVATE_HEADERS }
    );
  } catch {
    console.error("[JARVIS] research save endpoint failed");
    return NextResponse.json(
      { error: "Could not save research history" },
      { status: 500, headers: PRIVATE_HEADERS }
    );
  }
}
