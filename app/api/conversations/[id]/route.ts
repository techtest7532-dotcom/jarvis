import { NextResponse } from "next/server";
import { requireSameOrigin } from "@/lib/security/requireSameOrigin";
import { readJsonLimited, RequestBodyTooLargeError } from "@/lib/security/readJsonLimited";
import { requireUser } from "@/lib/supabase/require-user";

type Context = { params: Promise<{ id: string }> };

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function PATCH(req: Request, { params }: Context) {
  if (!requireSameOrigin(req)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const auth = await requireUser(req);
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;

  if (!UUID.test(id)) {
    return NextResponse.json({ error: "Invalid conversation ID" }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await readJsonLimited(req, 8 * 1024);
  } catch (error) {
    if (error instanceof RequestBodyTooLargeError) {
      return NextResponse.json({ error: "Request too large" }, { status: 413 });
    }
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const title =
    body && typeof body === "object" && "title" in body &&
    typeof body.title === "string"
      ? body.title.trim()
      : "";

  if (!title || title.length > 80) {
    return NextResponse.json({ error: "Title must contain 1–80 characters" }, { status: 400 });
  }

  try {
    const { data, error } = await auth.supabase
      .from("conversations")
      .update({ title, updated_at: new Date().toISOString() })
      .eq("id", id)
      .select("id,title,created_at,updated_at")
      .maybeSingle();

    if (error) throw error;
    if (!data) {
      return NextResponse.json({ error: "Conversation not found" }, { status: 404 });
    }

    return NextResponse.json({ conversation: data }, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return NextResponse.json({ error: "Could not rename conversation" }, { status: 500 });
  }
}

export async function DELETE(req: Request, { params }: Context) {
  if (!requireSameOrigin(req)) {
    return NextResponse.json(
      { error: "Forbidden" },
      { status: 403, headers: { "Cache-Control": "private, no-store" } }
    );
  }

  const auth = await requireUser(req);
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;

  if (!UUID.test(id)) {
    return NextResponse.json({ error: "Invalid conversation ID" }, { status: 400 });
  }

  try {
    const { data, error } = await auth.supabase
      .from("conversations")
      .delete()
      .eq("id", id)
      .select("id")
      .maybeSingle();

    if (error) throw error;
    if (!data) {
      return NextResponse.json({ error: "Conversation not found" }, { status: 404 });
    }

    return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return NextResponse.json({ error: "Could not delete conversation" }, { status: 500 });
  }
}
