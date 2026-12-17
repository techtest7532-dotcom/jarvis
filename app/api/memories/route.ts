import { NextResponse } from "next/server";
import { requireSameOrigin } from "@/lib/security/requireSameOrigin";
import { requireUser } from "@/lib/supabase/require-user";
import {
  MAX_MEMORIES,
  cleanContent,
  isCategory,
  looksSensitive,
} from "@/lib/memory/validate";

const NO_STORE = { "Cache-Control": "private, no-store" };
const COLUMNS = "id,category,content,created_at,updated_at";

export async function GET(req: Request) {
  try {
    const auth = await requireUser(req);
    if (!auth) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { data, error } = await auth.supabase
      .from("memories")
      .select(COLUMNS)
      .order("created_at", { ascending: false })
      .limit(MAX_MEMORIES);

    if (error) throw error;

    return NextResponse.json({ memories: data }, { headers: NO_STORE });
  } catch (e) {
    console.error("[JARVIS] memories load failed: " + String(e));
    return NextResponse.json(
      { error: "Could not load memories" },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  if (!requireSameOrigin(req)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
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

    const content = cleanContent(body?.content);
    if (!content) {
      return NextResponse.json(
        { error: "Memory 1 se 500 characters ki honi chahiye" },
        { status: 400 }
      );
    }
    if (looksSensitive(content)) {
      return NextResponse.json(
        {
          error:
            "Sensitive info (password, OTP, card, ID number, key) save nahi hoti",
        },
        { status: 400 }
      );
    }
    const category = isCategory(body.category) ? body.category : "general";

    const { count, error: countError } = await auth.supabase
      .from("memories")
      .select("id", { count: "exact", head: true });
    if (countError) throw countError;
    if ((count ?? 0) >= MAX_MEMORIES) {
      return NextResponse.json(
        { error: "Memory limit full. Kuch purani delete karo." },
        { status: 400 }
      );
    }

    const { data, error } = await auth.supabase
      .from("memories")
      .insert({ user_id: auth.user.id, category, content })
      .select(COLUMNS)
      .single();

    if (error) throw error;

    return NextResponse.json(
      { memory: data },
      { status: 201, headers: NO_STORE }
    );
  } catch (e) {
    console.error("[JARVIS] memory save failed: " + String(e));
    return NextResponse.json(
      { error: "Could not save memory" },
      { status: 500 }
    );
  }
}
