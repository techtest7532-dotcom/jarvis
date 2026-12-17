import { NextResponse } from "next/server";
import { requireSameOrigin } from "@/lib/security/requireSameOrigin";
import { requireUser } from "@/lib/supabase/require-user";
import {
  cleanContent,
  isCategory,
  isUuid,
  looksSensitive,
} from "@/lib/memory/validate";

const NO_STORE = { "Cache-Control": "private, no-store" };
const COLUMNS = "id,category,content,created_at,updated_at";

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(req: Request, ctx: Ctx) {
  if (!requireSameOrigin(req)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await ctx.params;
  if (!isUuid(id)) {
    return NextResponse.json({ error: "Invalid id" }, { status: 400 });
  }

  if (Number(req.headers.get("content-length") || 0) > 10_000) {
    return NextResponse.json({ error: "Request too large" }, { status: 413 });
  }

  try {
    const auth = await requireUser(req);
    if (!auth) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    let body: { content?: unknown; category?: unknown };
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
    }

    const update: { content?: string; category?: string; updated_at: string } = {
      updated_at: new Date().toISOString(),
    };

    if (body.content !== undefined) {
      const content = cleanContent(body.content);
      if (!content) {
        return NextResponse.json(
          { error: "Memory 1 se 500 characters ki honi chahiye" },
          { status: 400 }
        );
      }
      if (looksSensitive(content)) {
        return NextResponse.json(
          { error: "Sensitive info save nahi hoti" },
          { status: 400 }
        );
      }
      update.content = content;
    }

    if (body.category !== undefined) {
      if (!isCategory(body.category)) {
        return NextResponse.json({ error: "Invalid category" }, { status: 400 });
      }
      update.category = body.category;
    }

    if (update.content === undefined && update.category === undefined) {
      return NextResponse.json({ error: "Nothing to update" }, { status: 400 });
    }

    const { data, error } = await auth.supabase
      .from("memories")
      .update(update)
      .eq("id", id)
      .select(COLUMNS)
      .maybeSingle();

    if (error) throw error;
    if (!data) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    return NextResponse.json({ memory: data }, { headers: NO_STORE });
  } catch (e) {
    console.error("[JARVIS] memory update failed: " + String(e));
    return NextResponse.json(
      { error: "Could not update memory" },
      { status: 500 }
    );
  }
}

export async function DELETE(req: Request, ctx: Ctx) {
  if (!requireSameOrigin(req)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await ctx.params;
  if (!isUuid(id)) {
    return NextResponse.json({ error: "Invalid id" }, { status: 400 });
  }

  try {
    const auth = await requireUser(req);
    if (!auth) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { error } = await auth.supabase
      .from("memories")
      .delete()
      .eq("id", id);

    if (error) throw error;

    return NextResponse.json({ ok: true }, { headers: NO_STORE });
  } catch (e) {
    console.error("[JARVIS] memory delete failed: " + String(e));
    return NextResponse.json(
      { error: "Could not delete memory" },
      { status: 500 }
    );
  }
}
